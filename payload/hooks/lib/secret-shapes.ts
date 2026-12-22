/**
 * secret-shapes.ts: the one list of credential shapes myos knows.
 *
 * Two readers, one list:
 *   EventLogger      redactSecrets() / redactDeep() before anything is logged
 *   PublicPushGate   scanPatterns() as POSIX ERE for `git grep -E`
 *
 * A shape is written once, as a core that is valid both as a JavaScript
 * regular expression and as a POSIX ERE (no \b, \d, \s or lookaround in the
 * core). The boundaries are added per reader: lookaround for JavaScript,
 * a consumed neighbour character for ERE. A family that one reader catches and
 * the other misses is the bug this file exists to prevent: add a family here,
 * never in a reader.
 *
 * Provenance: the families, the redact-before-truncate rule, the assignment
 * and bare-token passes and the escaped-newline boundary are lifted from
 * LifeOS 10.0.311.1, install/hooks/lib/egress-shapes.ts (MIT). The single
 * core with two renderings is myos's own.
 *
 * Pure: no imports, no I/O.
 */

export interface SecretShape {
  name: string;
  /** Valid as JS RegExp source and as POSIX ERE. */
  core: string;
  /** A word character may not sit directly before the match. */
  start?: boolean;
  /** A word character may not sit directly after the match. */
  end?: boolean;
  /** Precise enough to block a public push on. False: redaction only. */
  scan: boolean;
}

export const SECRET_SHAPES: readonly SecretShape[] = [
  { name: "anthropic", core: "sk-ant-[A-Za-z0-9_-]{20,}", start: true, scan: true },
  { name: "openrouter", core: "sk-or-v1-[A-Za-z0-9]{16,}", start: true, scan: true },
  { name: "openai-scoped", core: "sk-(proj|live)-[A-Za-z0-9_-]{20,}", start: true, scan: true },
  { name: "openai-classic", core: "sk-[A-Za-z0-9]{32,}", start: true, scan: true },
  // Personal, OAuth, server and user tokens: ghp_, gho_, ghs_, ghu_.
  { name: "github-token", core: "gh[opsu]_[A-Za-z0-9]{36,}", start: true, scan: true },
  { name: "github-fine-grained", core: "github_pat_[A-Za-z0-9_]{20,}", start: true, scan: true },
  { name: "gitlab", core: "glpat-[A-Za-z0-9_-]{20,}", start: true, scan: true },
  // Fixed length, so both ends are bounded: 16 upper-case characters inside a
  // longer run (base64 image data) are not a key.
  { name: "aws-access-key", core: "(AKIA|ASIA)[0-9A-Z]{16}", start: true, end: true, scan: true },
  { name: "slack", core: "xox[baprse]-[A-Za-z0-9-]{10,}", start: true, scan: true },
  { name: "google-api", core: "AIza[0-9A-Za-z_-]{35}", start: true, scan: true },
  { name: "npm", core: "npm_[A-Za-z0-9]{36}", start: true, end: true, scan: true },
  { name: "stripe-live", core: "[sr]k_live_[A-Za-z0-9]{24,}", start: true, scan: true },
  { name: "private-key", core: "-----BEGIN [A-Z ]*PRIVATE KEY-----", scan: true },
  // Too common in docs and fixtures to block a push on; always redacted in logs.
  { name: "bearer", core: "Bearer[ \t]+[A-Za-z0-9._~+/=-]{24,}", scan: false },
  { name: "jwt", core: "eyJ[A-Za-z0-9_-]{8,}[.][A-Za-z0-9_-]{8,}[.][A-Za-z0-9_-]{8,}", start: true, scan: false },
];

// A token directly after an escaped newline or tab (`\n` inside a JSON string)
// still starts a token: the "n" is not part of a word there.
const JS_START = "(?<![A-Za-z0-9_](?<!\\\\[nrtfvb]))";
const JS_END = "(?![A-Za-z0-9_])";
const ERE_START = "(^|[^A-Za-z0-9_]|\\\\[nrtfvb])";
const ERE_END = "($|[^A-Za-z0-9_])";

function jsSource(s: SecretShape): string {
  return (s.start ? JS_START : "") + s.core + (s.end ? JS_END : "");
}

/** Every shape as a JavaScript RegExp (no g flag: safe for .test()). */
export const SECRET_VALUE_SHAPES: readonly RegExp[] = SECRET_SHAPES.map((s) => new RegExp(jsSource(s)));

/** The scan shapes as case-sensitive POSIX ERE strings for `git grep -E`. */
export function scanPatterns(): string[] {
  return SECRET_SHAPES.filter((s) => s.scan).map((s) => (s.start ? ERE_START : "") + s.core + (s.end ? ERE_END : ""));
}

/** The name of the first shape `text` matches, or null. Never returns the value. */
export function firstSecretShape(text: string): string | null {
  for (let i = 0; i < SECRET_SHAPES.length; i++) {
    if (SECRET_VALUE_SHAPES[i]!.test(text)) return SECRET_SHAPES[i]!.name;
  }
  return null;
}

// ── Redaction (logs only) ───────────────────────────────────────────────────

export const REDACTED = "[REDACTED]";

const GLOBAL_SHAPES: readonly RegExp[] = SECRET_SHAPES.map((s) => new RegExp(jsSource(s), "g"));

/** A whole PEM block, or to the end of the text when a cut removed the END line. */
const PEM_BLOCK = /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----|[\s\S]*$)/g;

/** `scheme://user:pass@host`: the userinfo goes, the host stays. */
const URL_USERINFO = /(?<=[A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s:@\/]*:[^\s@\/]+(?=@)/g;

// LINEAR TIME. Every pattern below must stay linear in the input: a tool result can be megabytes
// and the logger has a few seconds. Two rules keep it so. A lookbehind holds no unbounded
// quantifier (it is tried at every position, so `\s*` there rescans a long run of spaces from each
// one). And a name is matched as one greedy run after a lookahead, never as run, keyword, run (that
// retried the tail from every keyword). The test "redaction is linear in the input" times each.

/** 40 base64 characters directly after an AWS secret label. */
const AWS_SECRET =
  /(?<=(?:aws[_ -]?secret[_ -]?(?:access[_ -]?)?key|secret[_ -]?access[_ -]?key)\\?["']?\s{0,8}[:=]\s{0,8}\\?["']?)[A-Za-z0-9\/+=]{40}(?![A-Za-z0-9\/+=])/gi;

/**
 * `curl -u user:password` and `--user user:password`: the password goes, the user stays. Not tied
 * to the word curl (a wrapper or a variable may stand there); a `-u` with no colon pair after it,
 * as in `git push -u origin main`, does not match.
 * NOT covered, on purpose: `mysql -pPASSWORD`. A password glued to a one letter flag has no shape
 * that tells it from `-pthread` or `-p8080`, so masking it would eat ordinary flags.
 */
const USER_FLAG = /((?:^|[\s"'])(?:-u|--user)(?:[ \t]{1,4}|=)?\\?["']?[^\s:"'\\]{1,256}:)[^\s"'\\]+/g;

/** `Authorization: Basic <base64>`: any length, since the header says what it is. */
const AUTH_BASIC = /(Authorization\\?["']?[ \t]{0,4}[:=][ \t]{0,4}\\?["']?Basic[ \t]{1,4})[A-Za-z0-9+\/=]{4,}/gi;
/** A bare `Basic <base64>`: 16 or more characters that do not read as a word (a digit, +, /, = or a capital inside). */
const BARE_BASIC = /(\bBasic[ \t]{1,4})(?=[A-Za-z0-9+\/]{0,512}(?:[0-9+\/=]|[a-z][A-Z]))[A-Za-z0-9+\/]{16,}={0,2}(?![A-Za-z0-9+\/=])/g;

/**
 * A hex run of 32 or more directly after `=` or `:`, whatever the name before it (many vendors
 * hand out plain hex keys under names with no KEY or TOKEN in them). A bare run with no `=` or `:`
 * before it stays, so commit hashes in git output are still readable.
 */
const HEX_VALUE = /(?<=[=:][ \t]{0,3}\\?["']?)[0-9a-fA-F]{32,}(?![A-Za-z0-9])/g;

/**
 * `NAME_KEY=value`, `token: value`, and the JSON spellings (`"api_key":"value"`,
 * `KEY=\"value\"`). Group 1 keeps the name so the log still says which setting
 * was there; only the value goes.
 */
const SECRET_ASSIGNMENT =
  /(\b(?=[A-Za-z0-9_]*?(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL))[A-Za-z0-9_]+(?:\\?["'])?\s*[=:]\s*(?:\\?["'])?)[A-Za-z0-9._\/+~-]{12,}/gi;

/** A bare key with no vendor prefix: 32 or more letters and digits, mixing upper case, lower case and digits. */
const BARE_TOKEN = /\b(?=[A-Za-z0-9]*[A-Z])(?=[A-Za-z0-9]*[a-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{32,}\b/g;

const SECRET_KEY_NAME = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL/i;

/**
 * `text` with every secret shaped value replaced by [REDACTED]. Run it BEFORE
 * truncating: a cut can split a token so its tail no longer matches a shape.
 * Idempotent.
 */
export function redactSecrets(text: string): string {
  if (!text) return text;
  let out = text.replace(PEM_BLOCK, REDACTED);
  for (const re of GLOBAL_SHAPES) out = out.replace(re, REDACTED);
  out = out.replace(URL_USERINFO, REDACTED).replace(AWS_SECRET, REDACTED).replace(BARE_TOKEN, REDACTED);
  const keepHead = (_m: string, head: string) => head + REDACTED;
  out = out.replace(USER_FLAG, keepHead).replace(AUTH_BASIC, keepHead).replace(BARE_BASIC, keepHead).replace(HEX_VALUE, REDACTED);
  return out.replace(SECRET_ASSIGNMENT, keepHead);
}

// ── .env files (logs only) ──────────────────────────────────────────────────

/** True when `text` (a command or a file path) names a file whose path segment starts with `.env`. */
export function namesEnvFile(text: string): boolean {
  return /(?:^|[\s\/"'=<>@(:])\.env/.test(text);
}

/** Group 1: an optional `file:` or `line:` prefix (grep output), then `NAME=` with its spacing. */
const ENV_LINE = /^((?:[^\s=:]{0,200}:){0,2}[ \t]*(?:export[ \t]+)?[A-Za-z_][A-Za-z0-9_.]*[ \t]*=[ \t]*)\S.*$/gm;

/**
 * `text` with the value of every `NAME=value` line replaced by [REDACTED]. For what a .env file
 * holds or printed: there a value has no shape to go by (a short password, a shop id), so every
 * value goes and the names stay. Idempotent.
 */
export function redactEnvLines(text: string): string {
  return text ? text.replace(ENV_LINE, (_m, head: string) => head + REDACTED) : text;
}

/**
 * A JSON value with every string leaf redacted, and every string or number
 * under a key that names a credential replaced whole through `mask` (a short
 * password has no shape). Structure and key names are kept. The default mask
 * is the constant mark; a settings snapshot passes a hash so a change still
 * shows as a change.
 */
export function redactDeep(
  value: unknown,
  mask: (leaf: string) => string = () => REDACTED,
  underSecretKey = false,
): unknown {
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, mask, underSecretKey));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactDeep(v, mask, underSecretKey || SECRET_KEY_NAME.test(k));
    }
    return out;
  }
  if (underSecretKey && (typeof value === "string" || typeof value === "number") && value !== "") return mask(String(value));
  return typeof value === "string" ? redactSecrets(value) : value;
}
