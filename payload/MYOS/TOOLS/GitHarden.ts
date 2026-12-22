#!/usr/bin/env bun
/**
 * GitHarden.ts: git inside a repository this code did not create, with every program that
 * repository can name switched off.
 *
 *   bun "$MYOS_DIR/TOOLS/GitHarden.ts" [-C <repo>] [--print] -- <git subcommand> [args...]
 *   import { hardenedGit } from "./GitHarden.ts";  const { argv, env } = hardenedGit(repo, ["log", "-5"]);
 *
 * A repo's own config (.git/config, or a file it includes) can name programs git starts by itself
 * during plain reads: core.fsmonitor on status and diff, hooks, a pager, an external diff, a diff
 * driver or a textconv on diff/show/log, a signature verifier when log.showSignature is on, and the
 * clean/smudge/process filter drivers its attributes point at. Use this for a first look at a
 * fork, a clone of somebody else's project or an archive that came with a .git folder.
 *
 * It is for reading. protocol.allow=never also stops fetch, pull, push and clone, and hooks are
 * off, so do the real work with plain git once the repo's config has been read and judged.
 *
 * The command line runs read subcommands only (readOnlyRefusal below holds the list) and exits 2
 * for anything else: its head is `bun`, so no permission rule for `git reset` or `git rm` sees
 * what it passes on. The exported functions stay general: a library caller may harden any
 * subcommand and answers for what it runs.
 *
 * Provenance: ported from LifeOS v10.0.311.1, LIFEOS/TOOLS/lib/GitHarden.ts (MIT licence,
 * github.com/danielmiessler/LifeOS). Added for myos: hardenedGitEnv, hardenedGit and the
 * command line.
 */
import { spawnSync } from "node:child_process";

const USAGE = `usage: GitHarden.ts [-C <repo>] [--print] -- <git subcommand> [args...]

Runs a read only git command in a repository you did not create, with every program its config
can name switched off (fsmonitor, hooks, pager, external diff, textconv, signature check, filter
drivers) and the network refused. Read subcommands only: status, log, diff, show, ls-files,
ls-tree, cat-file, rev-parse, rev-list, blame, describe, shortlog; branch and tag to list;
config with --get or --list; remote with -v or nothing.
Exit: git's own code; 2 on bad usage or a subcommand not on the list; 1 when the config cannot be read.
  -C <repo>   the repository (default: the current directory)
  --print     print the argv as JSON and run nothing`;

/** Git settings that start a helper program, each turned off whatever the user's or the repository's config says. */
export const GIT_HELPERS_OFF: readonly string[] = [
  "core.fsmonitor=false", "core.hooksPath=/dev/null", "core.pager=cat", "core.sshCommand=false", "protocol.allow=never",
  "core.alternateRefsCommand=", "uploadpack.packObjectsHook=",
  // A commit carrying a signature header makes log and show run the verifier under log.showSignature.
  "log.showSignature=false", "gpg.program=false", "gpg.openpgp.program=false", "gpg.ssh.program=false", "gpg.x509.program=false",
];
/** Subcommands that can run an external diff or a textconv filter unless told not to. */
export const GIT_DIFFING: ReadonlySet<string> = new Set(["diff", "show", "log"]);

/** Variables that point git at another repository or name a program for it to start. Dropped from the env. */
const GIT_ENV_DROPPED = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_EXTERNAL_DIFF", "GIT_SSH", "GIT_SSH_COMMAND", "GIT_ASKPASS", "GIT_EDITOR", "GIT_PAGER", "GIT_PROXY_COMMAND"];

/** `base` without the variables above, with locks and prompts off. */
export function hardenedGitEnv(base: Record<string, string | undefined> = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) if (v !== undefined && !GIT_ENV_DROPPED.includes(k)) env[k] = v;
  return { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };
}

/**
 * `argv` (`git`, then the subcommand) as it will run: every helper above off, no pager, and no external diff or textconv
 * for a diffing subcommand. `config` adds -c settings; pass gitFilterDriversOff(<the repo git runs in>) there, since
 * filter drivers take names only that repo's config knows.
 */
export function hardenGitArgv(argv: string[], config: readonly string[]): string[] {
  if (argv[0] !== "git") return argv;
  const [sub, ...rest] = argv.slice(1);
  if (sub === undefined) return argv;
  const diffing = GIT_DIFFING.has(sub) ? ["--no-ext-diff", "--no-textconv"] : [];
  return ["git", ...[...GIT_HELPERS_OFF, ...config].flatMap((kv) => ["-c", kv]), "--no-pager", sub, ...diffing, ...rest];
}

/**
 * The -c settings that switch off every filter driver the config in `repo` gives a command (clean, smudge, process),
 * read with `git config`, which runs none of them. An empty command is no filter, and required=false lets content
 * pass through unfiltered instead of failing. Throws when the config cannot be read, or a driver's name holds "=",
 * which a -c setting cannot carry: the caller then runs no git there.
 */
export function gitFilterDriversOff(repo: string): string[] {
  const r = spawnSync("git", ["-C", repo, ...GIT_HELPERS_OFF.flatMap((kv) => ["-c", kv]), "config", "-z", "--name-only", "--get-regexp", "^filter\\..+\\.(clean|smudge|process)$"], {
    encoding: "utf8", timeout: 5000, env: hardenedGitEnv(),
  });
  if (r.status === 1 && !r.stdout) return [];
  if (r.status !== 0) throw new Error(`git config in ${repo} could not be read (${r.error?.message ?? `exit ${r.status}`}), so its filter drivers cannot be switched off`);
  const names = new Set<string>();
  for (const key of r.stdout.split("\0").filter(Boolean)) {
    const name = key.slice("filter.".length, key.lastIndexOf("."));
    if (name.includes("=")) throw new Error(`${repo} names a filter driver whose name holds "=", which git -c cannot switch off`);
    names.add(name);
  }
  return [...names].flatMap((n) => [`filter.${n}.clean=`, `filter.${n}.smudge=`, `filter.${n}.process=`, `filter.${n}.required=false`]);
}

/** One hardened call in `repo`: the argv (git -C <repo> ...) and the env to run it with. `args` starts at the subcommand. */
export function hardenedGit(repo: string, args: string[], base: Record<string, string | undefined> = process.env): { argv: string[]; env: Record<string, string> } {
  const [git, ...rest] = hardenGitArgv(["git", ...args], gitFilterDriversOff(repo));
  return { argv: [git!, "-C", repo, ...rest], env: hardenedGitEnv(base) };
}

/** Subcommands the command line passes on with any arguments (but see READ_ARG_REFUSED). */
const READ_SUBCOMMANDS: ReadonlySet<string> = new Set(["status", "log", "diff", "show", "ls-files", "ls-tree", "cat-file", "rev-parse", "rev-list", "blame", "describe", "shortlog"]);
/** Subcommands that read only in some forms: the options allowed, the ones of which one must be present (none: any), and whether a plain word may follow. */
const READ_FORMS: Record<string, { options: readonly string[]; need: readonly string[]; words: "never" | "with-need" }> = {
  branch: { options: ["--list", "-l", "-a", "--all", "-r", "--remotes", "-v", "-vv", "--verbose"], need: ["--list", "-l"], words: "with-need" },
  tag: { options: ["-l", "--list"], need: ["-l", "--list"], words: "with-need" },
  config: { options: ["--get", "--list", "-l", "--local", "--global", "--system", "-z", "--null", "--name-only", "--show-origin", "--show-scope"], need: ["--get", "--list", "-l"], words: "with-need" },
  remote: { options: ["-v", "--verbose"], need: [], words: "never" },
};
/**
 * Options no read needs that write a file or bring a program back: --output writes one, --ext-diff and --textconv
 * undo the two flags hardenGitArgv adds, --filters runs a textconv. Matched by prefix, since git takes any unique
 * shortening of a long option (so --ours is refused with them).
 */
const READ_ARG_REFUSED = /^--(ext|textc|ou|filt)/;

/**
 * Why the command line will not run `args` (subcommand first), or null when it is a read. Used by the command
 * line only; hardenGitArgv and hardenedGit take any subcommand.
 */
export function readOnlyRefusal(args: readonly string[]): string | null {
  const [sub, ...rest] = args;
  if (sub === undefined) return "no git subcommand";
  const bad = rest.find((a) => READ_ARG_REFUSED.test(a));
  const form = READ_FORMS[sub];
  if (READ_SUBCOMMANDS.has(sub)) return bad === undefined ? null : `${sub} ${bad} is not run here (it writes a file or starts a program)`;
  if (form === undefined) return `${sub} is not a read subcommand; this command line only reads (run plain git for the rest)`;
  const options = rest.filter((a) => a.startsWith("-"));
  const words = rest.length - options.length;
  const other = options.find((a) => !form.options.includes(a));
  if (other !== undefined) return `${sub} ${other} is not a read; allowed here: ${sub} ${form.options.join(" ")}`;
  const hasNeed = form.need.some((o) => options.includes(o));
  if (words > 0 && (form.words === "never" || !hasNeed)) return `${sub} with a name is not a read${form.need.length ? `; add ${form.need[0]}` : ""}`;
  if (sub === "config" && !hasNeed) return "config is read only with --get or --list";
  return null;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  if (argv[0] === "--help" || argv[0] === "-h") { console.log(USAGE); process.exit(0); }
  const sep = argv.indexOf("--");
  const head = sep < 0 ? [] : argv.slice(0, sep);
  const args = sep < 0 ? [] : argv.slice(sep + 1);
  let repo = process.cwd(), print = false, bad = sep < 0 || args.length === 0;
  for (let i = 0; i < head.length; i++) {
    if (head[i] === "-C" && head[i + 1] !== undefined) repo = head[++i]!;
    else if (head[i] === "--print") print = true;
    else bad = true;
  }
  if (bad) { console.error(USAGE); process.exit(2); }
  const refusal = readOnlyRefusal(args);
  if (refusal !== null) { console.error(`GitHarden: ${refusal}`); process.exit(2); }
  let call: { argv: string[]; env: Record<string, string> };
  try { call = hardenedGit(repo, args); } catch (e) { console.error(`GitHarden: ${(e as Error).message}`); process.exit(1); }
  if (print) { console.log(JSON.stringify(call.argv)); process.exit(0); }
  const r = spawnSync(call.argv[0]!, call.argv.slice(1), { stdio: "inherit", env: call.env });
  if (r.error) { console.error(`GitHarden: ${r.error.message}`); process.exit(1); }
  process.exit(r.status ?? 1);
}
