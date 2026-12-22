/**
 * ISABashSync (ISC-174): an ISA written through Bash reaches work.json. The
 * hook never parses shell. It asks two questions of the disk: did an ISA this
 * session already knows change, and was an ISA the command names written
 * while the command ran. Each test does the write itself, then sends the Bash
 * event the harness would send.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";

import { gate, haveBin } from "../harness.ts";
import { events, myosHome, runHook, SESSION_ID } from "./harness.ts";
import { CURRENT, CURRENT_SLUG } from "./isa-fixtures.ts";

const HOOK = "payload/hooks/ISABashSync.hook.ts";
const SYNC = "payload/hooks/ISASync.hook.ts";
const WORK_JSON = ".myos/MYOS/MEMORY/STATE/work.json";
const skipNoGit = gate("ISABashSync checkpoint", haveBin("git"), "git not on PATH");

type Home = ReturnType<typeof myosHome>;

function registry(home: Home): any {
  const f = home.join(WORK_JSON);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : { sessions: {} };
}

function bash(command: string, cwd: string, over: Record<string, unknown> = {}) {
  return events.postToolUse("Bash", { command }, { stdout: "", stderr: "" }, { cwd, duration_ms: 40, ...over });
}

const closed = (isa: string, id: string) => isa.replace(`- [ ] ${id}:`, `- [x] ${id}:`);
const statusOf = (home: Home, id: string) => registry(home).sessions[CURRENT_SLUG]?.criteria?.find((c: any) => c.id === id)?.status;

describe("a new ISA written by the command", () => {
  test("heredoc: the path is named and the file is fresh, so it syncs with its claims", async () => {
    using home = myosHome("bashsync-heredoc");
    const isa = home.write("Code/report-tool/ISA.md", CURRENT);
    const command = `cat > ${isa} <<'EOF'\n${CURRENT}\nEOF`;
    const r = await runHook(HOOK, { home, stdin: bash(command, home.path) });
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toBe("");
    const row = registry(home).sessions[CURRENT_SLUG];
    expect(row.sessionUUID).toBe(SESSION_ID);
    expect(row.criteria.map((c: any) => c.id)).toEqual(["C1", "C2", "C3", "A1"]);
  });

  const spellings: Array<[string, (home: Home) => { command: string; cwd: string; rel: string }]> = [
    ["a relative path", (home) => ({ command: "tee ISA.md < draft.md", cwd: home.join("Code/report-tool"), rel: "Code/report-tool/ISA.md" })],
    ["cd then a relative path", (home) => ({ command: "cd Code/report-tool && bun tools/isa.ts > ISA.md", cwd: home.path, rel: "Code/report-tool/ISA.md" })],
    ["a ~/ path", () => ({ command: "printf x >> ~/Code/report-tool/ISA.md", cwd: "/", rel: "Code/report-tool/ISA.md" })],
    ["a $HOME path", () => ({ command: 'sed -i "" s/a/b/ "$HOME/Code/report-tool/ISA.md"', cwd: "/", rel: "Code/report-tool/ISA.md" })],
    ["a quoted path with a space", (home) => ({ command: `cp /tmp/x "${home.join("Documents/Show Promotion/ISA.md")}"`, cwd: "/", rel: "Documents/Show Promotion/ISA.md" })],
    ["a script given the path", (home) => ({ command: `bun Tools/CloseClaim.ts --isa=${home.join("Code/report-tool/ISA.md")} C2`, cwd: "/", rel: "Code/report-tool/ISA.md" })],
    ["a task ISA under $MYOS_DIR", () => ({ command: `sed -i '' s/a/b/ $MYOS_DIR/MEMORY/WORK/${CURRENT_SLUG}/ISA.md`, cwd: "/", rel: `.myos/MYOS/MEMORY/WORK/${CURRENT_SLUG}/ISA.md` })],
  ];
  for (const [label, make] of spellings) {
    test(`${label} is found`, async () => {
      using home = myosHome("bashsync-spelling");
      const { command, cwd, rel } = make(home);
      home.write(rel, CURRENT);
      await runHook(HOOK, { home, stdin: bash(command, cwd), env: { MYOS_DIR: home.join(".myos/MYOS") } });
      expect(registry(home).sessions[CURRENT_SLUG]?.phase).toBe("climbing");
    });
  }
});

describe("an ISA the session already knows", () => {
  /** Bound through ISASync the way a Write binds it; C2 still open. */
  async function known(home: Home): Promise<string> {
    const isa = home.write("Code/report-tool/ISA.md", CURRENT);
    await runHook(SYNC, { home, stdin: events.postToolUse("Write", { file_path: isa }) });
    expect(statusOf(home, "C2")).toBe("pending");
    return isa;
  }

  test("sed -i on it: the closed claim reaches work.json", async () => {
    using home = myosHome("bashsync-sed");
    const isa = await known(home);
    writeFileSync(isa, closed(CURRENT, "C2"));
    await runHook(HOOK, { home, stdin: bash("sed -i '' 's/- \\[ \\] C2/- [x] C2/' ISA.md", home.join("Code/report-tool")) });
    expect(statusOf(home, "C2")).toBe("completed");
  });

  test("a script that never names the file: the moved mtime is enough", async () => {
    using home = myosHome("bashsync-script");
    const isa = await known(home);
    writeFileSync(isa, closed(CURRENT, "C2"));
    await runHook(HOOK, { home, stdin: bash("bun tools/close-claim.ts C2", home.join("Code/report-tool")) });
    expect(statusOf(home, "C2")).toBe("completed");
  });

  test("two Bash writes in a row are both seen (the note follows each sync)", async () => {
    using home = myosHome("bashsync-twice");
    const isa = await known(home);
    writeFileSync(isa, closed(CURRENT, "C2"));
    await runHook(HOOK, { home, stdin: bash("bun tools/close-claim.ts C2", "/") });
    writeFileSync(isa, closed(closed(CURRENT, "C2"), "C3"));
    await runHook(HOOK, { home, stdin: bash("bun tools/close-claim.ts C3", "/") });
    expect(statusOf(home, "C3")).toBe("completed");
  });

  test("Anti: nothing changed, so nothing is written", async () => {
    using home = myosHome("bashsync-unchanged");
    await known(home);
    const stateDir = home.join(".myos/MYOS/MEMORY/STATE");
    const eventsLog = () =>
      (readdirSync(stateDir, { recursive: true }) as string[])
        .map((f) => { const st = statSync(`${stateDir}/${f}`); return st.isFile() ? `${f}:${st.size}:${st.mtimeMs}` : f; })
        .sort();
    const before = eventsLog();
    await runHook(HOOK, { home, stdin: bash("cat ISA.md && bun test", home.join("Code/report-tool")) });
    expect(eventsLog()).toEqual(before);
  });
});

describe("Anti: reading is not writing", () => {
  test("an old ISA named by cat or grep binds nothing", async () => {
    using home = myosHome("bashsync-read");
    const isa = home.write("Code/report-tool/ISA.md", CURRENT);
    const hourAgo = new Date(Date.now() - 3600_000);
    utimesSync(isa, hourAgo, hourAgo);
    await runHook(HOOK, { home, stdin: bash(`grep -n "C2" ${isa}`, "/") });
    expect(registry(home).sessions).toEqual({});
    expect(existsSync(home.join(".myos/MYOS/MEMORY/STATE/isa-sync"))).toBe(false);
  });

  test("the window is the command's own run time: a long command reaches further back", async () => {
    using home = myosHome("bashsync-window");
    const isa = home.write("Code/report-tool/ISA.md", CURRENT);
    const fiveMinAgo = new Date(Date.now() - 300_000);
    utimesSync(isa, fiveMinAgo, fiveMinAgo);
    // No duration from the harness: the last minute only.
    await runHook(HOOK, { home, stdin: bash(`bun build.ts ${isa}`, "/", { duration_ms: undefined }) });
    expect(registry(home).sessions).toEqual({});
    await runHook(HOOK, { home, stdin: bash(`bun build.ts ${isa}`, "/", { duration_ms: 400_000 }) });
    expect(registry(home).sessions[CURRENT_SLUG]?.phase).toBe("climbing");
  });

  test("a file that only ends in ISA.md is not an ISA", async () => {
    using home = myosHome("bashsync-lookalike");
    home.write("Code/report-tool/VISA.md", CURRENT);
    await runHook(HOOK, { home, stdin: bash("cat > VISA.md", home.join("Code/report-tool")) });
    expect(registry(home).sessions).toEqual({});
  });
});

describe("cost and scope", () => {
  test("a Bash call that names no ISA in a session with none touches nothing", async () => {
    using home = myosHome("bashsync-idle");
    const r = await runHook(HOOK, { home, stdin: bash("bun test test/hooks", home.path) });
    expect(r.exitCode).toBe(0);
    expect(r.output).toBe("");
    expect(readdirSync(home.join(".myos/MYOS/MEMORY/STATE"))).toEqual([]);
  });

  test("the idle path opens neither the registry nor the checkpoint code", () => {
    const src = readFileSync(new URL("../../payload/hooks/ISABashSync.hook.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/readRegistry|work\.json'|WORK_JSON/);
    expect(src).not.toMatch(/^import .*CheckpointPerISC/m);
  });

  test("a subagent's Bash call is ignored", async () => {
    using home = myosHome("bashsync-subagent");
    const isa = home.write("Code/report-tool/ISA.md", CURRENT);
    await runHook(HOOK, { home, stdin: bash(`cat > ${isa}`, "/", { agent_id: "agent-abc123", agent_type: "Engineer" }) });
    expect(registry(home).sessions).toEqual({});
  });

  test("Anti: another tool's event and unparseable stdin exit 0 silently", async () => {
    using home = myosHome("bashsync-other");
    const isa = home.write("Code/report-tool/ISA.md", CURRENT);
    const other = await runHook(HOOK, { home, stdin: events.postToolUse("Read", { file_path: isa, command: `cat > ${isa}` }) });
    expect(other.exitCode).toBe(0);
    expect(registry(home).sessions).toEqual({});
    const bad = await runHook(HOOK, { home, stdin: "{{{" });
    expect(bad.exitCode).toBe(0);
    expect(bad.output).toBe("");
  });
});

describe.skipIf(skipNoGit)("checkpoint per claim", () => {
  const GIT_ENV = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };

  test("a task ISA claim closed through Bash commits the opted in repo", async () => {
    using home = myosHome("bashsync-checkpoint");
    const repo = home.mkdir("scratch-repo");
    execFileSync("git", ["init", "-q", repo]);
    home.write("scratch-repo/change.txt", "work\n");
    home.write(".myos/checkpoint-repos.txt", `${repo}\n`);
    const isa = home.write(`.myos/MYOS/MEMORY/WORK/${CURRENT_SLUG}/ISA.md`, CURRENT);
    await runHook(HOOK, { home, stdin: bash(`sed -i '' s/a/b/ ${isa}`, "/"), env: GIT_ENV });
    const subject = execFileSync("git", ["-C", repo, "log", "-1", "--format=%s"], { encoding: "utf8" }).trim();
    expect(subject).toStartWith(`C1 (${CURRENT_SLUG}):`);
  });

  test("Anti: no allowlist, no commit, and the sync still happens", async () => {
    using home = myosHome("bashsync-nocheckpoint");
    const isa = home.write(`.myos/MYOS/MEMORY/WORK/${CURRENT_SLUG}/ISA.md`, CURRENT);
    await runHook(HOOK, { home, stdin: bash(`sed -i '' s/a/b/ ${isa}`, "/"), env: GIT_ENV });
    expect(registry(home).sessions[CURRENT_SLUG]?.phase).toBe("climbing");
    expect(existsSync(home.join(`.myos/MYOS/MEMORY/WORK/${CURRENT_SLUG}/.checkpoint-state.json`))).toBe(false);
  });
});
