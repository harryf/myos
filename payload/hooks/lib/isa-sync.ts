/**
 * isa-sync.ts: the one way an ISA on disk reaches MEMORY/STATE/work.json, and
 * the small per session note of which ISAs a session has synced.
 *
 * Two hooks call syncIsaFile():
 *   ISASync      after a Write, Edit or MultiEdit names the ISA
 *   ISABashSync  after a Bash call wrote it (heredoc, sed -i, a script)
 *
 * The note (MEMORY/STATE/isa-sync/<session>.json, path -> mtime in ms) is what
 * lets ISABashSync see a Bash write that never names the file: the ISA's mtime
 * no longer matches what this session last synced.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { ARTIFACT_FILENAME, LEGACY_ARTIFACT_FILENAME, parseFrontmatter, syncToWorkJson } from "./isa-utils";
import { myosPath } from "./paths";

const WORK_SEGMENT = "MEMORY/WORK/";
const PRUNE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** The ISA's home, or null when the path is not an ISA. */
export function isaHome(filePath: string): "task" | "project" | null {
  const name = basename(filePath);
  if (filePath.includes(WORK_SEGMENT)) {
    return name === ARTIFACT_FILENAME || name === LEGACY_ARTIFACT_FILENAME ? "task" : null;
  }
  return name === ARTIFACT_FILENAME ? "project" : null;
}

export function projectSlug(isaPath: string): string {
  const dir = basename(dirname(isaPath)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `project-${dir || "root"}`;
}

const noteDir = () => myosPath("MEMORY", "STATE", "isa-sync");

function noteFile(sessionId: string): string {
  return join(noteDir(), `${sessionId.replace(/[^A-Za-z0-9_-]/g, "")}.json`);
}

/** ISA path -> the mtime (ms) this session last synced. Empty when the session has synced none. */
export function knownIsas(sessionId: string | undefined): Record<string, number> {
  if (!sessionId) return {};
  try {
    const f = noteFile(sessionId);
    if (!existsSync(f)) return {};
    const parsed = JSON.parse(readFileSync(f, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function pruneOldNotes(): void {
  try {
    const now = Date.now();
    for (const entry of readdirSync(noteDir())) {
      const p = join(noteDir(), entry);
      try { if (now - statSync(p).mtimeMs > PRUNE_AFTER_MS) rmSync(p, { force: true }); } catch { /* next */ }
    }
  } catch { /* best effort */ }
}

function rememberIsa(sessionId: string | undefined, filePath: string): void {
  if (!sessionId) return;
  try {
    const f = noteFile(sessionId);
    mkdirSync(noteDir(), { recursive: true });
    if (!existsSync(f)) pruneOldNotes();
    const known = knownIsas(sessionId);
    known[filePath] = statSync(filePath).mtimeMs;
    writeFileSync(`${f}.tmp`, JSON.stringify(known));
    renameSync(`${f}.tmp`, f);
  } catch { /* a missing note only means the next Bash drift is not seen */ }
}

/** Mirrors one ISA file into work.json. False when the path is not a readable ISA. */
export function syncIsaFile(filePath: string, sessionId: string | undefined): boolean {
  const home = isaHome(filePath);
  if (!home || !existsSync(filePath)) return false;
  const content = readFileSync(filePath, "utf-8");
  const fm = parseFrontmatter(content);
  if (!fm) return false;
  if (!fm.slug && home === "project") fm.slug = projectSlug(filePath);
  syncToWorkJson(fm, filePath, content, sessionId);
  // After the sync: a resume after complete writes the ISA back.
  rememberIsa(sessionId, filePath);
  return true;
}
