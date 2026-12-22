#!/usr/bin/env bun
/**
 * ISABashSync.hook.ts (PostToolUse Bash): an ISA written through the shell
 * reaches MEMORY/STATE/work.json, the same as one written with Write or Edit.
 *
 * Why it exists: ISASync only hears Write, Edit and MultiEdit. An ISA written
 * with a heredoc, `sed -i`, `tee` or a script never reached the registry, so
 * the ISA gates and LoadContext went blind (found 22 December 2026: work.json
 * had not moved since the 16th). It is its own hook, not a wider matcher on
 * ISASync, because an upgrade adds a new registration to an existing
 * settings.json but never changes the matcher of one that is already there.
 *
 * How it decides, without parsing shell:
 *   1. Every ISA this session has synced before (lib/isa-sync.ts keeps path
 *      and mtime): if the mtime moved, it was written. This catches a script
 *      that never names the file.
 *   2. Every ISA.md path the command names that this session does not know
 *      yet: synced only when its mtime falls inside the command's run
 *      (`duration_ms` from the harness, else the last minute). Reading an old
 *      ISA with cat or grep binds nothing.
 *
 * Cost on a Bash call that names no ISA, in a session with no ISA: one stdin
 * parse, one substring test, one existsSync. work.json is not opened.
 *
 * A task ISA (MEMORY/WORK/<slug>/) also gets its per claim checkpoint commit,
 * when a checkpoint allowlist exists. A subagent's call (`agent_id`) is
 * ignored. No output; exits 0 on every path.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { isaHome, knownIsas, syncIsaFile } from "./lib/isa-sync";
import { getMyosDir } from "./lib/paths";
import { isSubagentCall } from "./lib/subagent";

/** Slack for the time between the command ending and this hook starting. */
const WINDOW_SLACK_MS = 5_000;
/** The window when the harness sends no duration. */
const DEFAULT_WINDOW_MS = 60_000;
const MAX_NAMED = 20;

function mtimeOf(path: string): number | null {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return null;
  }
}

function expandVars(word: string): string {
  const home = process.env.HOME ?? homedir();
  return word
    .replace(/^~(?=\/)/, home)
    .replace(/\$\{?HOME\}?(?=\/|$)/g, home)
    .replace(/\$\{?MYOS_DIR\}?(?=\/|$)/g, getMyosDir());
}

/** Existing ISA paths the command text names, resolved against cwd and any `cd` target. */
export function namedIsaPaths(command: string, cwd: string): string[] {
  if (!command.includes("ISA.md")) return [];
  const words = command.match(/"[^"\n]*ISA\.md"|'[^'\n]*ISA\.md'|[^\s"'<>|;&()=]*ISA\.md/g) ?? [];
  const bases = [cwd];
  for (const m of command.matchAll(/(?:^|&&|;|\n)\s*cd\s+("[^"\n]+"|'[^'\n]+'|[^\s;|&]+)/g)) {
    const dir = expandVars(m[1]!.replace(/^["']|["']$/g, ""));
    if (!dir.includes("$")) bases.push(isAbsolute(dir) ? dir : resolve(cwd, dir));
  }
  const found = new Set<string>();
  for (const raw of words) {
    const word = expandVars(raw.replace(/^["']|["']$/g, ""));
    if (word.includes("$")) continue; // a variable this hook cannot expand
    for (const candidate of isAbsolute(word) ? [word] : bases.map((b) => resolve(b, word))) {
      if (isaHome(candidate) && existsSync(candidate)) found.add(candidate);
    }
    if (found.size >= MAX_NAMED) break;
  }
  return [...found];
}

/** The ISAs this Bash call wrote, by the two rules in the header. */
export function writtenIsas(input: any): string[] {
  const command: string = typeof input?.tool_input?.command === "string" ? input.tool_input.command : "";
  const known = knownIsas(input?.session_id);
  const written: string[] = [];
  for (const [path, synced] of Object.entries(known)) {
    const now = mtimeOf(path);
    if (now !== null && now !== synced) written.push(path);
  }
  const named = namedIsaPaths(command, typeof input?.cwd === "string" && input.cwd ? input.cwd : process.cwd());
  if (named.length) {
    const ran = typeof input?.duration_ms === "number" && input.duration_ms >= 0 ? input.duration_ms : DEFAULT_WINDOW_MS;
    const since = Date.now() - ran - WINDOW_SLACK_MS;
    for (const path of named) {
      if (path in known) continue;
      const now = mtimeOf(path);
      if (now !== null && now >= since) written.push(path);
    }
  }
  return written;
}

async function main(): Promise<void> {
  let input: any;
  try {
    input = JSON.parse(readFileSync(0, "utf-8"));
  } catch {
    return;
  }
  if (!input || input.tool_name !== "Bash" || isSubagentCall(input)) return;
  const written = writtenIsas(input);
  if (!written.length) return;
  for (const path of written) {
    try { syncIsaFile(path, input.session_id); } catch { /* next */ }
  }
  const tasks = written.filter((p) => isaHome(p) === "task");
  if (!tasks.length) return;
  // Loaded only now: the common path never pays for the checkpoint code.
  const { checkpoint, checkpointsOff } = await import("./CheckpointPerISC.hook");
  if (checkpointsOff()) return;
  for (const path of tasks) await checkpoint(path);
}

if (import.meta.main) {
  try {
    await main();
  } catch {
    /* a registry sync must never break a tool call */
  }
  process.exit(0);
}
