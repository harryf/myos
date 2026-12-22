/**
 * Sessions restore lists the sessions whose last turn never closed, with the
 * line that resumes each. What matters: the reading of a transcript's tail is
 * right both ways (cut off against idle), subagents, headless runs and live
 * sessions are left out, the window holds, and the command only reads.
 */

import { describe, expect, test } from "bun:test";
import { mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { bunExe, repoPath, run, tempHome, type HomeDir } from "../harness.ts";

const TOOL = "payload/MYOS/TOOLS/Sessions.ts";
const { classifyTail, encodeCwd, parseSince, lastPrompt, resumeLine } = await import(repoPath(TOOL));

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CWD = "/work/demo";

type Rec = Record<string, unknown>;
let clock = Date.parse("2026-12-22T10:00:00.000Z");
const stamp = () => new Date((clock += 1000)).toISOString();
const base = (cwd = CWD, entrypoint = "cli") => ({ cwd, entrypoint, timestamp: stamp(), isSidechain: false });

const prompt = (text: string, cwd?: string, entrypoint?: string): Rec => ({ type: "user", ...base(cwd, entrypoint), message: { role: "user", content: text } });
const answer = (text: string, stop = "end_turn"): Rec => ({ type: "assistant", ...base(), message: { role: "assistant", model: "m", stop_reason: stop, content: [{ type: "text", text }] } });
const toolCall = (): Rec => ({ type: "assistant", ...base(), message: { role: "assistant", model: "m", stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "Bash", input: {} }] } });
const toolResult = (): Rec => ({ type: "user", ...base(), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] } });
const turnEnd = (): Rec => ({ type: "system", subtype: "turn_duration", ...base() });
const bookkeeping = (): Rec => ({ type: "last-prompt", sessionId: "x" });

/** Write a transcript under the sandbox config dir; `ageHours` sets how long ago it was last written. */
function transcript(home: HomeDir, id: string, records: Rec[], opts: { cwd?: string; ageHours?: number; sub?: string } = {}): string {
  const folder = join(home.myos, "projects", encodeCwd(opts.cwd ?? CWD), ...(opts.sub ? [id, "subagents"] : []));
  mkdirSync(folder, { recursive: true });
  const file = join(folder, opts.sub ? `${opts.sub}.jsonl` : `${id}.jsonl`);
  writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  if (opts.ageHours) { const t = (Date.now() - opts.ageHours * 3_600_000) / 1000; utimesSync(file, t, t); }
  return file;
}

const cli = (home: HomeDir, args: string[]) => run([bunExe(), repoPath(TOOL), ...args], { env: home.env() });

function snapshot(dir: string): string[] {
  return (readdirSync(dir, { recursive: true }) as string[]).sort().map((p) => { const s = statSync(join(dir, p)); return `${p}:${s.size}:${s.mtimeMs}`; });
}

describe("reading a transcript's tail", () => {
  test("a tool call with no result, a result nobody read and a prompt nobody answered are cut off", () => {
    expect(classifyTail([prompt("go"), toolCall()]).state).toBe("interrupted");
    expect(classifyTail([prompt("go"), toolCall(), toolResult()]).state).toBe("interrupted");
    const unanswered = classifyTail([prompt("first"), answer("done"), turnEnd(), prompt("second ask")]);
    expect(unanswered.state).toBe("interrupted");
    expect(unanswered.why).toContain("second ask");
    expect(classifyTail([prompt("go"), answer("half an ans", "max_tokens")]).state).toBe("interrupted");
    expect(classifyTail([prompt("go"), { ...answer("Not logged in"), isApiErrorMessage: true }]).state).toBe("interrupted");
  });

  test("a finished answer, an end-of-turn record and a turn the person stopped are idle", () => {
    expect(classifyTail([prompt("go"), answer("done")]).state).toBe("idle");
    expect(classifyTail([prompt("go"), toolCall(), toolResult(), answer("done", "tool_use"), turnEnd()]).state).toBe("idle");
    expect(classifyTail([prompt("go"), toolCall(), prompt("[Request interrupted by user]")]).state).toBe("idle");
  });

  test("bookkeeping, meta, compaction, slash commands and subagent records are not turns", () => {
    const closed = [prompt("go"), answer("done"), turnEnd()];
    const noise: Rec[] = [
      bookkeeping(),
      { ...prompt("caveat"), isMeta: true },
      { ...prompt("summary"), isCompactSummary: true },
      prompt("<command-name>/exit</command-name>"),
      { ...toolCall(), isSidechain: true },
    ];
    expect(classifyTail([...closed, ...noise]).state).toBe("idle");
    expect(classifyTail([prompt("go"), toolCall(), ...noise]).state).toBe("interrupted");
    expect(classifyTail([bookkeeping()]).state).toBe("unknown");
    expect(classifyTail([]).state).toBe("unknown");
  });

  test("the reading carries the cwd, the last time and whether a person ran it", () => {
    const r = classifyTail([prompt("go", "/a/b"), toolCall()]);
    expect(r.cwd).toBe("/a/b");
    expect(r.interactive).toBe(true);
    expect(r.lastActivity).toMatch(/^2026-12-22T/);
    expect(classifyTail([prompt("go", "/a/b", "sdk-cli")]).interactive).toBe(false);
  });
});

describe("small parts", () => {
  test("the last prompt skips tool results, commands and notifications, and is cut at 80 characters", () => {
    const long = "x".repeat(200);
    expect(lastPrompt([prompt("first"), answer("a"), prompt(`${long}`), toolCall(), toolResult(), prompt("<command-name>/model</command-name>")])).toBe("x".repeat(80));
    expect(lastPrompt([prompt("line one\n  line two")])).toBe("line one line two");
    expect(lastPrompt([{ type: "user", ...base(), message: { content: [{ type: "text", text: "from blocks" }] } }])).toBe("from blocks");
    expect(lastPrompt([toolCall()])).toBeNull();
  });

  test("the window takes minutes, hours and days", () => {
    expect(parseSince("90m")).toBe(90 * 60_000);
    expect(parseSince("24h")).toBe(24 * 3_600_000);
    expect(parseSince("7d")).toBe(7 * 86_400_000);
    for (const bad of ["", "24", "h", "0h", "1w", "-2h"]) expect(parseSince(bad)).toBeNull();
  });

  test("the resume line quotes a directory only when it must", () => {
    expect(resumeLine("/work/demo", ID(1))).toBe(`cd /work/demo && myos --resume ${ID(1)}`);
    expect(resumeLine("/work/Show Promotion/it's", ID(1))).toBe(`cd '/work/Show Promotion/it'\\''s' && myos --resume ${ID(1)}`);
    expect(resumeLine(null, ID(1))).toBe(`myos --resume ${ID(1)}`);
  });

  test("a working directory is filed under its name with every other character a dash", () => {
    expect(encodeCwd("/Users/x/.myos/My Code")).toBe("-Users-x--myos-My-Code");
  });
});

describe("restore", () => {
  test("lists each cut off session with cwd, prompt, time and its resume line; leaves idle ones out", async () => {
    using home = tempHome("sessions-restore");
    transcript(home, ID(1), [prompt("build the thing please"), toolCall()]);
    transcript(home, ID(2), [prompt("all done here"), answer("done"), turnEnd()]);
    transcript(home, ID(3), [prompt("y".repeat(120), "/work/Show Promotion")], { cwd: "/work/Show Promotion" });

    const r = await cli(home, ["restore"]);
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain(`cd /work/demo && myos --resume ${ID(1)}`);
    expect(r.stdout).toContain("build the thing please");
    expect(r.stdout).toContain("/work/demo");
    expect(r.stdout).toMatch(/2026-12-22 \d\d:\d\d/);
    expect(r.stdout).toContain(`cd '/work/Show Promotion' && myos --resume ${ID(3)}`);
    expect(r.stdout).toContain("y".repeat(80));
    expect(r.stdout).not.toContain("y".repeat(81));
    expect(r.stdout).not.toContain(ID(2));
    expect(r.stdout.match(/myos --resume/g)?.length).toBe(2);
  });

  test("the window is 24 hours unless --since says otherwise", async () => {
    using home = tempHome("sessions-window");
    transcript(home, ID(1), [prompt("old work"), toolCall()], { ageHours: 48 });
    const day = await cli(home, ["restore"]);
    expect(day.exitCode).toBe(0);
    expect(day.stdout).not.toContain(ID(1));
    expect(day.stdout).toContain("No session was cut off in the last 24h");
    const wide = await cli(home, ["restore", "--since", "3d"]);
    expect(wide.stdout).toContain(`myos --resume ${ID(1)}`);
  });

  test("subagent transcripts, headless runs and sessions still running are left out", async () => {
    using home = tempHome("sessions-skips");
    // A parent that finished, with a subagent transcript that ends mid tool call.
    transcript(home, ID(1), [prompt("parent"), answer("done"), turnEnd()]);
    transcript(home, ID(1), [prompt("child"), toolCall()], { sub: "agent-a0dca506ff4497ebb" });
    // A scheduled or SDK run.
    transcript(home, ID(2), [prompt("headless", CWD, "sdk-cli"), { ...toolCall(), entrypoint: "sdk-cli" }]);
    // A session whose process is alive: Claude Code names it in sessions/<pid>.json.
    transcript(home, ID(3), [prompt("still working"), toolCall()]);
    mkdirSync(join(home.myos, "sessions"), { recursive: true });
    writeFileSync(join(home.myos, "sessions", `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: ID(3) }));
    // The same registry naming a dead process does not hide a session.
    transcript(home, ID(4), [prompt("really cut off"), toolCall()]);
    writeFileSync(join(home.myos, "sessions", "999999.json"), JSON.stringify({ pid: 999999, sessionId: ID(4) }));

    const r = await cli(home, ["restore", "--json"]);
    expect(r.exitCode).toBe(0);
    const body = JSON.parse(r.stdout);
    expect(body.interrupted.map((s: any) => s.sessionId)).toEqual([ID(4)]);
    expect(body.skipped).toEqual({ idle: 1, running: 1, headless: 1, unknown: 0 });
  });

  test("--json carries the fields the plain output shows", async () => {
    using home = tempHome("sessions-json");
    transcript(home, ID(1), [prompt("build it"), toolCall()]);
    const body = JSON.parse((await cli(home, ["restore", "--json"])).stdout);
    expect(body.since).toBe("24h");
    const s = body.interrupted[0];
    expect(s.sessionId).toBe(ID(1));
    expect(s.cwd).toBe(CWD);
    expect(s.prompt).toBe("build it");
    expect(s.why).toBe("it stopped in the middle of a tool call");
    expect(s.resume).toBe(`cd /work/demo && myos --resume ${ID(1)}`);
    expect(typeof s.lastActivity).toBe("string");
  });

  test("the cwd is the folder the transcript is filed under, not where the session moved to", async () => {
    using home = tempHome("sessions-cwd");
    transcript(home, ID(1), [prompt("start", "/work/demo"), prompt("moved", "/work/demo/sub"), { ...toolCall(), cwd: "/work/demo/sub" }]);
    const body = JSON.parse((await cli(home, ["restore", "--json"])).stdout);
    expect(body.interrupted[0].cwd).toBe("/work/demo");
  });

  test("a torn last line is passed over", async () => {
    using home = tempHome("sessions-torn");
    const file = transcript(home, ID(1), [prompt("go"), toolCall()]);
    writeFileSync(file, readFileSync(file, "utf8") + '{"type":"assistant","mess');
    const body = JSON.parse((await cli(home, ["restore", "--json"])).stdout);
    expect(body.interrupted.length).toBe(1);
  });

  test("it only reads: the config dir is byte for byte as it was", async () => {
    using home = tempHome("sessions-readonly");
    transcript(home, ID(1), [prompt("go"), toolCall()]);
    transcript(home, ID(2), [prompt("done"), answer("ok")]);
    // The config dir only: bun keeps its own transpile cache elsewhere under HOME.
    const before = snapshot(home.myos);
    await cli(home, ["restore"]);
    await cli(home, ["restore", "--json", "--since", "7d"]);
    expect(snapshot(home.myos)).toEqual(before);
  });

  test("no projects folder is an empty answer, not an error", async () => {
    using home = tempHome("sessions-empty");
    const r = await cli(home, ["restore"]);
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("No session was cut off");
  });
});

describe("the command line", () => {
  test("--help exits 0; no command, an unknown command or option, or a bad window exits 2", async () => {
    using home = tempHome("sessions-usage");
    const help = await cli(home, ["--help"]);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("Sessions.ts restore [--since 24h] [--json]");
    for (const args of [[], ["resume"], ["restore", "--dry-rnu"], ["restore", "--since", "soon"], ["restore", "--since"]]) {
      const r = await cli(home, args);
      expect(r.exitCode).toBe(2);
    }
  });

  test("the source starts no process and opens no terminal", () => {
    const source = readFileSync(repoPath(TOOL), "utf8");
    for (const banned of ["spawn", "child_process", "writeFileSync", "appendFileSync", "mkdirSync", "osascript", "open -a"]) expect(source).not.toContain(banned);
  });
});
