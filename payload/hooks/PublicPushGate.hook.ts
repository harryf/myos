#!/usr/bin/env bun
/**
 * PublicPushGate.hook.ts (PreToolUse Bash): no push to a PUBLIC GitHub repo,
 * and no public repo creation or visibility flip through `gh repo`, until the
 * refs being pushed pass a deny scan, tree and history.
 *
 * Patterns: the shared secret shapes (lib/secret-shapes.ts, case sensitive,
 * with boundaries), plus one case insensitive ERE per line from
 * MYOS/USER/SECURITY/PublicScrubPatterns.txt (private, # comments).
 *
 * Visibility: `gh` is asked on every push. Nothing but "public" is ever
 * remembered, so a repo that turns public is seen on the next push. A "public"
 * answer is kept for 24 h in MEMORY/STATE/public-push-gate.json and used only
 * when `gh` cannot answer: that fails toward the scan. `gh` gets 4 s; a call
 * that stalls is killed and counts as no answer, so the hook's own 10 s limit
 * never ends it with the push unscanned.
 *
 * What is scanned: the tips named by the push (`git push origin feature`
 * scans feature, not HEAD), HEAD when the push names none, every branch for
 * --all, tags for --tags, and every branch and tag when a refspec cannot be
 * resolved. Then the history of those tips: all of it up to 400 commits, past
 * that the newest 400 commits no remote has yet.
 *
 * Fail policy: not push shaped, not GitHub, or visibility that cannot be
 * learned (no `gh`, offline, and no remembered public): allow, so a push is
 * never bricked offline. Known public: the scan must finish clean; a hit or a
 * scan error blocks (exit 2).
 *
 * Limit: this sees pushes the model makes through Bash. A push made by a
 * script the model runs is not seen here.
 *
 * Own switch: MYOS_PUSHGATE=off. It is a security deny, so MYOS_GATES does
 * not touch it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { myosPath } from "./lib/paths";
import { scanPatterns } from "./lib/secret-shapes";

const PUBLIC_MEMORY_MS = 24 * 60 * 60 * 1000;
const HISTORY_SCAN_MAX_COMMITS = 400;
const patternFile = () => myosPath("USER", "SECURITY", "PublicScrubPatterns.txt");
const cacheFile = () => myosPath("MEMORY", "STATE", "public-push-gate.json");

// Built from parts so the command text never appears literally in this file.
const VIS = "visibility";
const CREATE_PUBLIC_RE = /\bgh\s+repo\s+create\b[^\n]*--public\b/;
const FLIP_PUBLIC_RE = new RegExp(`\\bgh\\s+repo\\s+edit\\b[^\\n]*--${VIS}[= ]+public\\b`);

/** The hook is registered with 10 s; the scan after the answer needs the rest. */
const GH_TIMEOUT_MS = 4000;

/** `timeoutMs`: the command is killed after that long and counts as failed. */
function sh(cmd: string[], cwd?: string, timeoutMs?: number): { ok: boolean; out: string } {
  try {
    if (!Bun.which(cmd[0]!)) return { ok: false, out: "" };
    const r = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe", ...(timeoutMs ? { timeout: timeoutMs, killSignal: "SIGKILL" as const } : {}) });
    return { ok: r.exitCode === 0, out: new TextDecoder().decode(r.stdout).trim() };
  } catch {
    return { ok: false, out: "" };
  }
}

/** Harry's own patterns: one case insensitive ERE per line, # comments. */
export function loadOwnPatterns(): string[] {
  const patterns: string[] = [];
  try {
    if (existsSync(patternFile())) {
      for (const line of readFileSync(patternFile(), "utf8").split("\n")) {
        const t = line.trim();
        if (t && !t.startsWith("#")) patterns.push(t);
      }
    }
  } catch {
    /* the shared shapes still apply */
  }
  return patterns;
}

export function repoDirFor(command: string, cwd: string | undefined): string {
  const home = process.env.HOME ?? homedir();
  const dashC = /\bgit\s+-C\s+([^\s;|&]+)/.exec(command);
  const cd = /(?:^|&&|;)\s*cd\s+([^\s;|&]+)/.exec(command);
  let dir = dashC?.[1] ?? cd?.[1] ?? cwd ?? process.cwd();
  dir = dir.replace(/^["']|["']$/g, "");
  if (dir.startsWith("~/")) dir = join(home, dir.slice(2));
  if (dir.startsWith("$HOME/")) dir = join(home, dir.slice(6));
  // A relative -C or cd is relative to where the command runs, not to this hook.
  if (!dir.includes("$") && !isAbsolute(dir)) dir = resolve(cwd ?? process.cwd(), dir);
  if (dir.includes("$") || !existsSync(dir)) dir = cwd ?? process.cwd();
  return dir;
}

export interface PushTarget {
  /** Remote name or URL; "origin" when the command names none. */
  remote: string;
  /** Source side of each refspec, as written. Empty: the current branch. */
  sources: string[];
  allBranches: boolean;
  tags: boolean;
}

/** Push options whose value is the next word. */
const VALUE_OPTIONS = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);

/**
 * `push` as the git subcommand: git, its own options (-C dir, -c k=v, --flag),
 * then push. The word inside a commit message does not count.
 */
const PUSH_RE = /\bgit\b(?:\s+(?:-[Cc]\s+\S+|--?[A-Za-z][\w-]*(?:=\S+)?))*\s+push\b([^\n;|&]*)/g;

/** Every `git ... push [options] [remote] [refspec...]` in a shell command. */
export function parsePushes(command: string): PushTarget[] {
  return [...command.matchAll(PUSH_RE)].map((m) => parsePushArgs(m[1] ?? ""));
}

function parsePushArgs(rest: string): PushTarget {
  const words = (rest.match(/"[^"]*"|'[^']*'|\S+/g) ?? [])
    .filter((w) => !/^\d*[<>]/.test(w)) // a redirect is not a refspec
    .map((w) => w.replace(/^["']|["']$/g, ""));
  const target: PushTarget = { remote: "origin", sources: [], allBranches: false, tags: false };
  const positional: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (w === "--all" || w === "--mirror" || w === "--branches") target.allBranches = true;
    if (w === "--tags" || w === "--mirror" || w === "--follow-tags") target.tags = true;
    if (w.startsWith("-")) {
      if (VALUE_OPTIONS.has(w)) i++;
      continue;
    }
    positional.push(w);
  }
  if (positional.length) target.remote = positional[0]!;
  for (let i = 1; i < positional.length; i++) {
    const spec = positional[i]!;
    if (spec === "tag") continue; // `tag <name>`: the name follows as its own word
    const src = spec.replace(/^\+/, "").split(":")[0]!;
    if (src) target.sources.push(src); // an empty source deletes the remote ref: nothing ships
  }
  return target;
}

const GITHUB_URL_RE = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/;

function githubSlug(dir: string, remote: string): string | null {
  let url = remote;
  if (!/[:/]/.test(remote)) {
    const named = sh(["git", "remote", "get-url", "--push", remote], dir);
    url = named.ok ? named.out : sh(["git", "remote", "get-url", "--push", "origin"], dir).out;
  }
  const m = GITHUB_URL_RE.exec(url);
  return m ? `${m[1]}/${m[2]}` : null;
}

type Memory = Record<string, { v: string; ts: number }>;

function readMemory(): Memory {
  try {
    const parsed = JSON.parse(readFileSync(cacheFile(), "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeMemory(memory: Memory): void {
  try {
    mkdirSync(dirname(cacheFile()), { recursive: true });
    writeFileSync(cacheFile(), JSON.stringify(memory));
  } catch {
    /* memory is best effort */
  }
}

/**
 * "public" | "private" | "internal" | "unknown". Asks `gh` every time. Only a
 * public answer is remembered, and the memory is read only when `gh` gives no
 * answer.
 */
export function visibility(slug: string): string {
  const { ok, out } = sh(["gh", "repo", "view", slug, "--json", VIS, "--jq", `.${VIS}`], undefined, GH_TIMEOUT_MS);
  const v = ok ? out.toLowerCase() : "";
  const memory = readMemory();
  // Entries from releases that remembered "private" are dropped on sight.
  let dirty = false;
  for (const key of Object.keys(memory)) {
    if (memory[key]?.v !== "public") { delete memory[key]; dirty = true; }
  }
  let answer: string;
  if (v === "public") {
    memory[slug] = { v, ts: Date.now() };
    dirty = true;
    answer = v;
  } else if (v === "private" || v === "internal") {
    if (memory[slug]) { delete memory[slug]; dirty = true; }
    answer = v;
  } else {
    const hit = memory[slug];
    answer = hit && Date.now() - hit.ts < PUBLIC_MEMORY_MS ? "public" : "unknown";
  }
  if (dirty) writeMemory(memory);
  return answer;
}

interface ScanTarget {
  /** Commits whose trees are scanned. */
  tips: string[];
  /** rev-list arguments naming the history to scan. */
  history: string[];
}

const EVERYTHING: ScanTarget = { tips: ["HEAD"], history: ["--branches", "--tags"] };

/** What a push ships, as commits. Anything that cannot be resolved widens to every branch and tag. */
export function scanTarget(dir: string, push: PushTarget | null): ScanTarget {
  if (!push) return EVERYTHING;
  const tips: string[] = [];
  const history: string[] = [];
  for (const src of push.sources.length || push.allBranches ? push.sources : ["HEAD"]) {
    const sha = sh(["git", "rev-parse", "--verify", "--quiet", `${src}^{commit}`], dir);
    if (!sha.ok || !sha.out) return EVERYTHING;
    tips.push(sha.out);
    history.push(sha.out);
  }
  for (const [wanted, flag, prefix] of [[push.allBranches, "--branches", "refs/heads"], [push.tags, "--tags", "refs/tags"]] as const) {
    if (!wanted) continue;
    const refs = sh(["git", "for-each-ref", "--format=%(objectname)", prefix], dir);
    if (!refs.ok) return EVERYTHING;
    tips.push(...refs.out.split("\n").filter(Boolean));
    history.push(flag);
  }
  return tips.length ? { tips: [...new Set(tips)], history } : EVERYTHING;
}

/**
 * Deny scan of the target's trees and history. Matches or null; throws when the scan fails.
 * ignoreCase is for Harry's own patterns only: the shared secret shapes are case-sensitive by
 * definition, and with -i the AWS shape matched lower-case base64 image data (an embedded map
 * tile blocked every push on 28 September 2026).
 */
function scan(dir: string, patterns: string[], ignoreCase: boolean, target: ScanTarget): string | null {
  if (!patterns.length) return null;
  const flags = ignoreCase ? ["-I", "-i", "-n", "-E"] : ["-I", "-n", "-E"];
  const args = patterns.flatMap((p) => ["-e", p]);
  const grep = (revs: string[]) => Bun.spawnSync(["git", "grep", ...flags, ...args, ...revs], { cwd: dir, stdout: "pipe", stderr: "pipe" });
  const tree = grep(target.tips);
  if (tree.exitCode > 1) throw new Error("tree scan failed");
  if (tree.exitCode === 0) return new TextDecoder().decode(tree.stdout).slice(0, 1500);
  const count = sh(["git", "rev-list", "--count", ...target.history], dir);
  if (!count.ok) throw new Error("rev-list failed");
  // Small history: all of it. Large: the newest commits no remote has yet.
  const range = parseInt(count.out, 10) <= HISTORY_SCAN_MAX_COMMITS
    ? target.history
    : [`--max-count=${HISTORY_SCAN_MAX_COMMITS}`, ...target.history, "--not", "--remotes"];
  const revs = sh(["git", "rev-list", ...range], dir);
  if (!revs.ok) throw new Error("rev-list failed");
  const list = revs.out.split("\n").filter(Boolean);
  if (!list.length) return null;
  const hist = grep(list);
  if (hist.exitCode > 1) throw new Error("history scan failed");
  if (hist.exitCode === 0) return "IN HISTORY (older commits):\n" + new TextDecoder().decode(hist.stdout).slice(0, 1500);
  return null;
}

/** The block message, or null to allow. */
export function check(input: any): string | null {
  const command = input?.tool_input?.command;
  if (typeof command !== "string") return null;
  const isPush = /\bgit\b[^\n]*\bpush\b/.test(command);
  const goesPublic = CREATE_PUBLIC_RE.test(command) || FLIP_PUBLIC_RE.test(command);
  if (!isPush && !goesPublic) return null;

  const dir = repoDirFor(command, input?.cwd);
  // A repo going public ships everything it has. Otherwise: each push in the
  // command, to its own remote. Push shaped text that does not parse (an
  // alias, a variable) is read as a push of everything to origin.
  let targets: ScanTarget[];
  if (goesPublic) {
    targets = [EVERYTHING];
  } else {
    const pushes: (PushTarget | null)[] = parsePushes(command);
    if (!pushes.length) pushes.push(null);
    targets = [];
    const asked = new Map<string, string>();
    for (const push of pushes) {
      const slug = githubSlug(dir, push?.remote ?? "origin");
      if (!slug) continue;
      if (!asked.has(slug)) asked.set(slug, visibility(slug));
      if (asked.get(slug) === "public") targets.push(scanTarget(dir, push)); // private, internal or not learnable: skip
    }
    if (!targets.length) return null;
  }
  try {
    const own = loadOwnPatterns();
    let hits: string | null = null;
    for (const target of targets) {
      hits = scan(dir, scanPatterns(), false, target) ?? scan(dir, own, true, target);
      if (hits) break;
    }
    if (!hits) return null;
    return `[PublicPushGate] BLOCKED: the destination is PUBLIC and the deny scan hit:\n${hits}\nFix the content (and history if flagged) before pushing. Patterns live in MYOS/USER/SECURITY/PublicScrubPatterns.txt; never quote them into tracked files.\n`;
  } catch (err) {
    return `[PublicPushGate] BLOCKED: the destination is PUBLIC but the deny scan could not finish (${err}). Fix the scan, then push.\n`;
  }
}

if (import.meta.main) {
  if ((process.env.MYOS_PUSHGATE ?? "").toLowerCase() !== "off") {
    try {
      const msg = check(JSON.parse(readFileSync(0, "utf8")));
      if (msg) {
        process.stderr.write(msg);
        process.exit(2);
      }
    } catch {
      /* unparseable input: allow */
    }
  }
  process.exit(0);
}
