#!/usr/bin/env bun
/**
 * @version 1.0.0
 * EventLogger.hook.ts - Unified observability event logger
 *
 * Consolidation (2026-07-10, hook consolidation pass): merges FIVE
 * behavior-preserving append-JSONL loggers into one dispatcher keyed on
 * `hook_event_name`. None of these emit model-context output: they only
 * append structured events and (for PostToolUse) bump the ISA heartbeat.
 *
 * Merged sources (each logic block preserved byte-for-behavior):
 *   1. ToolActivityTracker.hook.ts  → PostToolUse (all tools). Ground-truth
 *      audit → MEMORY/OBSERVABILITY/tool-activity.jsonl + ISA heartbeat bump.
 *   2. SkillExecutionLog.hook.ts    → PostToolUse (Skill only). Additional
 *      write → MEMORY/SKILLS/execution.jsonl. Runs IN ADDITION to (1): both
 *      files are written on a Skill PostToolUse; downstream reads execution.jsonl.
 *   3. ToolFailureTracker.hook.ts   → PostToolUseFailure →
 *      MEMORY/OBSERVABILITY/tool-failures.jsonl.
 *   4. StopFailureHandler.hook.ts   → StopFailure →
 *      MEMORY/SECURITY/<YYYY>/<MM>/stop-failures-<YYYY-MM-DD>.jsonl (log-only).
 *   5. ConfigAudit.hook.ts          → ConfigChange →
 *      MEMORY/OBSERVABILITY/config-changes.jsonl.
 *
 * DISPATCH:
 *   PostToolUse        → tool-activity ALWAYS, + skill-execution when tool==Skill
 *   PostToolUseFailure → tool-failure
 *   StopFailure        → stop-failure
 *   ConfigChange       → config-audit
 *
 * ONE IMPROVEMENT over the pre-merge behavior: ConfigAudit's settings snapshot
 * moved from volatile /tmp/myos-settings-snapshot.json to
 * MEMORY/STATE/myos-settings-snapshot.json so the diff baseline survives reboots
 * (previously it lost its baseline on every restart, forcing an "initial
 * snapshot" no-diff on the first ConfigChange after boot).
 *
 * SECRETS (ISC-168): every string that lands in a file here goes through
 * capture() or previewJson(): secret shaped values are replaced first
 * (lib/secret-shapes.ts), then the text is cut, so a cut can never leave the
 * head of a token behind. The settings snapshot holds env values as hashes.
 * Every file is created 0600 and an older world readable one is tightened on
 * the next append. Stdin is capped (10 MB): an oversize event gets one row
 * with its tool name and no content.
 * Rules lifted from LifeOS 10.0.311.1, install/hooks/lib/event-capture.ts (MIT).
 *
 * .ENV EVENTS: a value in a .env file often has no shape (a short password, an
 * id). When a Bash command or a file_path names a .env file, every NAME=value
 * line in that event's logged text (input preview, stdout, stderr, content,
 * diff, error) loses its value; the names and the file path stay.
 *
 * Every event path is registered to this ONE file (matcher * for PostToolUse
 * subsumes the former Skill-matcher entry). Fail-open throughout: any error is
 * logged to stderr and the process exits 0 so a logging fault never blocks a turn.
 */

import {
  existsSync,
  mkdirSync,
  appendFileSync,
  chmodSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'fs';
import { createHash } from 'crypto';
import { dirname, join } from 'path';
import { execFileSync } from 'child_process';
import { myosPath, getSettingsPath } from './lib/paths';
import { getISOTimestamp, getLocalDate, getYearMonth } from './lib/time';
import { bumpLastToolActivity } from './lib/isa-utils';
import { DEFAULT_MAX_BYTES, GENERATIONS, generationPath, rotateIfLarge } from './lib/log-rotation';
import { namesEnvFile, redactDeep, redactEnvLines, redactSecrets } from './lib/secret-shapes';
import {
  buildExecutionLine,
  extractSkillArgs,
  extractSkillName,
  isoZTimestamp,
} from './lib/skill-log-core';

// ── Stdin reader: 2 s ceiling and a size cap ────────────────────────────────
// A fast stream could buffer without bound inside the 2 s window. Over the cap
// the read stops; the caller logs one oversize row from the head.
// MYOS_EVENTLOG_STDIN_CAP exists for tests; the real cap is 10 MB.
function stdinCap(): number {
  const n = Number(process.env.MYOS_EVENTLOG_STDIN_CAP);
  return Number.isFinite(n) && n > 0 ? n : 10_000_000;
}

async function readStdin(): Promise<{ raw: string; over: boolean }> {
  const cap = stdinCap();
  return new Promise((resolve) => {
    let data = '';
    let settled = false;
    const finish = (over: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      process.stdin.pause();
      resolve({ raw: data, over });
    };
    const timer = setTimeout(() => finish(false), 2000);
    process.stdin.on('data', (chunk) => {
      if (settled) return;
      data += chunk.toString();
      if (data.length > cap) finish(true);
    });
    process.stdin.on('end', () => finish(false));
    process.stdin.on('error', () => finish(false));
  });
}

// ── Capture rules: redact, then cut; private files ─────────────────────────

/** Extra text redacted past the cut, so a token that starts inside the kept
 * window and runs past it still matches its shape. */
const REDACT_MARGIN = 4096;
const PRIVATE_MODE = 0o600;

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + '...[truncated]' : s;
}

/** Redact, then truncate with the `...[truncated]` marker. `envFile`: the
 * event names a .env file, so every NAME=value line loses its value first. */
function capture(s: string, max: number, envFile = false): string {
  const window = s.slice(0, max + REDACT_MARGIN);
  return truncate(redactSecrets(envFile ? redactEnvLines(window) : window), max);
}

/** True when the tool input names a .env file: in a Bash command, or as the
 * file_path of a file tool. */
function inputNamesEnvFile(input: Record<string, unknown> | undefined): boolean {
  if (!input) return false;
  return [input.command, input.file_path, input.notebook_path].some((v) => typeof v === 'string' && namesEnvFile(v));
}

/** Every string leaf through redactEnvLines, the path that names the file kept. */
function envLinesDeep(value: unknown, key = ''): unknown {
  if (Array.isArray(value)) return value.map((v) => envLinesDeep(v));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, envLinesDeep(v, k)]));
  }
  return typeof value === 'string' && key !== 'file_path' ? redactEnvLines(value) : value;
}

/** JSON preview of a tool input: redact the structure, serialize, redact the
 * text again, then cut with the `...` marker. */
function previewJson(value: unknown, max: number, envFile = false): string {
  const raw = JSON.stringify(redactDeep(envFile ? envLinesDeep(value) : value)) ?? '';
  const clean = redactSecrets(raw.slice(0, max + REDACT_MARGIN));
  return clean.length > max ? clean.slice(0, max) + '...' : clean;
}

/** Append one line to a 0600 file. A file an older release left group or
 * world readable is tightened, with its rotated generations. */
function appendPrivate(filePath: string, line: string): void {
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const existed = existsSync(filePath);
  appendFileSync(filePath, line, { encoding: 'utf-8', mode: PRIVATE_MODE });
  if (!existed) return;
  try {
    if ((statSync(filePath).mode & 0o077) === 0) return;
    chmodSync(filePath, PRIVATE_MODE);
    for (let n = 1; n <= GENERATIONS; n++) {
      const gen = generationPath(filePath, n);
      if (existsSync(gen)) chmodSync(gen, PRIVATE_MODE);
    }
  } catch { /* the append already happened */ }
}

// ═════════════════════════════════════════════════════════════════════════
// 1 + 2. PostToolUse: ToolActivityTracker (always) + SkillExecutionLog (Skill)
// ═════════════════════════════════════════════════════════════════════════

interface ToolUseInput {
  session_id: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_response?: unknown;
}

const OBS_DIR = myosPath('MEMORY', 'OBSERVABILITY');

// MYOS_LOG_ROTATE_BYTES exists for tests; the real cap is 20 MB.
function rotateCap(): number {
  const n = Number(process.env.MYOS_LOG_ROTATE_BYTES);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_BYTES;
}
const ACTIVITY_FILE = join(OBS_DIR, 'tool-activity.jsonl');

const SKILLS_DIR = myosPath('MEMORY', 'SKILLS');
const EXECUTION_FILE = join(SKILLS_DIR, 'execution.jsonl');

// Tools that mutate filesystem state: capture extra ground truth.
const WRITE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);
const BASH_TOOLS = new Set(['Bash']);

function gitSnapshot(cwd: string): { head?: string; dirty?: boolean } | undefined {
  try {
    const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 500,
    }).trim();
    const status = execFileSync('git', ['status', '--porcelain'], {
      cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 500,
    });
    return { head, dirty: status.trim().length > 0 };
  } catch {
    return undefined;
  }
}

function captureGroundTruth(toolName: string, input: Record<string, unknown>, response: unknown, envFile: boolean) {
  const gt: Record<string, unknown> = {};

  if (WRITE_TOOLS.has(toolName) && typeof input.file_path === 'string') {
    gt.file_path = input.file_path;
    // Edit/MultiEdit carry the before/after diff in args; capture bounded.
    if (typeof input.old_string === 'string' && typeof input.new_string === 'string') {
      gt.diff = {
        removed: capture(input.old_string, 500, envFile),
        added: capture(input.new_string, 500, envFile),
      };
    }
    if (typeof input.content === 'string') {
      gt.content_preview = capture(input.content, 500, envFile);
      gt.content_bytes = input.content.length;
    }
    const gs = gitSnapshot(process.cwd());
    if (gs) gt.git = gs;
  }

  if (BASH_TOOLS.has(toolName) && typeof input.command === 'string') {
    gt.command = capture(input.command, 500, envFile);
    // Claude Code puts stdout/stderr/exit in tool_response: shape varies.
    if (response && typeof response === 'object') {
      const r = response as Record<string, unknown>;
      if ('stdout' in r && typeof r.stdout === 'string') {
        gt.stdout_preview = capture(r.stdout, 800, envFile);
        gt.stdout_bytes = r.stdout.length;
      }
      if ('stderr' in r && typeof r.stderr === 'string') {
        gt.stderr_preview = capture(r.stderr, 800, envFile);
      }
      if ('exit_code' in r || 'exitCode' in r) {
        gt.exit_code = r.exit_code ?? r.exitCode;
      }
    }
  }

  return Object.keys(gt).length > 0 ? gt : undefined;
}

function handlePostToolUse(raw: string): void {
  // ── ToolActivityTracker logic (ALWAYS) ────────────────────────────────
  let data: ToolUseInput;
  try {
    data = JSON.parse(raw) as ToolUseInput;
  } catch (e) {
    console.error('[ToolActivityTracker]', e instanceof Error ? e.message : String(e));
    return;
  }

  try {
    const toolName = data.tool_name || 'unknown';

    const envFile = inputNamesEnvFile(data.tool_input);
    const inputPreview = data.tool_input ? previewJson(data.tool_input, 300, envFile) : '';

    const groundTruth = data.tool_input
      ? captureGroundTruth(toolName, data.tool_input, data.tool_response, envFile)
      : undefined;

    const event = {
      timestamp: getISOTimestamp(),
      event: 'tool_use',
      source: 'tool-activity',
      type: 'tool_use',
      session_id: data.session_id,
      tool_name: toolName,
      tool_input_preview: inputPreview,
      ...(groundTruth ? { ground_truth: groundTruth } : {}),
    };

    rotateIfLarge(ACTIVITY_FILE, rotateCap());
    appendPrivate(ACTIVITY_FILE, JSON.stringify(event) + '\n');

    // Bump only if the tool touched a file path under MEMORY/WORK/<slug>/.
    // For all other tool calls (general bash, web fetch, unrelated reads), no
    // heartbeat fires. This is what makes the dashboard's "active" signal
    // match reality instead of every tool keeping any matching-UUID session alive.
    const toolFilePath = typeof data.tool_input?.file_path === 'string'
      ? data.tool_input.file_path
      : null;
    if (toolFilePath) bumpLastToolActivity(toolFilePath);
  } catch (e) {
    console.error('[ToolActivityTracker]', e instanceof Error ? e.message : String(e));
  }

  // ── SkillExecutionLog logic (ADDITIONAL, only when tool_name === "Skill") ──
  // Runs regardless of any failure above: the two writes are independent, and
  // downstream reads execution.jsonl separately from tool-activity.jsonl.
  if (data.tool_name === 'Skill') {
    try {
      const skill = extractSkillName(data.tool_input);
      if (skill) {
        const args = capture(extractSkillArgs(data.tool_input), 2000);
        const ts = isoZTimestamp(getISOTimestamp());
        appendPrivate(EXECUTION_FILE, JSON.stringify(buildExecutionLine(skill, args, ts)) + '\n');
      }
    } catch (error) {
      console.error('[SkillExecutionLog]', error instanceof Error ? error.message : String(error));
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════
// 3. PostToolUseFailure: ToolFailureTracker
// ═════════════════════════════════════════════════════════════════════════

interface ToolFailureInput {
  session_id: string;
  transcript_path: string;
  hook_event_name: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  error?: string;
}

interface ToolFailureEvent {
  timestamp: string;
  event: 'tool_failure';
  session_id: string;
  tool_name: string;
  error: string;
  tool_input_preview: string;
}

const FAILURES_FILE = join(OBS_DIR, 'tool-failures.jsonl');

function handlePostToolUseFailure(raw: string): void {
  try {
    const data: ToolFailureInput = JSON.parse(raw);
    const toolName = data.tool_name || 'unknown';
    const error = data.error || 'unknown error';

    const envFile = inputNamesEnvFile(data.tool_input);
    const inputPreview = data.tool_input ? previewJson(data.tool_input, 500, envFile) : '';
    const errorWindow = String(error).slice(0, 1000 + REDACT_MARGIN);
    const cleanError = redactSecrets(envFile ? redactEnvLines(errorWindow) : errorWindow).slice(0, 1000);

    const event: ToolFailureEvent = {
      timestamp: getISOTimestamp(),
      event: 'tool_failure',
      session_id: data.session_id,
      tool_name: toolName,
      error: cleanError,
      tool_input_preview: inputPreview,
    };

    rotateIfLarge(FAILURES_FILE, rotateCap());
    appendPrivate(FAILURES_FILE, JSON.stringify(event) + '\n');
    console.error(`[ToolFailureTracker] Logged failure: ${toolName}: ${cleanError.slice(0, 80)}`);
  } catch (err) {
    console.error(`[ToolFailureTracker] Error: ${err}`);
  }
}

// ═════════════════════════════════════════════════════════════════════════
// 4. StopFailure: StopFailureHandler (log-only)
// ═════════════════════════════════════════════════════════════════════════

interface StopFailureInput {
  session_id?: string;
  hook_event_name?: string;
  error?: string;
}

function handleStopFailure(raw: string): void {
  let input: StopFailureInput;
  try {
    input = JSON.parse(raw);
  } catch {
    return;
  }

  const timestamp = getISOTimestamp();
  const [year, month] = getYearMonth().split('-');
  const logDir = myosPath('MEMORY', 'SECURITY', year, month);

  const logEntry = {
    timestamp,
    session_id: input.session_id || 'unknown',
    event_type: 'stop_failure',
    hook_event: input.hook_event_name || 'StopFailure',
    error_details: typeof input.error === 'string' && input.error ? capture(input.error, 4000) : 'unknown API error',
  };

  try {
    appendPrivate(`${logDir}/stop-failures-${getLocalDate()}.jsonl`, JSON.stringify(logEntry) + '\n');
  } catch {
    // Silent: don't block on logging failure
  }

  // Log-only by design: the harness already prints the error on screen, so
  // there is nothing useful to surface beyond the JSONL record above.
}

// ═════════════════════════════════════════════════════════════════════════
// 5. ConfigChange: ConfigAudit
// ═════════════════════════════════════════════════════════════════════════

interface ConfigChangeInput {
  session_id: string;
  transcript_path: string;
  hook_event_name: string;
  config_path?: string;
  config_key?: string;
  old_value?: unknown;
  new_value?: unknown;
}

interface ConfigChangeEvent {
  timestamp: string;
  event: 'config_change';
  session_id: string;
  config_path: string;
  config_key: string;
  change_summary: string;
}

const AUDIT_FILE = join(OBS_DIR, 'config-changes.jsonl');
// IMPROVEMENT (2026-07-10): moved from volatile /tmp so the diff baseline
// survives reboots. STATE dir is created on demand before writing the snapshot.
const SNAPSHOT_PATH = myosPath('MEMORY', 'STATE', 'myos-settings-snapshot.json');

// Sensitive keys that warrant extra logging
const SENSITIVE_KEYS = new Set([
  'permissions', 'hooks', 'env', 'mcpServers',
  'permissions.allow', 'permissions.deny', 'permissions.ask',
]);

const HASHED = /^sha256:[0-9a-f]{12}$/;

function hashLeaf(value: string): string {
  return HASHED.test(value) ? value : 'sha256:' + createHash('sha256').update(value).digest('hex').slice(0, 12);
}

/**
 * The form a settings object takes in the snapshot and in every comparison:
 * each env value and each value under a credential named key is a short
 * hash, every other string is redacted by shape. A changed value still
 * changes the hash, so the diff keeps working. Idempotent, so an old raw
 * snapshot normalizes to the same thing and does not read as a change.
 */
function normalizeSettings(settings: Record<string, unknown>): Record<string, unknown> {
  const out = redactDeep(settings, hashLeaf) as Record<string, unknown>;
  const env = settings.env;
  if (env && typeof env === 'object' && !Array.isArray(env)) {
    const hashed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(env as Record<string, unknown>)) {
      hashed[k] = v === null || v === undefined ? v : hashLeaf(typeof v === 'string' ? v : JSON.stringify(v));
    }
    out.env = hashed;
  }
  return out;
}

/**
 * Diff current settings.json against cached snapshot.
 * Returns array of top-level keys that changed, plus a summary string.
 */
function diffSettings(): { changedKeys: string[]; summary: string } {
  const settingsPath = getSettingsPath();
  let current: Record<string, unknown> = {};
  let snapshot: Record<string, unknown> = {};

  try {
    current = normalizeSettings(JSON.parse(readFileSync(settingsPath, 'utf-8')));
  } catch {
    return { changedKeys: ['settings.json'], summary: 'could not read settings.json' };
  }

  try {
    if (existsSync(SNAPSHOT_PATH)) {
      snapshot = normalizeSettings(JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf-8')));
    }
  } catch {
    // No snapshot or corrupt: treat everything as new
  }

  // Save new snapshot for next comparison
  try {
    mkdirSync(dirname(SNAPSHOT_PATH), { recursive: true });
    writeFileSync(SNAPSHOT_PATH, JSON.stringify(current), { encoding: 'utf-8', mode: PRIVATE_MODE });
    chmodSync(SNAPSHOT_PATH, PRIVATE_MODE);
  } catch {
    // Non-fatal
  }

  // If no prior snapshot, we can't diff
  if (Object.keys(snapshot).length === 0) {
    return { changedKeys: ['initial'], summary: 'initial snapshot (no prior to diff)' };
  }

  // Compare top-level keys
  const allKeys = new Set([...Object.keys(current), ...Object.keys(snapshot)]);
  const changed: string[] = [];
  const summaryParts: string[] = [];

  for (const key of allKeys) {
    const curVal = JSON.stringify(current[key]);
    const snapVal = JSON.stringify(snapshot[key]);

    if (curVal !== snapVal) {
      changed.push(key);

      if (!(key in snapshot)) {
        summaryParts.push(`${key}: added`);
      } else if (!(key in current)) {
        summaryParts.push(`${key}: removed`);
      } else {
        // For arrays/objects, try to show what changed at second level
        if (typeof current[key] === 'object' && current[key] && typeof snapshot[key] === 'object' && snapshot[key]) {
          const curObj = current[key] as Record<string, unknown>;
          const snapObj = snapshot[key] as Record<string, unknown>;
          const subKeys = new Set([...Object.keys(curObj), ...Object.keys(snapObj)]);
          const subChanged: string[] = [];
          for (const sk of subKeys) {
            if (JSON.stringify(curObj[sk]) !== JSON.stringify(snapObj[sk])) {
              subChanged.push(sk);
            }
          }
          if (subChanged.length <= 3) {
            summaryParts.push(`${key}.{${subChanged.join(',')}}: modified`);
          } else {
            summaryParts.push(`${key}: ${subChanged.length} sub-keys modified`);
          }
        } else {
          const newStr = redactSecrets(JSON.stringify(current[key]) ?? '').slice(0, 80);
          summaryParts.push(`${key}: → ${newStr}`);
        }
      }
    }
  }

  if (changed.length === 0) {
    return { changedKeys: ['unchanged'], summary: 'no diff detected (possible race)' };
  }

  return { changedKeys: changed, summary: summaryParts.join('; ') };
}

function handleConfigChange(raw: string): void {
  try {
    const data: ConfigChangeInput = JSON.parse(raw);

    // Use file-diff to determine what actually changed
    const { changedKeys, summary } = diffSettings();
    const configKey = changedKeys.join(',');
    const isSensitive = changedKeys.some(k => SENSITIVE_KEYS.has(k));

    const event: ConfigChangeEvent = {
      timestamp: getISOTimestamp(),
      event: 'config_change',
      session_id: data.session_id,
      config_path: data.config_path || 'settings.json',
      config_key: configKey,
      change_summary: summary,
    };

    appendPrivate(AUDIT_FILE, JSON.stringify(event) + '\n');

    const sensitivity = isSensitive ? ' [SENSITIVE]' : '';
    console.error(`[ConfigAudit] Logged: ${configKey}${sensitivity}: ${summary}`);
  } catch (err) {
    console.error(`[ConfigAudit] Error: ${err}`);
  }
}

// ═════════════════════════════════════════════════════════════════════════
// Dispatcher
// ═════════════════════════════════════════════════════════════════════════

/**
 * An event over the stdin cap cannot be parsed. Its head still names the
 * event, the tool and the session (the harness writes those before the tool
 * input), so the audit keeps one row saying the call happened.
 */
function handleOversize(head: string): void {
  try {
    const field = (name: string) => new RegExp(`"${name}"\\s*:\\s*"([^"\\\\]{1,200})"`).exec(head.slice(0, 8192))?.[1];
    const eventName = field('hook_event_name');
    if (eventName !== 'PostToolUse' && eventName !== 'PostToolUseFailure') return;
    const row = {
      timestamp: getISOTimestamp(),
      event: eventName === 'PostToolUse' ? 'tool_use' : 'tool_failure',
      session_id: field('session_id') ?? 'unknown',
      tool_name: field('tool_name') ?? 'unknown',
      oversize: true,
      stdin_cap: stdinCap(),
    };
    const file = eventName === 'PostToolUse' ? ACTIVITY_FILE : FAILURES_FILE;
    rotateIfLarge(file, rotateCap());
    appendPrivate(file, JSON.stringify(row) + '\n');
  } catch (e) {
    console.error('[EventLogger]', e instanceof Error ? e.message : String(e));
  }
}

async function main(): Promise<void> {
  try {
    const { raw, over } = await readStdin();
    if (!raw.trim()) { process.exit(0); }
    if (over) { handleOversize(raw); process.exit(0); }

    // Parse just enough to route. A malformed payload for a PostToolUse still
    // gets handed to the PostToolUse handler (which re-parses and logs its own
    // error) to preserve the pre-merge fail-open behavior.
    let eventName = '';
    try {
      eventName = (JSON.parse(raw) as { hook_event_name?: string }).hook_event_name || '';
    } catch {
      // hook_event_name unreadable: fall through; nothing to dispatch safely.
    }

    switch (eventName) {
      case 'PostToolUse':
        handlePostToolUse(raw);
        break;
      case 'PostToolUseFailure':
        handlePostToolUseFailure(raw);
        break;
      case 'StopFailure':
        handleStopFailure(raw);
        break;
      case 'ConfigChange':
        handleConfigChange(raw);
        break;
      default:
        // Unknown / missing event name: no-op, fail open.
        break;
    }
  } catch (e) {
    console.error('[EventLogger]', e instanceof Error ? e.message : String(e));
  }
  process.exit(0);
}

main();
