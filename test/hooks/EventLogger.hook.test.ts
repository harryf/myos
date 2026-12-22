/**
 * EventLogger is the unified observability appender: the log it writes is
 * how usage audits (the thing that built this toolkit) stay possible. One
 * process, four dispatch paths keyed on hook_event_name; every path is
 * fail-open. The tests pin each path's file and the ground-truth capture that
 * makes tool-activity.jsonl an audit rather than a tally.
 */

import { describe, expect, test } from "bun:test";
import { chmodSync, statSync } from "node:fs";

import { repoPath } from "../harness.ts";
import { events, myosHome, runHook, SESSION_ID } from "./harness.ts";

const HOOK = "payload/hooks/EventLogger.hook.ts";
const OBS = ".myos/MYOS/MEMORY/OBSERVABILITY";

async function rows(home: { join(...p: string[]): string }, rel: string): Promise<any[]> {
  const file = Bun.file(home.join(rel));
  if (!(await file.exists())) return [];
  return (await file.text()).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

describe("PostToolUse → tool-activity", () => {
  test("every tool call lands one audit row", async () => {
    using home = myosHome("eventlog-activity");
    const result = await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: events.postToolUse("Read", { file_path: "/tmp/notes.md" }),
    });
    expect(result.exitCode).toBe(0);

    const [row] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(row.event).toBe("tool_use");
    expect(row.tool_name).toBe("Read");
    expect(row.session_id).toBe(SESSION_ID);
    expect(row.tool_input_preview).toContain("notes.md");
  });

  test("a Bash call captures command + stdout preview as ground truth", async () => {
    using home = myosHome("eventlog-bash");
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: events.postToolUse(
        "Bash",
        { command: "bun test" },
        { stdout: "42 pass\n0 fail\n", stderr: "", exit_code: 0 },
      ),
    });

    const [row] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(row.ground_truth.command).toBe("bun test");
    expect(row.ground_truth.stdout_preview).toContain("42 pass");
    expect(row.ground_truth.exit_code).toBe(0);
  });

  test("an Edit captures the bounded before/after diff", async () => {
    using home = myosHome("eventlog-edit");
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: events.postToolUse("Edit", {
        file_path: home.join("some/file.ts"),
        old_string: "const a = 1;",
        new_string: "const a = 2;",
      }),
    });

    const [row] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(row.ground_truth.diff).toEqual({ removed: "const a = 1;", added: "const a = 2;" });
  });

  test("a Skill call ADDITIONALLY lands in the skill execution log", async () => {
    using home = myosHome("eventlog-skill");
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: events.postToolUse("Skill", { skill: "Writing", args: "audit README.md" }),
    });

    expect(await rows(home, `${OBS}/tool-activity.jsonl`)).toHaveLength(1);
    const [exec] = await rows(home, ".myos/MYOS/MEMORY/SKILLS/execution.jsonl");
    expect(exec.skill).toBe("Writing");
    expect(exec.args).toBe("audit README.md");
    expect(exec.source).toBe("hook");
  });
});

describe("the other three dispatch paths", () => {
  test("PostToolUseFailure → tool-failures with the error preserved", async () => {
    using home = myosHome("eventlog-failure");
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: {
        session_id: SESSION_ID,
        hook_event_name: "PostToolUseFailure",
        tool_name: "WebFetch",
        tool_input: { url: "https://example.com" },
        error: "connection refused",
      },
    });

    const [row] = await rows(home, `${OBS}/tool-failures.jsonl`);
    expect(row.event).toBe("tool_failure");
    expect(row.error).toBe("connection refused");
  });

  test("StopFailure → a dated security log", async () => {
    using home = myosHome("eventlog-stopfail");
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: { session_id: SESSION_ID, hook_event_name: "StopFailure", error: "API 529" },
    });

    const now = new Date();
    const year = String(now.getFullYear());
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const dir = home.join(`.myos/MYOS/MEMORY/SECURITY/${year}/${month}`);
    const files = (await Array.fromAsync(new Bun.Glob("stop-failures-*.jsonl").scan(dir))).sort();
    expect(files.length).toBe(1);

    const [row] = (await Bun.file(`${dir}/${files[0]}`).text()).trim().split("\n").map((l) => JSON.parse(l));
    expect(row.error_details).toBe("API 529");
  });

  test("ConfigChange → config audit, with the snapshot diff naming what changed", async () => {
    using home = myosHome("eventlog-config", {
      ".myos/settings.json": JSON.stringify({ model: "opus", permissions: { allow: [] } }),
      ".myos/MYOS/MEMORY/STATE/myos-settings-snapshot.json": JSON.stringify({
        model: "sonnet",
        permissions: { allow: [] },
      }),
    });
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: { session_id: SESSION_ID, hook_event_name: "ConfigChange", transcript_path: "" },
    });

    const [row] = await rows(home, `${OBS}/config-changes.jsonl`);
    expect(row.event).toBe("config_change");
    expect(row.config_key).toBe("model");
    expect(row.change_summary).toContain("model");

    // The snapshot advanced, so the next diff has a fresh baseline.
    const snap = JSON.parse(
      await Bun.file(home.join(".myos/MYOS/MEMORY/STATE/myos-settings-snapshot.json")).text(),
    );
    expect(snap.model).toBe("opus");
  });
});

describe("Anti", () => {
  test("Anti: an unknown event name is a no-op: nothing written, exit 0", async () => {
    using home = myosHome("eventlog-unknown");
    const result = await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: { session_id: SESSION_ID, hook_event_name: "SomethingNew" },
    });
    expect(result.exitCode).toBe(0);
    expect(await rows(home, `${OBS}/tool-activity.jsonl`)).toEqual([]);
  });

  test("Anti: empty stdin exits 0 without writing", async () => {
    using home = myosHome("eventlog-empty");
    const result = await runHook(HOOK, { home, cwd: home.path });
    expect(result.exitCode).toBe(0);
    expect(await rows(home, `${OBS}/tool-activity.jsonl`)).toEqual([]);
  });
});

describe("rotation (lib/log-rotation.ts)", () => {
  test("at the cap the live file becomes .1, the old .1 becomes .2, the old .2 is dropped", async () => {
    using home = myosHome("eventlog-rotate");
    const live = `${OBS}/tool-activity.jsonl`;
    home.write(live, "x".repeat(200) + "\n");
    home.write(`${OBS}/tool-activity.1.jsonl`, "gen1\n");
    home.write(`${OBS}/tool-activity.2.jsonl`, "gen2\n");
    const result = await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: events.postToolUse("Read", { file_path: "/tmp/a.md" }),
      env: { MYOS_LOG_ROTATE_BYTES: "100" },
    });
    expect(result.exitCode).toBe(0);
    expect(await Bun.file(home.join(`${OBS}/tool-activity.1.jsonl`)).text()).toBe("x".repeat(200) + "\n");
    expect(await Bun.file(home.join(`${OBS}/tool-activity.2.jsonl`)).text()).toBe("gen1\n");
    expect(await Bun.file(home.join(`${OBS}/tool-activity.3.jsonl`)).exists()).toBe(false);
    expect((await rows(home, live)).length).toBe(1);
  });

  test("under the cap nothing rotates", async () => {
    using home = myosHome("eventlog-norotate");
    const live = `${OBS}/tool-activity.jsonl`;
    home.write(live, JSON.stringify({ event: "old" }) + "\n");
    await runHook(HOOK, { home, cwd: home.path, stdin: events.postToolUse("Read", { file_path: "/tmp/a.md" }) });
    expect((await rows(home, live)).length).toBe(2);
    expect(await Bun.file(home.join(`${OBS}/tool-activity.1.jsonl`)).exists()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// ISC-168: nothing secret shaped reaches a log, and the logs are private
// ---------------------------------------------------------------------------

// Assembled at runtime so no secret shaped literal sits in this file.
const SPECIMENS: Record<string, string> = {
  github: ["ghp", "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8"].join("_"),
  anthropic: ["sk", "ant", "api03", "Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2"].join("-"),
  aws: ["AKIA", "QWERTYUIOPASDFGH"].join(""),
  slack: ["xoxb", "123456789012", "abcdefghijkl"].join("-"),
  bearer: "Bearer " + ["dG9rZW4", "c29tZXRoaW5n", "bG9uZ2Vy"].join("."),
};
/** The part of each specimen that must never appear on disk. */
const TELLTALES = Object.values(SPECIMENS).map((s) => s.slice(-14));

function modeOf(file: string): number {
  return statSync(file).mode & 0o777;
}

describe("secrets never reach a log (lib/secret-shapes.ts)", () => {
  for (const [family, specimen] of Object.entries(SPECIMENS)) {
    test(`a ${family} specimen in command, stdout and stderr comes out masked`, async () => {
      using home = myosHome(`eventlog-secret-${family}`);
      await runHook(HOOK, {
        home,
        cwd: home.path,
        stdin: events.postToolUse(
          "Bash",
          { command: `curl -H "Authorization: ${specimen}" https://example.com` },
          { stdout: `ok\nvalue=${specimen}\n`, stderr: `warn ${specimen}`, exit_code: 0 },
        ),
      });
      const text = await Bun.file(home.join(`${OBS}/tool-activity.jsonl`)).text();
      expect(text).not.toContain(specimen.slice(-14));
      expect(text).toContain("[REDACTED]");
      const [row] = await rows(home, `${OBS}/tool-activity.jsonl`);
      // The row is still an audit row: the command around the secret survives.
      expect(row.ground_truth.command).toContain("curl -H");
      expect(row.ground_truth.stdout_preview).toContain("ok");
    });
  }

  test("Write content and an Edit diff are masked", async () => {
    using home = myosHome("eventlog-secret-write");
    const all = Object.values(SPECIMENS).join("\n");
    await runHook(HOOK, { home, cwd: home.path, stdin: events.postToolUse("Write", { file_path: home.join("a.env"), content: all }) });
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: events.postToolUse("Edit", { file_path: home.join("a.env"), old_string: `K=${SPECIMENS.github}`, new_string: `K=${SPECIMENS.aws}` }),
    });
    const text = await Bun.file(home.join(`${OBS}/tool-activity.jsonl`)).text();
    for (const t of TELLTALES) expect(text).not.toContain(t);
    const [write] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(write.ground_truth.content_bytes).toBe(all.length);
  });

  test("redaction runs before truncation: a token cut by the preview limit leaves no head behind", async () => {
    using home = myosHome("eventlog-secret-cut");
    // The token starts 10 characters before the 500 character command cut.
    const command = "x".repeat(489) + " " + SPECIMENS.github;
    await runHook(HOOK, { home, cwd: home.path, stdin: events.postToolUse("Bash", { command }, { stdout: "", stderr: "" }) });
    const text = await Bun.file(home.join(`${OBS}/tool-activity.jsonl`)).text();
    expect(text).not.toContain("ghp_");
  });

  test("a failure's error text and input are masked", async () => {
    using home = myosHome("eventlog-secret-failure");
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: {
        session_id: SESSION_ID,
        hook_event_name: "PostToolUseFailure",
        tool_name: "Bash",
        tool_input: { command: `GH_TOKEN=${SPECIMENS.github} gh api user` },
        error: `401 for ${SPECIMENS.bearer}`,
      },
    });
    const text = await Bun.file(home.join(`${OBS}/tool-failures.jsonl`)).text();
    for (const t of TELLTALES) expect(text).not.toContain(t);
    expect(text).toContain("401 for");
  });

  test("the settings snapshot holds env values as hashes, and a changed value still shows as a change", async () => {
    const settings = (token: string) =>
      JSON.stringify({ model: "opus", env: { MYOS_DIR: "/h/.myos/MYOS", GH_TOKEN: token }, apiKeyHelper: "pw12345" });
    using home = myosHome("eventlog-secret-snapshot", { ".myos/settings.json": settings(SPECIMENS.github) });
    const SNAP = home.join(".myos/MYOS/MEMORY/STATE/myos-settings-snapshot.json");
    const fire = () => runHook(HOOK, { home, cwd: home.path, stdin: { session_id: SESSION_ID, hook_event_name: "ConfigChange", transcript_path: "" } });

    await fire();
    const snapText = await Bun.file(SNAP).text();
    for (const t of TELLTALES) expect(snapText).not.toContain(t);
    expect(snapText).not.toContain("/h/.myos/MYOS");
    expect(snapText).not.toContain("pw12345");
    const snap = JSON.parse(snapText);
    expect(snap.env.GH_TOKEN).toMatch(/^sha256:[0-9a-f]{12}$/);
    expect(snap.model).toBe("opus");
    expect(modeOf(SNAP)).toBe(0o600);

    // Same settings again: nothing changed.
    await fire();
    // A new token: env shows as changed, and neither value is written anywhere.
    home.write(".myos/settings.json", settings(SPECIMENS.anthropic));
    await fire();
    const audit = await rows(home, `${OBS}/config-changes.jsonl`);
    expect(audit[1].config_key).toBe("unchanged");
    expect(audit[2].config_key).toBe("env");
    const auditText = await Bun.file(home.join(`${OBS}/config-changes.jsonl`)).text();
    for (const t of TELLTALES) expect(auditText).not.toContain(t);
  });

  test("an old raw snapshot is not read as a change, and is rewritten without its secrets", async () => {
    const raw = JSON.stringify({ model: "opus", env: { GH_TOKEN: SPECIMENS.github } });
    using home = myosHome("eventlog-secret-oldsnap", {
      ".myos/settings.json": raw,
      ".myos/MYOS/MEMORY/STATE/myos-settings-snapshot.json": raw,
    });
    await runHook(HOOK, { home, cwd: home.path, stdin: { session_id: SESSION_ID, hook_event_name: "ConfigChange", transcript_path: "" } });
    const [row] = await rows(home, `${OBS}/config-changes.jsonl`);
    expect(row.config_key).toBe("unchanged");
    const snapText = await Bun.file(home.join(".myos/MYOS/MEMORY/STATE/myos-settings-snapshot.json")).text();
    expect(snapText).not.toContain(SPECIMENS.github.slice(-14));
  });
});

describe("log files are private (0600)", () => {
  test("every file the logger creates is 0600", async () => {
    using home = myosHome("eventlog-mode", { ".myos/settings.json": "{}" });
    const fire = (stdin: unknown) => runHook(HOOK, { home, cwd: home.path, stdin });
    await fire(events.postToolUse("Skill", { skill: "Writing", args: "check" }));
    await fire({ session_id: SESSION_ID, hook_event_name: "PostToolUseFailure", tool_name: "Bash", tool_input: {}, error: "boom" });
    await fire({ session_id: SESSION_ID, hook_event_name: "ConfigChange", transcript_path: "" });
    await fire({ session_id: SESSION_ID, hook_event_name: "StopFailure", error: "API 529" });

    const files = [
      `${OBS}/tool-activity.jsonl`,
      `${OBS}/tool-failures.jsonl`,
      `${OBS}/config-changes.jsonl`,
      ".myos/MYOS/MEMORY/SKILLS/execution.jsonl",
      ".myos/MYOS/MEMORY/STATE/myos-settings-snapshot.json",
    ].map((f) => home.join(f));
    const now = new Date();
    const secDir = home.join(`.myos/MYOS/MEMORY/SECURITY/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}`);
    for (const f of await Array.fromAsync(new Bun.Glob("stop-failures-*.jsonl").scan(secDir))) files.push(`${secDir}/${f}`);
    expect(files.length).toBe(6);
    for (const f of files) expect(modeOf(f), f).toBe(0o600);
  });

  test("a log left world readable by an older release is tightened on the next append, generations included", async () => {
    using home = myosHome("eventlog-mode-old");
    const live = home.write(`${OBS}/tool-activity.jsonl`, JSON.stringify({ event: "old" }) + "\n");
    const gen1 = home.write(`${OBS}/tool-activity.1.jsonl`, "gen1\n");
    chmodSync(live, 0o644);
    chmodSync(gen1, 0o644);
    await runHook(HOOK, { home, cwd: home.path, stdin: events.postToolUse("Read", { file_path: "/tmp/a.md" }) });
    expect(modeOf(live)).toBe(0o600);
    expect(modeOf(gen1)).toBe(0o600);
    expect((await rows(home, `${OBS}/tool-activity.jsonl`)).length).toBe(2);
  });
});

describe("stdin cap", () => {
  test("a payload over the cap is not parsed into memory: one oversize row, no content", async () => {
    using home = myosHome("eventlog-cap");
    const stdin = JSON.stringify(events.postToolUse("Write", { file_path: "/tmp/big.txt", content: "A".repeat(4096) }));
    const result = await runHook(HOOK, { home, cwd: home.path, stdin, env: { MYOS_EVENTLOG_STDIN_CAP: "1024" } });
    expect(result.exitCode).toBe(0);
    const [row] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(row.oversize).toBe(true);
    expect(row.tool_name).toBe("Write");
    expect(row.session_id).toBe(SESSION_ID);
    expect(JSON.stringify(row)).not.toContain("AAAA");
  });

  test("Anti: a payload under the cap is logged in full as before", async () => {
    using home = myosHome("eventlog-cap-under");
    await runHook(HOOK, { home, cwd: home.path, stdin: events.postToolUse("Read", { file_path: "/tmp/notes.md" }), env: { MYOS_EVENTLOG_STDIN_CAP: "4096" } });
    const [row] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(row.oversize).toBeUndefined();
    expect(row.tool_input_preview).toContain("notes.md");
  });
});

// ---------------------------------------------------------------------------
// Review round: shapes with no vendor prefix, .env events, linear time
// ---------------------------------------------------------------------------

const { redactSecrets, redactEnvLines, namesEnvFile } = await import(repoPath("payload/hooks/lib/secret-shapes.ts"));

// Assembled at runtime, like the specimens above.
const PASSWORD = ["hunter", "2"].join("");
const BASIC = Buffer.from(`harry:${PASSWORD}`).toString("base64");
const HEX40 = "0123456789abcdef".repeat(2) + "01234567";

describe("credentials with no vendor prefix (lib/secret-shapes.ts)", () => {
  test("curl -u and --user: the password goes, the user and the address stay", () => {
    for (const flag of ["-u ", "--user ", "--user=", "-u"]) {
      const out = redactSecrets(`curl ${flag}harry:${PASSWORD} https://x`);
      expect(out, flag).not.toContain(PASSWORD);
      expect(out, flag).toContain(`${flag}harry:[REDACTED] https://x`);
    }
    // the JSON spelling of a quoted pair, as the input preview holds it
    expect(redactSecrets(JSON.stringify({ command: `curl -u "harry:${PASSWORD}" https://x` }))).not.toContain(PASSWORD);
  });

  test("Anti: -u without a user:password pair is left alone", () => {
    for (const plain of ["git push -u origin main", "git push -u origin main:main", "sort -u names.txt", "id -u"]) {
      expect(redactSecrets(plain)).toBe(plain);
    }
  });

  test("Basic plus base64 is masked, in a header and bare", () => {
    expect(redactSecrets(`Authorization: Basic ${BASIC}`)).toBe("Authorization: Basic [REDACTED]");
    expect(redactSecrets(`curl -H "Authorization: Basic ${BASIC}" https://x`)).not.toContain(BASIC);
    expect(redactSecrets(`sent Basic ${BASIC} to the host`)).not.toContain(BASIC);
    // a short pair is still a credential when the header names it
    expect(redactSecrets("authorization: Basic dTpw")).toBe("authorization: Basic [REDACTED]");
  });

  test("Anti: the word Basic in prose is left alone", () => {
    for (const prose of ["Basic troubleshooting steps", "Basic Troubleshooting for administrators", "Basic authentication is off"]) {
      expect(redactSecrets(prose)).toBe(prose);
    }
  });

  test("a hex run of 32 or more after = or : is masked, whatever the name", () => {
    expect(redactSecrets(`SOMEVENDOR_ORGANIZER=${HEX40}`)).toBe("SOMEVENDOR_ORGANIZER=[REDACTED]");
    expect(redactSecrets(`{"organizer":"${HEX40}"}`)).toBe('{"organizer":"[REDACTED]"}');
    expect(redactSecrets(`organizer: ${HEX40.slice(0, 32)}`)).toBe("organizer: [REDACTED]");
    expect(redactSecrets(`ID=${HEX40.toUpperCase()}`)).toBe("ID=[REDACTED]");
  });

  test("Anti: a bare git commit hash stays, and a short hex value stays", () => {
    const log = `commit ${HEX40}\nAuthor: t\n\n${HEX40} first\n`;
    expect(redactSecrets(log)).toBe(log);
    expect(redactSecrets(`color=${HEX40.slice(0, 31)}`)).toBe(`color=${HEX40.slice(0, 31)}`);
  });

  test("every pass is idempotent", () => {
    const text = `curl -u harry:${PASSWORD} -H "Authorization: Basic ${BASIC}" https://x?k=1 ORG=${HEX40}`;
    expect(redactSecrets(redactSecrets(text))).toBe(redactSecrets(text));
  });
});

describe("redaction is linear in the input", () => {
  // Each of these took seconds or never finished while a pattern could retry from every position.
  const MB = 1_000_000;
  const HOSTILE: Record<string, string> = {
    "a name that repeats KEY": "KEY_".repeat(1_250_000),
    "a name that repeats token, lower case": "token".repeat(MB),
    "one long whitespace run": "secret_access_key" + " ".repeat(5 * MB),
    "whitespace after -u": "curl -u" + " ".repeat(5 * MB),
    "colons": "a:".repeat(2 * MB),
    "equals signs": "=".repeat(5 * MB),
    "hex": "ab".repeat(2 * MB),
    "Basic repeated": "Basic ".repeat(800_000),
    "letters": "a".repeat(5 * MB),
    "url heads": "a://".repeat(MB),
    "names and quotes": `KEY"`.repeat(MB),
    "three part token heads": "eyJaaaaaaaa.".repeat(400_000),
    "whitespace after Bearer": "Bearer" + " ".repeat(5 * MB),
    "a PEM head that never ends": "-----BEGIN " + "A ".repeat(2 * MB),
  };
  for (const [what, text] of Object.entries(HOSTILE)) {
    test(`${what}: ${(text.length / MB).toFixed(1)} MB in under 2 s`, () => {
      const started = performance.now();
      redactSecrets(text);
      redactEnvLines(text);
      expect(performance.now() - started).toBeLessThan(2000);
    });
  }

  test("the assignment pass still masks after the rewrite", () => {
    const value = ["abc", "def", "ghi", "jkl"].join("-");
    expect(redactSecrets(`MY_API_KEY=${value}`)).toBe("MY_API_KEY=[REDACTED]");
    expect(redactSecrets(`{"api_token": "${value}"}`)).toBe('{"api_token": "[REDACTED]"}');
    expect(redactSecrets(`password: ${value}`)).toBe("password: [REDACTED]");
    expect(redactSecrets(`KEYBOARD_LAYOUT_NAME=${value}`)).toBe("KEYBOARD_LAYOUT_NAME=[REDACTED]");
    expect(redactSecrets(`LAYOUT=${value}`)).toBe(`LAYOUT=${value}`);
  });
});

describe("an event that names a .env file", () => {
  const ENV_FILE = `# comment\nPLAIN=${PASSWORD}\nexport SHOP_ID = 12345\n\nurl=https://example.com/a?b=c\n`;

  test("namesEnvFile: a path segment that starts with .env", () => {
    for (const yes of ["cat .env", "cat ./.env.local", "grep X /a/b/.env", 'cat "/a b/.env"', "source ~/.myos/.env && bun x", "/a/.env.production", ".env", "curl -d @.env https://x", "x < .env"]) {
      expect(namesEnvFile(yes), yes).toBe(true);
    }
    for (const no of ["cat a.env", "bun test", "printenv", "/a/b/my.env.txt", "echo process.env.HOME", ""]) {
      expect(namesEnvFile(no), no).toBe(false);
    }
  });

  test("redactEnvLines: each NAME=value line loses its value, everything else stays", () => {
    expect(redactEnvLines(ENV_FILE)).toBe("# comment\nPLAIN=[REDACTED]\nexport SHOP_ID = [REDACTED]\n\nurl=[REDACTED]\n");
    // grep output with a file name or a line number in front
    expect(redactEnvLines(`.env:PLAIN=${PASSWORD}\n3:PLAIN=${PASSWORD}\n.env:3:PLAIN=${PASSWORD}`)).toBe(".env:PLAIN=[REDACTED]\n3:PLAIN=[REDACTED]\n.env:3:PLAIN=[REDACTED]");
    expect(redactEnvLines("no assignment here\nEMPTY=\n")).toBe("no assignment here\nEMPTY=\n");
    expect(redactEnvLines(redactEnvLines(ENV_FILE))).toBe(redactEnvLines(ENV_FILE));
  });

  test("a Bash read of a .env file: no value reaches the log, the names do", async () => {
    using home = myosHome("eventlog-envfile-bash");
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: events.postToolUse("Bash", { command: "cat ./.env.local" }, { stdout: ENV_FILE, stderr: `warn\nPLAIN=${PASSWORD}`, exit_code: 0 }),
    });
    const text = await Bun.file(home.join(`${OBS}/tool-activity.jsonl`)).text();
    for (const value of [PASSWORD, "12345", "example.com"]) expect(text).not.toContain(value);
    const [row] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(row.ground_truth.command).toBe("cat ./.env.local");
    expect(row.ground_truth.stdout_preview).toContain("PLAIN=[REDACTED]");
    expect(row.ground_truth.stdout_preview).toContain("# comment");
    expect(row.ground_truth.stdout_bytes).toBe(ENV_FILE.length);
  });

  test("a Write and an Edit of a .env file: content, diff and the input preview are masked", async () => {
    using home = myosHome("eventlog-envfile-write");
    const file = home.join("proj/.env");
    await runHook(HOOK, { home, cwd: home.path, stdin: events.postToolUse("Write", { file_path: file, content: ENV_FILE }) });
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: events.postToolUse("Edit", { file_path: file, old_string: `PLAIN=${PASSWORD}`, new_string: "PLAIN=other-12345" }),
    });
    await runHook(HOOK, {
      home,
      cwd: home.path,
      stdin: { session_id: SESSION_ID, hook_event_name: "PostToolUseFailure", tool_name: "Edit", tool_input: { file_path: file, old_string: `PLAIN=${PASSWORD}`, new_string: "x" }, error: "no match" },
    });
    const text = (await Bun.file(home.join(`${OBS}/tool-activity.jsonl`)).text()) + (await Bun.file(home.join(`${OBS}/tool-failures.jsonl`)).text());
    for (const value of [PASSWORD, "12345", "example.com"]) expect(text).not.toContain(value);
    const [write, edit] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(write.ground_truth.file_path).toBe(file);
    expect(write.ground_truth.content_preview).toContain("PLAIN=[REDACTED]");
    expect(write.tool_input_preview).toContain("/proj/.env");
    expect(edit.ground_truth.diff.added).toBe("PLAIN=[REDACTED]");
  });

  test("Anti: the same lines in an event that names no .env file are logged as before", async () => {
    using home = myosHome("eventlog-envfile-anti");
    await runHook(HOOK, { home, cwd: home.path, stdin: events.postToolUse("Bash", { command: "cat config.ini" }, { stdout: "PLAIN=visible-value\n", stderr: "" }) });
    await runHook(HOOK, { home, cwd: home.path, stdin: events.postToolUse("Write", { file_path: home.join("a.ini"), content: "PLAIN=visible-value\n" }) });
    const [bash, write] = await rows(home, `${OBS}/tool-activity.jsonl`);
    expect(bash.ground_truth.stdout_preview).toContain("PLAIN=visible-value");
    expect(write.ground_truth.content_preview).toContain("PLAIN=visible-value");
  });
});
