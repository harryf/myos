/**
 * HookContract: the cross hook properties no single hook's test can own.
 *
 * Silent unwiring is the failure class: a hook file that is registered
 * nowhere never runs and nothing notices. So the contract is two way (every
 * registered command points at a real file; every file is registered or a
 * named sub-gate of StopGates), plus the ordering, timeout and anti
 * properties the whole layer promises.
 */
import { describe, expect, test } from "bun:test";
import { cpSync, readdirSync, readFileSync } from "node:fs";

import { bunExe, repoPath, run, tempDir } from "../harness.ts";

interface HookCommand {
  event: string;
  matcher?: string;
  command: string;
  type?: string;
  async?: boolean;
  timeout?: number;
}

const settings = JSON.parse(readFileSync(repoPath("payload/settings.template.json"), "utf8"));

function registeredCommands(): HookCommand[] {
  const out: HookCommand[] = [];
  for (const [event, groups] of Object.entries(settings.hooks ?? {}) as [string, any[]][]) {
    for (const group of groups) {
      for (const hook of group?.hooks ?? []) {
        out.push({ event, matcher: group.matcher, command: hook.command, type: hook.type, async: hook.async, timeout: hook.timeout });
      }
    }
  }
  return out;
}

function hookPathOf(command: string): string | null {
  const m = command.match(/__MYOS_HOME__\/hooks\/([\w.-]+\.hook\.(?:ts|sh))/);
  return m ? m[1]! : null;
}

const onDisk = new Set(readdirSync(repoPath("payload/hooks")).filter((f) => /\.hook\.(ts|sh)$/.test(f)));

/** The exact shipped set: adding or dropping a hook is a decision made here. */
const TARGET = [
  "AgentInvocation", "CheckpointPerISC", "ContextReduction", "DriftReminder", "EventLogger", "ExternalContent",
  "FormatGate", "HookHealer", "ISABashSync", "ISACloseGate", "ISAFoldGate", "ISAGate", "ISAStaleWriteGuard",
  "ISASync", "LastResponseCache", "LoadContext", "LoopDetector", "ModelRungGuard", "PromptProcessing",
  "PublicPushGate", "SessionCleanup", "StopGates", "SubagentRules", "TaskGovernance", "TimeContext", "TokenLog",
  "TrialClock", "VerificationGate",
];

/** Gates StopGates imports and runs; each stays runnable alone via its shim. */
const SUB_GATES: Record<string, string> = {
  "FormatGate.hook.ts": "StopGates.hook.ts",
  "VerificationGate.hook.ts": "StopGates.hook.ts",
  "ISACloseGate.hook.ts": "StopGates.hook.ts",
  "ISAFoldGate.hook.ts": "StopGates.hook.ts",
  "ISAGate.hook.ts": "StopGates.hook.ts",
};

describe("the shipped set", () => {
  test("payload/hooks holds exactly the target hooks", () => {
    const names = [...onDisk].map((f) => f.replace(/\.hook\.(ts|sh)$/, "")).sort();
    expect(names).toEqual([...TARGET].sort());
  });
});

describe("registration parity", () => {
  const registered = new Set(registeredCommands().map((c) => hookPathOf(c.command)).filter(Boolean) as string[]);

  test("every registered hook command points at a file that ships", () => {
    expect(registered.size).toBeGreaterThan(0);
    for (const file of registered) expect(onDisk.has(file), `registered hooks/${file} is not in payload/hooks`).toBe(true);
  });

  test("every hook file is registered or a StopGates sub-gate", () => {
    for (const file of onDisk) {
      expect(registered.has(file) || file in SUB_GATES, `payload/hooks/${file} will never run`).toBe(true);
    }
  });

  test("sub-gates are not registered on their own (they would run twice)", () => {
    for (const [sub, via] of Object.entries(SUB_GATES)) {
      expect(registered.has(sub), `${sub} is registered directly and via ${via}`).toBe(false);
      expect(registered.has(via)).toBe(true);
    }
  });

  test("TypeScript hooks are registered via `bun <path>` so they survive losing their exec bit", () => {
    for (const cmd of registeredCommands()) {
      const file = hookPathOf(cmd.command);
      if (file?.endsWith(".ts")) expect(cmd.command, `${cmd.event} ${file}`).toStartWith("bun ");
    }
  });

  test("every entry is a command hook with a timeout; no http hooks anywhere", () => {
    for (const cmd of registeredCommands()) {
      expect(cmd.type, `${cmd.event} ${cmd.command}`).toBe("command");
      expect(typeof cmd.timeout, `${cmd.event} ${cmd.command} has no timeout`).toBe("number");
    }
    expect(JSON.stringify(settings.hooks)).not.toContain('"http"');
    expect(JSON.stringify(settings.hooks)).not.toContain("http://");
  });
});

describe("ordering and placement", () => {
  const byEvent = (event: string) => registeredCommands().filter((c) => c.event === event).map((c) => hookPathOf(c.command));

  test("Stop runs LastResponseCache, then StopGates", () => {
    expect(byEvent("Stop")).toEqual(["LastResponseCache.hook.ts", "StopGates.hook.ts"]);
  });

  test("StopGates dispatches the gates in the documented order", () => {
    const src = readFileSync(repoPath("payload/hooks/StopGates.hook.ts"), "utf8");
    const order = src.match(/GATES: GateModule\[\] = \[([^\]]+)\]/)![1]!.split(",").map((s) => s.trim());
    expect(order).toEqual(["formatGate", "verificationGate", "isaCloseGate", "isaFoldGate", "isaGate"]);
  });

  test("SessionStart and UserPromptSubmit carry the documented hooks in order", () => {
    expect(byEvent("SessionStart")).toEqual(["HookHealer.hook.ts", "LoadContext.hook.ts", "TrialClock.hook.ts"]);
    expect(byEvent("UserPromptSubmit")).toEqual([
      "TimeContext.hook.ts", "DriftReminder.hook.ts", "PromptProcessing.hook.ts", "ModelRungGuard.hook.ts",
    ]);
  });

  test("PromptProcessing, ModelRungGuard, EventLogger and TokenLog are async; gates are not", () => {
    const cmds = registeredCommands();
    for (const name of ["PromptProcessing", "ModelRungGuard", "EventLogger", "TokenLog"]) {
      for (const c of cmds.filter((c) => hookPathOf(c.command) === `${name}.hook.ts`)) expect(c.async, name).toBe(true);
    }
    for (const name of ["StopGates", "PublicPushGate", "ISAStaleWriteGuard"]) {
      for (const c of cmds.filter((c) => hookPathOf(c.command) === `${name}.hook.ts`)) expect(c.async ?? false, name).toBe(false);
    }
  });

  test("an ISA write is heard from both sides: ISASync on the file tools, ISABashSync on Bash", () => {
    const post = registeredCommands().filter((c) => c.event === "PostToolUse");
    expect(post.find((c) => hookPathOf(c.command) === "ISASync.hook.ts")?.matcher).toBe("Write|Edit|MultiEdit");
    expect(post.find((c) => hookPathOf(c.command) === "ISABashSync.hook.ts")?.matcher).toBe("Bash");
    expect(post.find((c) => hookPathOf(c.command) === "ExternalContent.hook.ts")?.matcher).toBe("WebFetch|WebSearch");
  });

  test("every subagent start runs SubagentRules, whatever the agent type", () => {
    const start = registeredCommands().filter((c) => c.event === "SubagentStart");
    expect(start.map((c) => hookPathOf(c.command))).toEqual(["SubagentRules.hook.ts"]);
    expect(start[0]!.matcher).toBeUndefined();
    expect(start[0]!.async ?? false).toBe(false);
  });

  test("PublicPushGate guards Bash, ISAStaleWriteGuard guards Write|Edit before the tool runs", () => {
    const pre = registeredCommands().filter((c) => c.event === "PreToolUse");
    expect(pre.find((c) => hookPathOf(c.command) === "PublicPushGate.hook.ts")?.matcher).toBe("Bash");
    expect(pre.find((c) => hookPathOf(c.command) === "ISAStaleWriteGuard.hook.ts")?.matcher).toBe("Write|Edit");
  });
});

describe("anti properties", () => {
  const files = [...onDisk, ...readdirSync(repoPath("payload/hooks/lib")).map((f) => `lib/${f}`)];
  const sources = files.map((f) => ({ f, src: readFileSync(repoPath("payload/hooks", f), "utf8") }));

  test("no hook spawns `claude` or imports Inference", () => {
    for (const { f, src } of sources) {
      expect(src, f).not.toMatch(/Inference(\.ts)?['"]/);
      expect(src, f).not.toMatch(/spawn(Sync)?\(\s*\[?\s*['"]claude['"]/);
      expect(src, f).not.toMatch(/exec(File)?(Sync)?\(\s*['"]claude\b/);
    }
  });

  test("no voice, notification server, kitty, Pulse, telegram, pmai or 31337 reference", () => {
    for (const { f, src } of sources) expect(src, f).not.toMatch(/31337|ntfy|osascript|elevenlabs|kitty|voice|pulse|telegram|pmai/i);
  });

  test("no ~/Projects assumption (Harry keeps projects in ~/Code)", () => {
    for (const { f, src } of sources) expect(src, f).not.toMatch(/\bProjects\b/);
  });

  test("no hook shells out through execSync", () => {
    for (const { f, src } of sources) expect(src, f).not.toMatch(/execSync\(/);
  });

  test("no em dash character in any hook source", () => {
    for (const { f, src } of sources) expect(src.includes("\u2014"), f).toBe(false);
  });

  test("no hook answers a permission request (ISC-166)", () => {
    // The approver overrode the ask list: a push went through unasked. Native
    // rules and auto mode decide; no hook may register for, or emit, a decision.
    expect(Object.keys(settings.hooks)).not.toContain("PermissionRequest");
    for (const { f, src } of sources) {
      expect(src, f).not.toMatch(/PermissionRequest/);
      expect(src, f).not.toMatch(/behavior["']?\s*:\s*["']allow/);
    }
  });

  test("no hook but the rtk rewriter answers allow before a tool runs", () => {
    // ContextReduction pairs its rewritten command with an allow (the documented
    // way to rewrite input). It is the one known exception, named here so a
    // second one cannot arrive unseen. Whether that allow lets a rewritten
    // `git push` past the ask rule is an open question outside ISC-166.
    const KNOWN = new Set(["ContextReduction.hook.sh"]);
    const answering = sources.filter(({ src }) => /permissionDecision["']?\s*:\s*["']allow/.test(src)).map(({ f }) => f);
    expect(answering.filter((f) => !KNOWN.has(f))).toEqual([]);
  });

  test("ExternalContent and SubagentRules make no network or model call", () => {
    for (const f of ["ExternalContent.hook.ts", "SubagentRules.hook.ts"]) {
      const src = readFileSync(repoPath("payload/hooks", f), "utf8");
      expect(src, f).not.toMatch(/from ["'](node:)?(child_process|https?|net)["']|\bfetch\(|Bun\.spawn|Inference/);
    }
  });

  test("every hook file bundles for bun", () => {
    for (const f of [...onDisk].filter((f) => f.endsWith(".ts"))) {
      const r = Bun.spawnSync([bunExe(), "build", repoPath("payload/hooks", f), "--target=bun", "--outfile=/dev/null"], {
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(r.exitCode, `${f}: ${new TextDecoder().decode(r.stderr)}`).toBe(0);
    }
  });
});

describe("upgrade of an install that still has the approver (ISC-166)", () => {
  /** A settings.json as the previous release wrote it, plus one hook of the user's own. */
  function previousInstall() {
    const dir = tempDir("contract-upgrade");
    const home = dir.path;
    cpSync(repoPath("payload/hooks"), dir.join("hooks"), { recursive: true });
    const rendered = readFileSync(repoPath("payload/settings.template.json"), "utf8").replaceAll("__MYOS_HOME__", home);
    dir.write("template.json", rendered);

    const old = JSON.parse(rendered);
    const approver = { type: "command", command: `bun '${home}/hooks/Safety.hook.ts'`, timeout: 5 };
    delete old.hooks.SubagentStart;
    old.hooks.PostToolUse = old.hooks.PostToolUse.filter((g: any) => !JSON.stringify(g).includes("ISABashSync"));
    for (const g of old.hooks.PostToolUse) {
      if (g.matcher === "WebFetch|WebSearch") g.hooks = [approver];
    }
    old.hooks.PermissionRequest = [
      { matcher: "Bash|Write|Edit|MultiEdit", hooks: [approver] },
      { matcher: "Bash", hooks: [{ type: "command", command: "bun /somewhere/else/my-own-check.ts", timeout: 5 }] },
    ];
    dir.write("settings.json", JSON.stringify(old, null, 2));
    return dir;
  }

  const upgrade = (dir: { path: string; join(...p: string[]): string }, ...flags: string[]) =>
    run([bunExe(), repoPath("payload/MYOS/TOOLS/MergeSettings.ts"), "--upgrade", "--template", dir.join("template.json"), "--existing", dir.join("settings.json"), ...flags], { cwd: dir.path });

  test("the stale registration goes on both events, the user's own hook stays, the new hooks arrive", async () => {
    using dir = previousInstall();
    const result = await upgrade(dir, "--apply");
    expect(result.exitCode, result.stderr).toBe(0);
    expect(result.stdout).toContain("hooks.PermissionRequest: dropped hooks/Safety.hook.ts");
    expect(result.stdout).toContain("hooks.PostToolUse: dropped hooks/Safety.hook.ts");

    const after = JSON.parse(readFileSync(dir.join("settings.json"), "utf8"));
    expect(JSON.stringify(after.hooks)).not.toContain("Safety.hook.ts");
    // What is left on the event is the user's alone.
    expect(after.hooks.PermissionRequest).toEqual([
      { matcher: "Bash", hooks: [{ type: "command", command: "bun /somewhere/else/my-own-check.ts", timeout: 5 }] },
    ]);
    const commandsOn = (event: string) => (after.hooks[event] ?? []).flatMap((g: any) => g.hooks.map((h: any) => `${g.matcher ?? "*"} ${h.command}`));
    expect(commandsOn("PostToolUse")).toContain(`WebFetch|WebSearch bun '${dir.path}/hooks/ExternalContent.hook.ts'`);
    expect(commandsOn("PostToolUse")).toContain(`Bash bun '${dir.path}/hooks/ISABashSync.hook.ts'`);
    expect(commandsOn("SubagentStart")).toEqual([`* bun '${dir.path}/hooks/SubagentRules.hook.ts'`]);
  });

  test("with no hook of the user's on it, the event disappears; a second run changes nothing", async () => {
    using dir = previousInstall();
    const settings = JSON.parse(readFileSync(dir.join("settings.json"), "utf8"));
    settings.hooks.PermissionRequest.pop();
    dir.write("settings.json", JSON.stringify(settings, null, 2));

    expect((await upgrade(dir, "--apply")).exitCode).toBe(0);
    const once = readFileSync(dir.join("settings.json"), "utf8");
    expect(JSON.parse(once).hooks.PermissionRequest ?? []).toEqual([]);
    const again = await upgrade(dir, "--apply");
    expect(again.stdout).toContain("untouched");
    expect(readFileSync(dir.join("settings.json"), "utf8")).toBe(once);
  });

  test("every hook the upgraded file registers under the install exists on disk", async () => {
    using dir = previousInstall();
    await upgrade(dir, "--apply");
    const after = readFileSync(dir.join("settings.json"), "utf8");
    const paths = [...after.matchAll(new RegExp(`${dir.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/hooks/([\\w.-]+)`, "g"))].map((m) => m[1]!);
    expect(paths.length).toBeGreaterThan(10);
    for (const p of paths) expect(onDisk.has(p), p).toBe(true);
  });
});
