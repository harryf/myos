#!/usr/bin/env bun
/**
 * myos statusline: deliberately lean.
 * Shows: myos version │ model │ context-window state │ rate limits │ cwd │ loaded context files.
 * Nothing else. No STATE dimensions, no weather, no location, no quotes.
 *
 * Input: Claude Code statusline JSON on stdin.
 * Fields used: model.display_name, workspace.current_dir (fallback cwd),
 *              context_window.used_percentage / total_input_tokens / context_window_size,
 *              rate_limits.five_hour / seven_day (used_percentage, resets_at): sent on a
 *              subscription session only; with none of it on stdin the segment is absent.
 */
import { existsSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { homedir } from "os";

const HOME = homedir();
const MYOS_HOME = process.env.CLAUDE_CONFIG_DIR || join(HOME, ".myos");

function tilde(p: string): string {
  return p.startsWith(HOME) ? "~" + p.slice(HOME.length) : p;
}

let input: any = {};
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {}

const version = (() => {
  try { return readFileSync(join(MYOS_HOME, "MYOS", "VERSION"), "utf8").trim(); }
  catch { return "?"; }
})();

const model: string = input?.model?.display_name || input?.model?.id || "";
const cwd: string = input?.workspace?.current_dir || input?.cwd || process.cwd();

// Context window state
const cw = input?.context_window || {};
let ctx = "ctx ?";
if (typeof cw.used_percentage === "number") {
  ctx = `ctx ${Math.round(cw.used_percentage)}%`;
  if (typeof cw.context_window_size === "number" && typeof cw.total_input_tokens === "number") {
    const freeK = Math.max(0, Math.round((cw.context_window_size - cw.total_input_tokens) / 1000));
    ctx += ` (${freeK}k free)`;
  }
} else if (typeof cw.total_input_tokens === "number" && typeof cw.context_window_size === "number") {
  ctx = `ctx ${Math.round((cw.total_input_tokens / cw.context_window_size) * 100)}%`;
}

// Rate limits, straight from stdin: "5h 42% till 14:30 · 7d 18%". At most 27 columns.
// Field names after LifeOS 10 LIFEOS/STATUSLINE/State.ts (MIT).
function usedPercent(window: any): number | null {
  const used = window?.used_percentage;
  return typeof used === "number" && Number.isFinite(used) ? Math.min(100, Math.max(0, Math.round(used))) : null;
}
/** Local HH:MM of a reset given as epoch seconds or an ISO string; "" when it is neither. */
function resetClock(at: unknown): string {
  const date = typeof at === "number" && at > 0 ? new Date(at * 1000) : typeof at === "string" ? new Date(at) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
const fiveHour = usedPercent(input?.rate_limits?.five_hour);
const sevenDay = usedPercent(input?.rate_limits?.seven_day);
const fiveReset = fiveHour === null ? "" : resetClock(input.rate_limits.five_hour.resets_at);
const limits = [
  fiveHour === null ? "" : `5h ${fiveHour}%${fiveReset ? ` till ${fiveReset}` : ""}`,
  sevenDay === null ? "" : `7d ${sevenDay}%`,
].filter(Boolean).join(" · ");

// Significant context files (full paths): myos-global + project-local CLAUDE.md files.
const ctxFiles: string[] = [];
const globalMd = join(MYOS_HOME, "CLAUDE.md");
if (existsSync(globalMd)) ctxFiles.push(tilde(globalMd));
// Walk up from cwd collecting CLAUDE.md files (Claude Code loads these).
let dir = cwd;
const seen = new Set<string>();
while (dir && dir !== HOME && !seen.has(dir)) {
  seen.add(dir);
  for (const cand of [join(dir, "CLAUDE.md"), join(dir, ".claude", "CLAUDE.md")]) {
    if (existsSync(cand)) ctxFiles.push(tilde(cand));
  }
  const parent = dirname(dir);
  if (parent === dir) break;
  dir = parent;
}

const parts = [
  `myos v${version}`,
  model,
  ctx,
  limits,
  tilde(cwd),
  ctxFiles.length ? `ctx-files: ${ctxFiles.join(" · ")}` : "",
].filter(Boolean);

console.log(parts.join(" │ "));
