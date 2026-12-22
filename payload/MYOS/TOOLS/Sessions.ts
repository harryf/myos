#!/usr/bin/env bun
/**
 * Sessions.ts: find the sessions that were cut off in the middle of their work.
 *
 *   bun "$MYOS_DIR/TOOLS/Sessions.ts" restore [--since 24h] [--json]
 *
 * After a crash, a closed terminal or a restart, `restore` reads every main session transcript
 * written in the window and says how each one stopped. A session whose last turn never closed
 * (a prompt with no answer, a tool call with no result, a tool result nothing read, an answer
 * still being written, a request that failed) is listed with its directory, its last prompt,
 * the time of its last record and the line that resumes it:
 *
 *   cd <cwd> && myos --resume <id>
 *
 * It prints; you run the lines you want. It never resumes anything, opens no terminal, starts
 * no process and writes nothing.
 *
 * Left out: sessions whose last turn closed (idle), subagent transcripts (they live in a
 * session's own folder), headless runs (scheduled or SDK; only sessions a person ran in a
 * terminal are listed) and sessions whose process is still running, as far as Claude Code's
 * own `sessions/<pid>.json` files say. A session the person closed on purpose in the middle
 * of a turn reads the same as one a crash took; the window keeps that list short.
 *
 * Provenance: the tail reading (classifyTail, readTail, the transcript listing) is ported from
 * LifeOS v10.0.311.1, LIFEOS/TOOLS/SessionTranscript.ts, after the method in
 * LIFEOS/DOCUMENTATION/Sessions/SessionRestore.md (MIT licence, github.com/danielmiessler/LifeOS).
 * Not ported: the session registry and its hook, reopening tabs, the first prompt sent to a
 * reopened session, the check for another session holding the same files.
 */

import { closeSync, openSync, readFileSync, readdirSync, readSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const USAGE = `usage: Sessions.ts restore [--since 24h] [--json]

Lists the sessions whose last turn never closed, each with its directory, last prompt, time and
the line that resumes it (cd <cwd> && myos --resume <id>). Read only: it resumes nothing.
  --since <N>m|<N>h|<N>d   how far back to look, by the transcript's last write (default 24h)
  --json                   one JSON object: { since, interrupted: [...], skipped: { idle, running, headless, unknown } }
Exit: 0 (also when nothing was cut off), 2 on bad usage.`;

export type TurnState = "interrupted" | "idle" | "unknown";

export interface TailRead {
  /** interrupted: the last turn never closed. idle: it closed. unknown: the tail holds no turn. */
  state: TurnState;
  /** One plain line saying what the transcript ends on. */
  why: string;
  /** Timestamp of the last record that carries one. */
  lastActivity: string | null;
  /** The first directory the records name. `readTranscript` settles it against the folder the transcript is filed under. */
  cwd: string | null;
  /** Every directory the records name, in order. */
  cwds: string[];
  /** True when a person ran it in a terminal. */
  interactive: boolean;
}

type Rec = Record<string, any>;

/** The config dir: CLAUDE_CONFIG_DIR when the launcher set it, else ~/.myos. */
export function configDir(env: Record<string, string | undefined> = process.env): string {
  return env.CLAUDE_CONFIG_DIR || join(env.HOME ?? "", ".myos");
}

/** Claude Code's directory name for a working directory: every character outside [A-Za-z0-9] becomes a dash. */
export function encodeCwd(cwd: string): string { return cwd.replace(/[^A-Za-z0-9]/g, "-"); }

const SESSION_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl$/;

/** Every main-session transcript written to since `sinceMs`. Subagent transcripts live in subdirectories and are not listed. */
export function recentTranscripts(sinceMs: number, dir: string): { sessionId: string; path: string; mtimeMs: number }[] {
  const out: { sessionId: string; path: string; mtimeMs: number }[] = [];
  let projects: string[] = [];
  try { projects = readdirSync(dir); } catch { return out; }
  for (const p of projects) {
    let files: string[] = [];
    try { files = readdirSync(join(dir, p)); } catch { continue; }
    for (const f of files) {
      if (!SESSION_FILE.test(f)) continue;
      const path = join(dir, p, f);
      try {
        const st = statSync(path);
        if (st.isFile() && st.mtimeMs >= sinceMs) out.push({ sessionId: f.slice(0, 36), path, mtimeMs: st.mtimeMs });
      } catch { /* gone between the listing and the stat */ }
    }
  }
  return out;
}

/** The parsed records in `bytes` of a transcript, from its end (or its start). A line cut by the window is dropped. */
export function readTail(path: string, bytes: number = 2 * 1024 * 1024, fromStart = false): Rec[] {
  const size = statSync(path).size;
  const len = Math.min(bytes, size);
  const buf = Buffer.alloc(len);
  const fd = openSync(path, "r");
  try { readSync(fd, buf, 0, len, fromStart ? 0 : size - len); } finally { closeSync(fd); }
  const lines = buf.toString("utf-8").split("\n");
  if (len < size) { if (fromStart) lines.pop(); else lines.shift(); }
  const out: Rec[] = [];
  for (const l of lines) {
    if (!l) continue;
    try { out.push(JSON.parse(l)); } catch { /* a line the crash tore */ }
  }
  return out;
}

function textOf(rec: Rec): string {
  const c = rec?.message?.content;
  if (typeof c === "string") return c;
  if (!Array.isArray(c)) return "";
  return c.map((b: Rec) => (typeof b?.text === "string" ? b.text : "")).join(" ");
}

function blockTypes(rec: Rec): string[] {
  const c = rec?.message?.content;
  return Array.isArray(c) ? c.map((b: Rec) => String(b?.type ?? "")) : [];
}

/** A slash command the harness ran itself (/exit, /model, a `!` shell line): no model turn follows it. */
const LOCAL_COMMAND = /^\s*<(command-name|command-message|local-command-stdout|local-command-stderr|local-command-caveat|bash-input|bash-stdout|bash-stderr)>/;

function clip(s: string, n: number): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > n ? flat.slice(0, n) : flat;
}

/**
 * How the session's last turn stands. Pure: the records in, the reading out.
 *
 * The turn is closed when the harness wrote its end-of-turn record after the last message, when
 * the last message is the model's finished answer, or when the person stopped it themselves.
 * Anything else that ends on a message is a turn the process never got to finish.
 */
export function classifyTail(records: Rec[]): TailRead {
  let last: Rec | null = null, lastIdx = -1, endIdx = -1;
  let lastActivity: string | null = null, interactive = false;
  const cwds: string[] = [];
  records.forEach((r, i) => {
    if (!r || typeof r !== "object") return;
    if (typeof r.timestamp === "string") lastActivity = r.timestamp;
    if (typeof r.cwd === "string" && r.cwd.startsWith("/") && !cwds.includes(r.cwd)) cwds.push(r.cwd);
    if (r.entrypoint === "cli") interactive = true;
    if (r.isSidechain) return;
    if (r.type === "system" && (r.subtype === "turn_duration" || r.subtype === "stop_hook_summary")) endIdx = i;
    if (r.type !== "user" && r.type !== "assistant") return;
    // A compaction summary is the harness talking to the model, and idle compaction writes one into a
    // session nobody is using; the turn before it decides.
    if (r.isMeta || r.isCompactSummary) return;
    if (r.type === "user" && typeof r.message?.content === "string" && LOCAL_COMMAND.test(r.message.content)) return;
    last = r; lastIdx = i;
  });
  const base = { lastActivity, cwd: cwds[0] ?? null, cwds, interactive };
  if (!last) return { state: "unknown", why: "no turn in the end of the transcript", ...base };
  const rec: Rec = last;
  if (endIdx > lastIdx) return { state: "idle", why: "its last turn finished", ...base };

  if (rec.type === "assistant") {
    const types = blockTypes(rec);
    if (rec.isApiErrorMessage || rec.message?.model === "<synthetic>") return { state: "interrupted", why: `its last request failed: ${clip(textOf(rec), 50)}`, ...base };
    if (types.includes("tool_use")) return { state: "interrupted", why: "it stopped in the middle of a tool call", ...base };
    const stop = rec.message?.stop_reason;
    if (stop === "end_turn" || stop === "stop_sequence") return { state: "idle", why: "its last turn finished", ...base };
    return { state: "interrupted", why: "it stopped while the model was still answering", ...base };
  }

  const text = textOf(rec);
  if (/^\s*\[Request interrupted by user/.test(text)) return { state: "idle", why: "the person stopped its last turn", ...base };
  if (blockTypes(rec).includes("tool_result")) return { state: "interrupted", why: "a tool had answered and the model never read it", ...base };
  if (/^\s*<task-notification>/.test(text)) return { state: "interrupted", why: "background work ended and the result was never read", ...base };
  return { state: "interrupted", why: `a prompt was never answered: ${clip(text, 50)}`, ...base };
}

/** The last thing the person typed, flattened to one line and cut at 80 characters; null when the records hold none. */
export function lastPrompt(records: Rec[]): string | null {
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i];
    if (!r || r.type !== "user" || r.isSidechain || r.isMeta || r.isCompactSummary) continue;
    if (blockTypes(r).includes("tool_result")) continue;
    const text = textOf(r);
    if (!text.trim() || LOCAL_COMMAND.test(text) || /^\s*(<task-notification>|\[Request interrupted by user)/.test(text)) continue;
    return clip(text, 80);
  }
  return null;
}

export interface SessionRead extends TailRead { sessionId: string; path: string; prompt: string | null }

/**
 * The reading for one transcript file; unknown when it cannot be read. `cwd` is the directory the transcript is
 * filed under, or null when no record names it: the last directory a session moved to is not where it resumes.
 */
export function readTranscript(path: string): SessionRead {
  const sessionId = basename(path).slice(0, 36);
  try {
    const records = readTail(path);
    const read = classifyTail(records);
    const folder = basename(dirname(path));
    const filedUnder = (cs: string[]) => cs.find((c) => encodeCwd(c) === folder) ?? null;
    const cwd = filedUnder(read.cwds) ?? filedUnder(readTail(path, 256 * 1024, true).map((r) => r?.cwd).filter((c) => typeof c === "string"));
    return { ...read, cwd, sessionId, path, prompt: lastPrompt(records) };
  } catch {
    return { state: "unknown", why: "the transcript could not be read", lastActivity: null, cwd: null, cwds: [], interactive: false, sessionId, path, prompt: null };
  }
}

/**
 * Session ids whose process is alive, from Claude Code's own registry: `sessions/<pid>.json` under the config dir,
 * each naming that process's session. A file whose pid no longer exists names nothing. Cheap on purpose: no process
 * list is read, so a pid the system has since given to another program counts as alive and hides its old session.
 */
export function runningSessions(dir: string): Set<string> {
  const out = new Set<string>();
  let files: string[] = [];
  try { files = readdirSync(dir); } catch { return out; }
  for (const f of files) {
    const m = /^(\d+)\.json$/.exec(f);
    if (!m) continue;
    try {
      const id = JSON.parse(readFileSync(join(dir, f), "utf-8"))?.sessionId;
      if (typeof id !== "string" || !id) continue;
      process.kill(Number(m[1]), 0);
      out.add(id);
    } catch (e) {
      // EPERM: the process exists and belongs to someone else, which is still a live pid.
      if ((e as NodeJS.ErrnoException)?.code === "EPERM") { try { out.add(JSON.parse(readFileSync(join(dir, f), "utf-8")).sessionId); } catch { /* unreadable */ } }
    }
  }
  return out;
}

export function parseSince(s: string): number | null {
  const m = /^(\d+)([mhd])$/.exec(s);
  if (!m || Number(m[1]) <= 0) return null;
  return Number(m[1]) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as "m" | "h" | "d"];
}

/** The line that resumes a session from the directory it was started in. A directory is quoted only when it must be. */
export function resumeLine(cwd: string | null, sessionId: string): string {
  const resume = `myos --resume ${sessionId}`;
  if (!cwd) return resume;
  const quoted = /^[A-Za-z0-9_\/.@%+=:,-]+$/.test(cwd) ? cwd : `'${cwd.replace(/'/g, `'\\''`)}'`;
  return `cd ${quoted} && ${resume}`;
}

export interface RestoreReport {
  since: string;
  interrupted: { sessionId: string; cwd: string | null; prompt: string | null; lastActivity: string | null; why: string; resume: string }[];
  skipped: { idle: number; running: number; headless: number; unknown: number };
}

export function restore(since: string, env: Record<string, string | undefined> = process.env, now = Date.now()): RestoreReport {
  const ms = parseSince(since);
  if (ms === null) throw new Error(`bad window: ${since}`);
  const root = configDir(env);
  const running = runningSessions(join(root, "sessions"));
  const report: RestoreReport = { since, interrupted: [], skipped: { idle: 0, running: 0, headless: 0, unknown: 0 } };
  const found = recentTranscripts(now - ms, join(root, "projects")).sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const t of found) {
    if (running.has(t.sessionId)) { report.skipped.running++; continue; }
    const read = readTranscript(t.path);
    if (read.state === "unknown") { report.skipped.unknown++; continue; }
    if (!read.interactive) { report.skipped.headless++; continue; }
    if (read.state === "idle") { report.skipped.idle++; continue; }
    report.interrupted.push({
      sessionId: t.sessionId, cwd: read.cwd, prompt: read.prompt,
      lastActivity: read.lastActivity ?? new Date(t.mtimeMs).toISOString(), why: read.why, resume: resumeLine(read.cwd, t.sessionId),
    });
  }
  return report;
}

/** `2026-12-22 14:05` in local time. */
function localTime(iso: string | null): string {
  const d = new Date(iso ?? "");
  if (Number.isNaN(d.getTime())) return "time unknown";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function render(r: RestoreReport): string {
  const s = r.skipped;
  const left = `Left out: ${s.idle} idle, ${s.running} still running, ${s.headless} headless, ${s.unknown} unreadable.`;
  if (!r.interrupted.length) return `No session was cut off in the last ${r.since}.\n${left}`;
  const blocks = r.interrupted.map((x) => [
    `${localTime(x.lastActivity)}  ${x.cwd ?? "(directory unknown: run it from where the session was started)"}`,
    `  stopped: ${x.why}`,
    `  prompt:  ${x.prompt ?? "(not in the end of the transcript)"}`,
    `  ${x.resume}`,
  ].join("\n"));
  return `${r.interrupted.length} session${r.interrupted.length === 1 ? "" : "s"} cut off in the last ${r.since}:\n\n${blocks.join("\n\n")}\n\n${left}`;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) { console.log(USAGE); process.exit(0); }
  let since = "24h", json = false, bad = argv[0] !== "restore";
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === "--json") json = true;
    else if (argv[i] === "--since" && argv[i + 1] !== undefined && parseSince(argv[i + 1]!) !== null) since = argv[++i]!;
    else bad = true;
  }
  if (bad) { console.error(USAGE); process.exit(2); }
  const report = restore(since);
  console.log(json ? JSON.stringify(report, null, 2) : render(report));
}
