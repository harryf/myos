#!/usr/bin/env bun
/**
 * ============================================================================
 * INFERENCE - Unified inference tool with four run levels
 * ============================================================================
 *
 * PURPOSE:
 * Single inference tool with configurable speed/capability trade-offs. The
 * four levels mirror the system-wide effort abstraction in models.ts
 * (EFFORT_MODEL): consumers state INTENT; the mapping resolves the model:
 * - low:    quick tasks, simple generation, basic classification
 * - medium: balanced reasoning, typical analysis
 * - high:   deep reasoning, strategic decisions, complex analysis
 * - max:    keystone decisions: Algorithm E4/E5 dispatch (max=Fable, 2026-07-01; the TheRouter classifier moved to 'high' the same day)
 *
 * USAGE:
 *   bun Inference.ts --level low <system_prompt> <user_prompt>
 *   bun Inference.ts --level medium <system_prompt> <user_prompt>
 *   bun Inference.ts --level high <system_prompt> <user_prompt>
 *   bun Inference.ts --level max <system_prompt> <user_prompt>
 *   bun Inference.ts --json --level low <system_prompt> <user_prompt>
 *   bun Inference.ts --image shot.png [--image more.jpg] <system_prompt> <user_prompt>
 *   bun Inference.ts --mode advisor [--level high] [--timeout ms] <task> <state> <question>
 *
 * OPTIONS:
 *   --level <low|medium|high|max>  Run level (default: medium)
 *                                  These four are the ONLY accepted names.
 *                                  Legacy fast/standard/smart were removed
 *                                  2026-06-10: unknown names hard-error.
 *   --json                         Expect and parse JSON response
 *   --timeout <ms>                 Custom timeout (default varies by level)
 *   --image <path>                 Attach an image (PNG, JPEG, GIF, WebP); repeatable
 *   --mode <inference|advisor>     advisor = a second look at a commitment boundary:
 *                                  three positional args (task, state, question),
 *                                  level high unless --level says otherwise,
 *                                  timeout 420s by default
 *
 * DEFAULTS BY LEVEL (models resolve via models.ts EFFORT_MODEL: edit the
 * mapping there on a lineup change; never hardcode model names here):
 *   low:      haiku-tier,  timeout=15s,  effort=high   (effort uniformly high 2026-07-06)
 *   medium:   sonnet-tier, timeout=30s,  effort=high
 *   high:     opus-tier,   timeout=90s,  effort=high
 *   max:      fable-tier,  timeout=120s, effort=high   (ceiling: was xhigh, flattened 2026-07-06)
 *
 * BILLING: Uses Claude CLI with subscription (not API key)
 * CACHE: Uses --exclude-dynamic-system-prompt-sections for cross-invocation prompt cache hits
 * CHILD: no tools (`--tools ""`), no user MCP servers (`--strict-mcp-config`), no settings,
 *        and `@path` file mentions switched off: the prompt often carries text myos did not write.
 *
 */

import { spawn, spawnSync } from "child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "fs";
import { join, resolve } from "path";
import { homedir } from "os";

/**
 * Resolve the claude binary explicitly. launchd jobs run with a minimal PATH
 * that lacks ~/.local/bin, which made every scheduled caller (amber route,
 * conduit insight) fail silently with ENOENT: 2026-07-10.
 */
export function resolveClaudeBin(): string {  // exported for algorithm.ts (PR #1460, author asdf8675309)
  const fromPath = typeof Bun !== "undefined" ? Bun.which("claude") : null;
  if (fromPath) return fromPath;
  const fallback = join(homedir(), ".local", "bin", "claude");
  return existsSync(fallback) ? fallback : "claude";
}

/** The four run levels: mirrors models.ts EffortLevel. */
export type InferenceLevel = 'low' | 'medium' | 'high' | 'max';

const VALID_LEVELS: readonly InferenceLevel[] = ['low', 'medium', 'high', 'max'] as const;

/** Validate a level name. Throws on anything outside the four canonical
 * names: including the pre-2026-06-10 legacy names (fast/standard/smart),
 * which were removed the same day they were aliased, per principal directive.
 * Fail-loud beats a silent wrong-model default. */
export function normalizeLevel(level: string | undefined): InferenceLevel {
  if (!level) return 'medium';
  if ((VALID_LEVELS as readonly string[]).includes(level)) return level as InferenceLevel;
  throw new Error(`[Inference] unknown level '${level}': use low | medium | high | max (legacy fast/standard/smart names were removed 2026-06-10)`);
}

export interface InferenceOptions {
  systemPrompt: string;
  userPrompt: string;
  level?: InferenceLevel;
  expectJson?: boolean;
  timeout?: number;
  /** Optional image file paths (PNG, JPEG, GIF or WebP). Each goes to the model
   * inline, as a base64 image block on stdin; the child never gets a tool, so
   * no path is ever handed to it to read. Anything else is refused. */
  imagePaths?: string[];
  /** Optional cap (ms) for the max→high fallback attempt. Bounds the fallback
   * for a max-level caller under a hook ceiling (the fable attempt + opus
   * fallback must fit inside it). The TheRouter classifier FORMERLY set this;
   * it now runs at `high` directly (2026-07-01), so no caller sets it today , 
   * retained for any future hook-bound max caller. Callers WITHOUT a hook
   * ceiling (e.g. a fixed-timeout max caller) omit it, so the fallback inherits
   * the full `timeout` and degrades gracefully instead of a too-tight retry. */
  fallbackTimeoutMs?: number;
}

export interface InferenceResult {
  success: boolean;
  output: string;
  parsed?: unknown;
  error?: string;
  latencyMs: number;
  level: InferenceLevel;
  /** The model that ACTUALLY generated the answer, read back from the claude
   * JSON envelope's `modelUsage` map (the key with the most output tokens).
   * undefined when modelUsage is absent (older CLI / error envelopes). This is
   * PROOF of what ran: the requested model is never trusted as the executed one.
   * A `max` call that silently ran Opus instead of Fable is visible here. */
  executedModel?: string;
  /** True when `executedModel`'s family does not match the requested tier
   * (`EFFORT_MODEL[level]`): a silent downgrade (e.g. max asked Fable, ran
   * Opus). undefined when executedModel is unknown. Logged to
   * MEMORY/OBSERVABILITY/model-verification.jsonl. */
  modelDowngraded?: boolean;
}

import { modelForEffort, pinnedModelForEffort, EFFORT_MODEL, LEVEL_TO_HARNESS_EFFORT, type EffortLevel, type HarnessEffort } from './models';

// Level configurations: models resolve via models.ts EFFORT_MODEL (the single
// edit point on a lineup change). No model names appear here. `effort` is the
// REASONING-EFFORT axis (the CLI `--effort` flag), resolved through
// models.ts LEVEL_TO_HARNESS_EFFORT: the one source of truth for the model-rung
// → reasoning-effort mapping. Reasoning ceiling is `high` (max also resolves to
// high, 2026-07-06). These are two distinct axes; see THREE LEVEL AXES in models.ts.
const LEVEL_CONFIG: Record<InferenceLevel, { model: string; defaultTimeout: number; effort: HarnessEffort }> = {
  low: { model: modelForEffort('low'), defaultTimeout: 15000, effort: LEVEL_TO_HARNESS_EFFORT.low },
  medium: { model: modelForEffort('medium'), defaultTimeout: 30000, effort: LEVEL_TO_HARNESS_EFFORT.medium },
  high: { model: modelForEffort('high'), defaultTimeout: 90000, effort: LEVEL_TO_HARNESS_EFFORT.high },
  // max powers Algorithm E4/E5 +
  // Core-System dispatch. max is Fable (2026-07-01). The TheRouter classifier
  // moved OFF max to 'high' the same day: it fires on every prompt, so the
  // per-prompt keystone stays on cheap/fast Opus. Pinned ID (not alias): the
  // top-rung CLI alias is unverified from a nested-session-blocked context.
  // inference() adds a max→high fallback below (now fable→opus, a real degrade).
  // Reasoning effort caps at `high` (LEVEL_TO_HARNESS_EFFORT.max resolves to high,
  // 2026-07-06): myos never emits xhigh/max.
  max: { model: pinnedModelForEffort('max'), defaultTimeout: 120000, effort: LEVEL_TO_HARNESS_EFFORT.max },
};

/** Determine which model actually produced the answer, and whether the requested
 * tier was silently downgraded, from a claude JSON envelope's `modelUsage` map
 * (keyed by executed model id). The integrity primitive behind executed-model
 * verification: the system reports what RAN, not what it requested.
 *
 * How the answer model is identified: Claude Code fires a background haiku pass
 * (conversation title / summary) on every turn that SHARES this envelope and can
 * carry MORE input AND output tokens than a short answer (observed: haiku 528 in
 * / 11 out vs the fable answer 179 in / 13 out). So we FILTER haiku first (unless
 * haiku was requested), then take the highest-OUTPUT model among the rest as the
 * author. Presence alone is not enough: a mid-run fallback (a small fable
 * pass first, then opus authoring the answer) leaves BOTH in the
 * envelope, and family-presence would call that "fable ran"; output picks the
 * real author. Returns {} when modelUsage is absent (older CLI / error
 * envelopes): never guesses. */
/** Pull the JSON result envelope out of `claude --output-format json` stdout.
 * The envelope is not always alone on the stream: CLI builds since ~Aug 2026
 * append diagnostic lines after it (observed: "Client.listTools() called but
 * server does not advertise tools capability"), and a bare JSON.parse of the
 * whole stream then fails even though the call succeeded and was billed. Try
 * the whole trimmed stream first (the common case), then each line that looks
 * like a JSON object (last one wins: the result envelope is emitted at the
 * end), then the outermost brace span as a last resort. Returns undefined only
 * when no candidate parses. */
function isResultEvent(value: unknown): boolean {
  return typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'result';
}

/** A CLI with verbose on prints one JSON array of events: its result element is the envelope. */
function resultOf(parsed: unknown): unknown {
  if (!Array.isArray(parsed)) return parsed;
  return parsed.findLast(isResultEvent) ?? parsed.findLast((e) => typeof e === 'object' && e !== null) ?? parsed;
}

export function extractEnvelope(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try { return resultOf(JSON.parse(trimmed)); } catch { /* fall through */ }
  // stream-json output (image calls) is one event per line; the envelope is the
  // `type:"result"` event. Without one, the last line that parses stands in.
  const lines = trimmed.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('{') || l.startsWith('['));
  let fallback: unknown;
  for (const line of lines.reverse()) {
    let parsed: unknown;
    try { parsed = resultOf(JSON.parse(line)); } catch { continue; }
    if (isResultEvent(parsed)) return parsed;
    if (fallback === undefined) fallback = parsed;
  }
  if (fallback !== undefined) return fallback;
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first !== -1 && last > first) {
    try { return JSON.parse(trimmed.slice(first, last + 1)); } catch { /* give up */ }
  }
  return undefined;
}

export function verifyExecutedModel(modelUsage: unknown, expectedTier: string): { executed?: string; downgraded?: boolean } {
  if (!modelUsage || typeof modelUsage !== 'object') return {};
  const keys = Object.keys(modelUsage as Record<string, unknown>);
  if (keys.length === 0) return {};
  // Background utility model in Claude Code is haiku (title/summary). Filter it so
  // it can't be mistaken for the answer: UNLESS haiku was the requested tier.
  const answerKeys = expectedTier === 'haiku' ? keys : keys.filter((k) => !k.includes('haiku'));
  const pool = answerKeys.length > 0 ? answerKeys : keys; // only-haiku (downgrade-to-haiku) edge
  // The ANSWER model is the highest-OUTPUT model in the pool. A mid-run fallback
  // (small fable classifier pass + opus answer) leaves both, so presence alone
  // would misreport authorship; output identifies who actually answered.
  let executed = pool[0];
  let bestOut = -1;
  for (const k of pool) {
    const u = (modelUsage as Record<string, { outputTokens?: unknown }>)[k];
    const out = u && typeof u.outputTokens === 'number' ? u.outputTokens : 0;
    if (out > bestOut) { bestOut = out; executed = k; }
  }
  const downgraded = executed ? !executed.includes(expectedTier) : undefined;
  return { executed, downgraded };
}

/** Append a model-verification record. The system NEVER claims a model ran
 * without this proof: a `max` (Fable) call that silently executes Opus is the
 * exact drift this catches and makes auditable. Logging must never break inference. */
function logModelVerification(entry: Record<string, unknown>): void {
  try {
    const myosDir = process.env.MYOS_DIR || join(process.env.CLAUDE_CONFIG_DIR || join(process.env.HOME || '', '.myos'), 'MYOS');
    const dir = join(myosDir, 'MEMORY', 'OBSERVABILITY');
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, 'model-verification.jsonl'), JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n');
  } catch { /* observability must never break inference */ }
}

/** The config dir a spawned `claude` should log in from: the caller's when it names one, else the install
 * this file sits in (<root>/MYOS/TOOLS/Inference.ts) when that root is a Claude Code config dir (.claude.json
 * is its login record). A myos session sets CLAUDE_CONFIG_DIR; a plain Terminal or cron does not, and the child
 * then fell back to the default ~/.claude login, which had expired (HarryTube from Terminal, 2026-12-21).
 * Undefined means leave the env alone: a copy run from the repo payload has no login of its own. */
export function configDirFor(env: Record<string, string | undefined>, here: string = import.meta.dir): string | undefined {
  if (env.CLAUDE_CONFIG_DIR) return env.CLAUDE_CONFIG_DIR;
  const root = resolve(here, "..", "..");
  return existsSync(join(root, ".claude.json")) ? root : undefined;
}

/**
 * The environment of the headless `claude` child. One rule for every spawn; returns a copy.
 * The file mention switch and the USER fill follow LifeOS 10 LIFEOS/TOOLS/lib/ClaudeChildEnv.ts (MIT).
 */
export function claudeChildEnv(base: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  // Unset CLAUDECODE so nested `claude` invocations don't trigger the
  // nested-session guard (hooks run inside Claude Code's environment).
  const env = { ...base };
  delete env.CLAUDECODE;

  // BILLING: Always use subscription. Anthropic's credential precedence chain
  // (https://code.claude.com/docs/en/authentication#authentication-precedence)
  // puts BOTH ANTHROPIC_API_KEY and ANTHROPIC_AUTH_TOKEN above CLAUDE_CODE_OAUTH_TOKEN,
  // so either one in env will silently override OAuth. Bun auto-loads a .env from the working dir
  // into child processes, and some MCP/plugin setups export ANTHROPIC_AUTH_TOKEN , 
  // either path leaks subscription work onto API-key billing. Scrub both.
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  // Also scrub ANTHROPIC_BASE_URL: a local proxy (e.g. a LiteLLM gateway) would
  // still be targeted after the child loses its credentials above, so every
  // nested call fails auth (401) and retries until timeout. Force real Anthropic API.
  delete env.ANTHROPIC_BASE_URL;
  // Outside a myos session nothing names the config dir: use this install's own login.
  const configDir = configDirFor(env);
  if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
  // The prompt carries text myos did not write (transcripts, pages, feeds), and the CLI
  // expands an `@path` in it into that file's contents. Off for every child, no opt out.
  env.CLAUDE_CODE_DISABLE_FILE_MENTIONS = "1";
  // The CLI finds the subscription login in the Keychain by USER; a launchd job may get
  // only PATH and HOME. os.userInfo() says "unknown" under bun, so ask `id -un`.
  if (!env.USER) {
    const name = spawnSync("id", ["-un"], { encoding: "utf8" }).stdout?.trim();
    if (name) env.USER = name;
  }
  return env;
}

/** Image formats the Messages API takes inline. */
export type InlineImageMediaType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
export interface InlineImage { media_type: InlineImageMediaType; data: string }
/** Raw byte cap for one inline image: its base64 form must stay under the API's 5 MB limit. */
export const INLINE_IMAGE_MAX_BYTES = 3_750_000;

/** The image format from its magic bytes, or null. From LifeOS 10 LIFEOS/TOOLS/Inference.ts (MIT). */
export function sniffImageMediaType(bytes: Uint8Array): InlineImageMediaType | null {
  const at = (i: number, ...sig: number[]) => sig.every((b, k) => bytes[i + k] === b);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/** Read one image for inline use. Throws, naming the file, when the API would not take it as it is:
 * the format is judged by content, so a text file renamed .png is refused too. No conversion is tried. */
export function inlineImage(path: string): InlineImage {
  const bytes = readFileSync(path);
  const media_type = sniffImageMediaType(bytes);
  if (!media_type) throw new Error(`[Inference] ${path} is not a PNG, JPEG, GIF or WebP image`);
  if (bytes.length > INLINE_IMAGE_MAX_BYTES) throw new Error(`[Inference] ${path} is ${bytes.length} bytes, over the ${INLINE_IMAGE_MAX_BYTES} byte cap for an inline image`);
  return { media_type, data: bytes.toString('base64') };
}

/**
 * The prompt half of one claude spawn: CLI arguments and the stdin payload. Pure. The child never has
 * a tool. Images ride inline through stream-json input, which needs stream-json output, which in print
 * mode needs --verbose; extractEnvelope then takes the `type:"result"` line.
 * After LifeOS 10 LIFEOS/TOOLS/Inference.ts claudePromptInput (MIT).
 */
export function claudePromptInput(userPrompt: string, images: InlineImage[]): { args: string[]; stdin: string } {
  // #1158: `claude --print` parses a leading-slash prompt ("/interview") as a
  // CLI slash command → "Unknown command: /X" → downstream JSON-parse failure.
  // Prefix such prompts so they always reach the model as plain text. Guards
  // every caller (router classifier included), not just one call site.
  const text = /^\s*\//.test(userPrompt) ? `User message: ${userPrompt}` : userPrompt;
  if (images.length === 0) return { args: ['--tools', '', '--output-format', 'json'], stdin: text };
  const content = [
    ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.media_type, data: img.data } })),
    { type: 'text', text },
  ];
  return {
    args: ['--tools', '', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'],
    stdin: JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n',
  };
}

/**
 * Run inference with configurable level
 */
async function inferenceAttempt(options: InferenceOptions, modelOverride?: string): Promise<InferenceResult> {
  const level = normalizeLevel(options.level);
  const config = LEVEL_CONFIG[level];
  const startTime = Date.now();
  const timeout = options.timeout || config.defaultTimeout;
  const model = modelOverride ?? config.model;

  let promptInput: { args: string[]; stdin: string };
  try {
    promptInput = claudePromptInput(options.userPrompt, (options.imagePaths ?? []).map(inlineImage));
  } catch (err) {
    // Refused before any child starts: an unreadable or unsupported image is the caller's to fix.
    return { success: false, output: '', error: err instanceof Error ? err.message : String(err), latencyMs: Date.now() - startTime, level };
  }

  return new Promise((resolve) => {
    const env = claudeChildEnv();

    const args = [
      '--print',
      '--model', model,
      '--effort', config.effort,  // Opus 4.8 respects effort strictly; tune intelligence vs. token spend per level
      ...promptInput.args,
      '--exclude-dynamic-system-prompt-sections',  // v3.23 C2: cache-friendly prompt prefix (claude-code v2.1.98+)
      '--setting-sources', '',
      // No --mcp-config is passed, so strict mode starts no MCP server at all: the user's servers
      // were starting inside every child and logging to stdout ahead of the envelope.
      '--strict-mcp-config',
      '--system-prompt', options.systemPrompt,
    ];

    let stdout = '';
    let stderr = '';

    const proc = spawn(resolveClaudeBin(), args, {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    // A child that dies before reading its prompt (bad flag, auth refusal) closes the pipe, and an
    // unhandled EPIPE on this stream would crash the caller. The 'close' handler reports the call.
    proc.stdin.on('error', (e: NodeJS.ErrnoException) => { if (e.code !== 'EPIPE') stderr += `stdin: ${e.message}\n`; });
    // Write prompt via stdin to avoid ARG_MAX limits on large inputs
    proc.stdin.write(promptInput.stdin);
    proc.stdin.end();

    proc.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    // Handle timeout
    const timeoutId = setTimeout(() => {
      proc.kill('SIGTERM');
      resolve({
        success: false,
        output: '',
        error: `Timeout after ${timeout}ms`,
        latencyMs: Date.now() - startTime,
        level,
      });
    }, timeout);

    proc.on('close', (code) => {
      clearTimeout(timeoutId);
      const latencyMs = Date.now() - startTime;

      const rawEnvelope = stdout.trim();

      if (code !== 0 && !rawEnvelope) {
        resolve({
          success: false,
          output: stdout,
          error: stderr || `Process exited with code ${code}`,
          latencyMs,
          level,
        });
        return;
      }

      const parsedEnvelope: unknown = extractEnvelope(rawEnvelope);
      if (parsedEnvelope === undefined) {
        resolve({
          success: false,
          output: stdout,
          error: "Failed to parse claude JSON envelope",
          latencyMs,
          level,
        });
        return;
      }

      if (typeof parsedEnvelope !== 'object' || parsedEnvelope === null) {
        resolve({
          success: false,
          output: stdout,
          error: 'Failed to parse claude --output-format json envelope (parsed envelope was not an object)',
          latencyMs,
          level,
        });
        return;
      }

      const envelope = parsedEnvelope as Record<string, unknown>;
      const stopReason = envelope.stop_reason;
      const resultText = typeof envelope.result === 'string' ? envelope.result : undefined;

      // EXECUTED-MODEL VERIFICATION (integrity linchpin). Read back which model
      // actually ran from `modelUsage`, compare it to the requested tier, and log
      // any silent downgrade. A `max` call that runs Opus instead of Fable is
      // caught HERE instead of being reported as Fable. Logged for max (Fable
      // audit trail) and for any downgrade at any level.
      const expectedTier = EFFORT_MODEL[level];
      const { executed: executedModel, downgraded: modelDowngraded } = verifyExecutedModel(envelope.modelUsage, expectedTier);
      if (executedModel && (modelDowngraded || level === 'max')) {
        logModelVerification({ level, requested: model, expected_tier: expectedTier, executed: executedModel, downgraded: !!modelDowngraded, latency_ms: latencyMs });
      }

      // 2026-06 Fable contract: refusals arrive as HTTP-200 JSON with stop_reason:"refusal".
      if (stopReason === 'refusal') {
        resolve({
          success: false,
          output: resultText ?? '',
          error: `refusal: claude JSON envelope stop_reason=${String(stopReason)}`,
          latencyMs,
          level,
        });
        return;
      }

      if (envelope.is_error === true) {
        resolve({
          success: false,
          output: resultText ?? '',
          // The CLI says why in `result` ("Failed to authenticate: ..."): carry it, or the caller sees only a status of null.
          error: `api error: claude JSON envelope is_error=true api_error_status=${String(envelope.api_error_status)}${resultText ? ": " + resultText.trim().slice(0, 300) : ""}`,
          latencyMs,
          level,
        });
        return;
      }

      if (resultText === undefined) {
        resolve({
          success: false,
          output: stdout,
          error: 'Claude JSON envelope missing result field',
          latencyMs,
          level,
        });
        return;
      }

      if (code !== 0) {
        resolve({
          success: false,
          output: resultText,
          error: stderr || `Process exited with code ${code}`,
          latencyMs,
          level,
        });
        return;
      }

      const output = resultText.trim();

      // Parse JSON if requested
      if (options.expectJson) {
        // Try both object and array matches: use whichever parses successfully.
        // The greedy object regex /\{[\s\S]*\}/ can capture invalid substrings
        // when the LLM wraps a JSON array inside markdown or explanatory text
        // that happens to contain braces. By trying both candidates and
        // validating with JSON.parse, we handle arrays and objects reliably.
        const objectMatch = output.match(/\{[\s\S]*\}/);
        const arrayMatch = output.match(/\[[\s\S]*\]/);

        for (const candidate of [objectMatch?.[0], arrayMatch?.[0]]) {
          if (!candidate) continue;
          try {
            const parsed = JSON.parse(candidate);
            resolve({
              success: true,
              output,
              parsed,
              executedModel,
              modelDowngraded,
              latencyMs,
              level,
            });
            return;
          } catch { /* try next candidate */ }
        }
        resolve({
          success: false,
          output,
          error: 'Failed to parse JSON response',
          latencyMs,
          level,
        });
        return;
      }

      resolve({
        success: true,
        output,
        executedModel,
        modelDowngraded,
        latencyMs,
        level,
      });
    });

    proc.on('error', (err) => {
      clearTimeout(timeoutId);
      resolve({
        success: false,
        output: '',
        error: err.message,
        latencyMs: Date.now() - startTime,
        level,
      });
    });
  });
}

/**
 * Run inference with configurable level.
 *
 * max → top-rung model (classifier + deep skills). Because the
 * classifier is the highest-leverage decision in myos, a max-model failure must
 * NOT hard-break it: this wrapper retries once on the `high` model when the
 * max attempt fails, so a top-rung outage degrades one rung rather than to a
 * fail-safe-E3-on-everything state. The retry only fires for level max; all
 * other levels are a single attempt (unchanged behavior). A fired fallback
 * logs to stderr so a silent "always falling back" state is visible in
 * observability.
 */
export async function inference(options: InferenceOptions): Promise<InferenceResult> {
  const level = normalizeLevel(options.level);
  const config = LEVEL_CONFIG[level];
  // Validate once here; inferenceAttempt re-validation is then a no-op.
  const normalized: InferenceOptions = { ...options, level };
  const first = await inferenceAttempt(normalized);
  if (first.success || level !== 'max') return first;
  // The fallback only buys resilience if it resolves to a DIFFERENT model than
  // the one that just failed. Compare at the TIER level (EFFORT_MODEL), not the
  // model string: `config.model` is a pinned ID ("claude-opus-4-8") while
  // modelForEffort returns an alias ("opus"), so a string compare would miss the
  // collision. Under a lineup where max and high share a tier (today both →
  // opus), retrying 'high' would hit the same failing model: a no-op fallback
  // that re-times-out (the bug the task-intelligence review found: the max-level
  // callers and classifier had no real degraded path). Pick the first distinct lower
  // rung so a top-rung outage degrades to a model that can actually answer.
  const fallbackLevel: EffortLevel =
    EFFORT_MODEL.high !== EFFORT_MODEL.max ? 'high'
    : EFFORT_MODEL.medium !== EFFORT_MODEL.max ? 'medium'
    : 'low';
  console.error(`[Inference] max-level model failed (${first.error}); falling back to ${modelForEffort(fallbackLevel)} (level=${fallbackLevel}, distinct from max)`);
  // The retry uses `fallbackTimeoutMs` when the caller set one: only the
  // TheRouter classifier does, because its hook has a hard ceiling and the max
  // attempt + fallback must fit inside it. Callers without a ceiling omit
  // it, so the fallback inherits the full `timeout` and degrades gracefully.
  const fallbackTimeout = options.fallbackTimeoutMs ?? options.timeout ?? config.defaultTimeout;
  return inferenceAttempt({ ...normalized, timeout: fallbackTimeout }, modelForEffort(fallbackLevel));
}


/** The advisor gets a long leash: a real second look at a plan reads a lot of
 * state, and 120s timed out in practice (seen 2026-09). */
export const ADVISOR_TIMEOUT_MS = 420000;

export const ADVISOR_SYSTEM_PROMPT = [
  "You are an advisor model invoked at a commitment boundary by an executor model.",
  "Review the executor's task, state, and specific question.",
  "Be direct. Flag risks the executor may have missed.",
  "If you see a fatal flaw, say so. If the approach is sound, confirm and say why.",
  "Your output will be weighed against empirical test results; a passing test does not invalidate your review.",
].join(" ");

export interface AdvisorOptions {
  task: string;
  state: string;
  question: string;
  level?: InferenceLevel;
  timeout?: number;
}

/** Build the advisor user prompt. Pure, exported for tests. */
export function advisorPrompt(options: Pick<AdvisorOptions, "task" | "state" | "question">): string {
  return [
    `TASK: ${options.task}`,
    "",
    "STATE:",
    options.state,
    "",
    `QUESTION: ${options.question}`,
    "",
    "Advisory response:",
  ].join("\n");
}

/** A second look before committing: before an approach, when stuck, and once
 * before declaring a durable deliverable done. The caller supplies the state
 * explicitly; there is no auto-synthesis. */
export async function advisor(options: AdvisorOptions): Promise<InferenceResult> {
  return inference({
    systemPrompt: ADVISOR_SYSTEM_PROMPT,
    userPrompt: advisorPrompt(options),
    level: options.level ?? "high",
    timeout: options.timeout ?? ADVISOR_TIMEOUT_MS,
  });
}

/**
 * CLI entry point
 */
async function main() {
  const args = process.argv.slice(2);

  // Parse flags
  let expectJson = false;
  let timeout: number | undefined;
  let level: InferenceLevel | undefined;
  let mode: 'inference' | 'advisor' = 'inference';
  const imagePaths: string[] = [];
  const positionalArgs: string[] = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') {
      expectJson = true;
    } else if (args[i] === '--level' && args[i + 1]) {
      const requestedLevel = args[i + 1].toLowerCase();
      if (['low', 'medium', 'high', 'max'].includes(requestedLevel)) {
        level = requestedLevel as InferenceLevel;
      } else {
        console.error(`Invalid level: ${args[i + 1]}. Use low, medium, high, or max. (Legacy fast/standard/smart were removed 2026-06-10.)`);
        process.exit(1);
      }
      i++;
    } else if (args[i] === '--mode' && args[i + 1]) {
      const requested = args[i + 1].toLowerCase();
      if (requested !== 'inference' && requested !== 'advisor') {
        console.error(`Invalid mode: ${args[i + 1]}. Use inference or advisor.`);
        process.exit(1);
      }
      mode = requested;
      i++;
    } else if (args[i] === '--image' && args[i + 1]) {
      imagePaths.push(args[i + 1]);
      i++;
    } else if (args[i] === '--timeout' && args[i + 1]) {
      timeout = parseInt(args[i + 1], 10);
      i++;
    } else {
      positionalArgs.push(args[i]);
    }
  }


  if (mode === 'advisor') {
    if (positionalArgs.length < 3) {
      console.error('Usage: bun Inference.ts --mode advisor [--level low|medium|high|max] [--timeout <ms>] <task> <state> <question>');
      process.exit(1);
    }
    const [task, state, question] = positionalArgs;
    const review = await advisor({ task, state, question, level: level ?? 'high', timeout });
    if (review.executedModel) {
      console.error(`[model] advisor executed=${review.executedModel}${review.modelDowngraded ? '  DOWNGRADED from requested tier' : ''}`);
    }
    if (!review.success) {
      if (review.output) console.log(review.output);
      console.error(`Advisor error: ${review.error}`);
      process.exit(1);
    }
    console.log(review.output);
    return;
  }

  if (positionalArgs.length < 2) {
    console.error('Usage: bun Inference.ts [--level low|medium|high|max] [--json] [--timeout <ms>] [--image <path>]... <system_prompt> <user_prompt>');
    console.error('       bun Inference.ts --mode advisor [--level ...] [--timeout <ms>] <task> <state> <question>');
    process.exit(1);
  }

  const [systemPrompt, userPrompt] = positionalArgs;

  const result = await inference({
    systemPrompt,
    userPrompt,
    level: level ?? 'medium',
    expectJson,
    timeout,
    imagePaths,
  });

  // Executed-model verification surfaced to the caller (stderr only: stdout stays
  // the clean answer). Proof of what RAN, so a Fable request that degraded to Opus
  // is never silently reported as Fable.
  if (result.executedModel) {
    console.error(`[model] requested=${level ?? 'medium'} → executed=${result.executedModel}${result.modelDowngraded ? '  ⚠️ DOWNGRADED from requested tier' : ''}`);
  }

  if (result.success) {
    if (expectJson && result.parsed) {
      console.log(JSON.stringify(result.parsed));
    } else {
      console.log(result.output);
    }
  } else {
    // #1323: on failure (e.g. --json parse miss) the raw model output was
    // silently dropped. Preserve it on stdout so callers can recover it;
    // exit code + stderr still signal the failure.
    if (result.output) {
      console.log(result.output);
    }
    console.error(`Error: ${result.error}`);
    process.exit(1);
  }
}

// Run if executed directly
if (import.meta.main) {
  main().catch(console.error);
}
