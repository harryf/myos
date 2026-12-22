/**
 * LoopDetector watches PostToolUse for the three stuck-agent shapes: exact
 * repeat, a-b-a-b oscillation, failure hammering: and injects one LOOP
 * DETECTED context line per episode. The dedupe and cooldown matter as much
 * as the detection: an alert that re-fires every tool call trains the model
 * to ignore it.
 */

import { describe, expect, test } from "bun:test";

import { events, myosHome, runHook, type HookResult } from "./harness.ts";

const HOOK = "payload/hooks/LoopDetector.hook.ts";

function contextOf(result: HookResult): string | null {
  if (!result.stdout.trim()) return null;
  return JSON.parse(result.stdout).hookSpecificOutput.additionalContext;
}

function readCall(home: any, file: string) {
  return runHook(HOOK, {
    home,
    stdin: events.postToolUse("Read", { file_path: file }),
  });
}

describe("detection", () => {
  test("the third identical call trips the exact-repeat alarm, once", async () => {
    using home = myosHome("loop-repeat");
    expect(contextOf(await readCall(home, "a.ts"))).toBeNull();
    expect(contextOf(await readCall(home, "a.ts"))).toBeNull();

    const third = await readCall(home, "a.ts");
    expect(contextOf(third)).toContain("[LOOP DETECTED]");
    expect(contextOf(third)).toContain("Read");

    // Same episode, immediately after: deduped.
    expect(contextOf(await readCall(home, "a.ts"))).toBeNull();
  });

  test("varied inputs never trip anything", async () => {
    using home = myosHome("loop-varied");
    for (let i = 0; i < 6; i++) {
      const result = await runHook(HOOK, {
        home,
        stdin: events.postToolUse(`Tool${i}`, { index: i }),
      });
      expect(contextOf(result)).toBeNull();
    }
  });

  test("a-b-a-b oscillation trips on the fourth call", async () => {
    using home = myosHome("loop-osc");
    const a = () => runHook(HOOK, { home, stdin: events.postToolUse("Read", { f: "a" }) });
    const b = () => runHook(HOOK, { home, stdin: events.postToolUse("Edit", { f: "b" }) });

    await a();
    await b();
    await a();
    const fourth = await b();
    expect(contextOf(fourth)).toContain("flip-flopping");
  });

  test("repeated failures of one tool read as hammering", async () => {
    using home = myosHome("loop-hammer");
    let alert: string | null = null;
    for (let i = 0; i < 5; i++) {
      const result = await runHook(HOOK, {
        home,
        stdin: events.postToolUse("Bash", { command: `run ${i}` }, undefined, {
          error: "command not found",
        }),
      });
      alert = contextOf(result) ?? alert;
    }
    expect(alert).toContain("[LOOP DETECTED]");
    expect(alert).toContain("failed");
  });

  test("state is per-session: another session's window starts clean", async () => {
    using home = myosHome("loop-sessions");
    await readCall(home, "a.ts");
    await readCall(home, "a.ts");
    const otherSession = await runHook(HOOK, {
      home,
      stdin: events.postToolUse("Read", { file_path: "a.ts" }, undefined, {
        session_id: "someone-else",
      }),
    });
    expect(contextOf(otherSession)).toBeNull();
  });
});

describe("self-test", () => {
  test("the built-in --selftest passes", async () => {
    using home = myosHome("loop-selftest");
    // The selftest scratches under TMPDIR || cwd; point it at the sandbox.
    const result = await runHook(HOOK, { home, args: ["--selftest"], env: { TMPDIR: home.path } });
    expect(result.stdout).toContain("SELFTEST: PASS");
    expect(result.exitCode).toBe(0);
  });
});

describe("Anti", () => {
  test("Anti: malformed stdin exits 0 with no output", async () => {
    using home = myosHome("loop-badstdin");
    const result = await runHook(HOOK, { home, stdin: "{not json" });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("");
  });
});

// ISC-176: a subagent's tool calls are not the main session's loop.
describe("subagent calls (stdin carries agent_id)", () => {
  const SUB = { agent_id: "agent-abc123", agent_type: "Explore" };
  const subRead = (home: any, file: string) =>
    runHook(HOOK, { home, stdin: events.postToolUse("Read", { file_path: file }, undefined, SUB) });

  test("three identical subagent calls trip nothing and leave no state", async () => {
    using home = myosHome("loop-subagent");
    for (let i = 0; i < 4; i++) {
      const r = await subRead(home, "a.ts");
      expect(r.exitCode).toBe(0);
      expect(contextOf(r)).toBeNull();
    }
    expect(await Bun.file(home.join(".myos/MYOS/MEMORY/STATE/loop-detector")).exists()).toBe(false);
  });

  test("subagent calls do not count toward the parent's window", async () => {
    using home = myosHome("loop-subagent-mixed");
    expect(contextOf(await readCall(home, "a.ts"))).toBeNull();
    await subRead(home, "a.ts");
    await subRead(home, "a.ts");
    // Only the parent's second call: no alarm yet.
    expect(contextOf(await readCall(home, "a.ts"))).toBeNull();
    expect(contextOf(await readCall(home, "a.ts"))).toContain("[LOOP DETECTED]");
  });

  test("Anti: agent_type alone (a main session started with --agent) is still watched", async () => {
    using home = myosHome("loop-agent-type");
    const call = () => runHook(HOOK, { home, stdin: events.postToolUse("Read", { file_path: "a.ts" }, undefined, { agent_type: "Engineer" }) });
    await call();
    await call();
    expect(contextOf(await call())).toContain("[LOOP DETECTED]");
  });
});
