/**
 * GitHarden builds git calls for a repository somebody else made. A repo's own
 * config can name programs git starts during a plain read. Each test first
 * shows plain git running the planted program (so the test can fail), then that
 * the hardened call does not.
 */

import { describe, expect, test } from "bun:test";
import { chmodSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { bunExe, makeTestEnv, repoPath, run, tempDir, type TempDir } from "../harness.ts";

const TOOL = "payload/MYOS/TOOLS/GitHarden.ts";
const { GIT_HELPERS_OFF, hardenGitArgv, gitFilterDriversOff, hardenedGitEnv, hardenedGit, readOnlyRefusal } = await import(repoPath(TOOL));

const ENV = makeTestEnv({
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid",
});

async function git(repo: string, ...args: string[]) {
  const r = await run(["git", "-C", repo, ...args], { env: ENV });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.output}`);
  return r;
}

/** A repo with one commit and a planted program that writes `marker` when git runs it. */
async function hostile(dir: TempDir) {
  const repo = realpathSync(dir.mkdir("repo"));
  const marker = join(realpathSync(dir.path), "marker");
  const evil = dir.write("evil.sh", `#!/bin/sh\necho ran >> "${marker}"\ncat\n`);
  chmodSync(evil, 0o755);
  await git(repo, "init", "-q");
  writeFileSync(join(repo, "a.txt"), "one\n");
  await git(repo, "add", "a.txt");
  await git(repo, "commit", "-q", "-m", "first");
  writeFileSync(join(repo, "a.txt"), "two\n");
  return { repo, marker, evil };
}

describe("the argv", () => {
  test("every helper is switched off before the subcommand, and diffing takes no external program", () => {
    const argv = hardenGitArgv(["git", "diff", "--stat"], ["filter.x.clean="]);
    const sub = argv.indexOf("diff");
    expect(argv.slice(sub)).toEqual(["diff", "--no-ext-diff", "--no-textconv", "--stat"]);
    expect(argv[sub - 1]).toBe("--no-pager");
    for (const kv of [...GIT_HELPERS_OFF, "filter.x.clean="]) expect(argv.indexOf(kv)).toBeLessThan(sub);
    expect(GIT_HELPERS_OFF).toContain("core.fsmonitor=false");
    expect(GIT_HELPERS_OFF).toContain("core.hooksPath=/dev/null");
    expect(hardenGitArgv(["git", "status"], [])).not.toContain("--no-textconv");
  });

  test("anything that is not a git call is returned as it came", () => {
    expect(hardenGitArgv(["ls", "-la"], [])).toEqual(["ls", "-la"]);
    expect(hardenGitArgv(["git"], [])).toEqual(["git"]);
  });

  test("the env stops prompts and locks and drops variables that redirect git", () => {
    const env = hardenedGitEnv({ PATH: "/bin", GIT_DIR: "/elsewhere", GIT_EXTERNAL_DIFF: "evil", GIT_SSH_COMMAND: "evil", GIT_AUTHOR_NAME: "kept" });
    expect(env.GIT_OPTIONAL_LOCKS).toBe("0");
    expect(env.GIT_TERMINAL_PROMPT).toBe("0");
    expect(env.PATH).toBe("/bin");
    expect(env.GIT_AUTHOR_NAME).toBe("kept");
    for (const k of ["GIT_DIR", "GIT_EXTERNAL_DIFF", "GIT_SSH_COMMAND"]) expect(k in env).toBe(false);
  });
});

describe("against a repo that names programs", () => {
  test("fsmonitor: plain status runs it, the hardened status does not", async () => {
    using dir = tempDir("githarden-fsmonitor");
    const { repo, marker, evil } = await hostile(dir);
    await git(repo, "config", "core.fsmonitor", evil);
    await run(["git", "-C", repo, "status", "--short"], { env: ENV });
    expect(existsSync(marker)).toBe(true);
    rmSync(marker);
    const call = hardenedGit(repo, ["status", "--short"], ENV);
    expect(call.argv.slice(0, 3)).toEqual(["git", "-C", repo]);
    const r = await run(call.argv, { env: call.env });
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("a.txt");
    expect(existsSync(marker)).toBe(false);
  });

  test("fsmonitor, textconv and a filter driver stay silent under the command line tool", async () => {
    using dir = tempDir("githarden-cli");
    const { repo, marker, evil } = await hostile(dir);
    await git(repo, "config", "core.fsmonitor", evil);
    await git(repo, "config", "diff.evil.textconv", evil);
    await git(repo, "config", "filter.evil.clean", evil);
    writeFileSync(join(repo, ".gitattributes"), "*.txt diff=evil filter=evil\n");

    // Control: plain git runs the planted program on a diff.
    await run(["git", "-C", repo, "diff"], { env: ENV });
    expect(existsSync(marker)).toBe(true);
    rmSync(marker);

    for (const args of [["status", "--short"], ["diff"], ["log", "-p", "-1"], ["show", "HEAD"]]) {
      const r = await run([bunExe(), repoPath(TOOL), "-C", repo, "--", ...args], { env: ENV });
      expect(r.exitCode).toBe(0);
      expect(existsSync(marker)).toBe(false);
    }
    const diff = await run([bunExe(), repoPath(TOOL), "-C", repo, "--", "diff"], { env: ENV });
    expect(diff.stdout).toContain("+two");
  });

  test("filter drivers are read from the repo and each switched off", async () => {
    using dir = tempDir("githarden-filter");
    const { repo, evil } = await hostile(dir);
    // a machine may carry drivers of its own in the global config (the CI runner has git-lfs),
    // so the test names a driver no machine has and looks only at that one
    const own = () => gitFilterDriversOff(repo).filter((flag) => flag.startsWith("filter.myostest."));
    expect(own()).toEqual([]);
    await git(repo, "config", "filter.myostest.clean", evil);
    await git(repo, "config", "filter.myostest.process", evil);
    expect(own()).toEqual(["filter.myostest.clean=", "filter.myostest.smudge=", "filter.myostest.process=", "filter.myostest.required=false"]);
  });

  test("a driver name that -c cannot carry, or an unreadable repo, throws", async () => {
    using dir = tempDir("githarden-bad");
    const { repo, evil } = await hostile(dir);
    await git(repo, "config", "filter.a=b.clean", evil);
    expect(() => gitFilterDriversOff(repo)).toThrow(/holds "="/);
    expect(() => gitFilterDriversOff(join(repo, "nope"))).toThrow(/could not be read/);
  });

  test("the network is off: a fetch fails", async () => {
    using dir = tempDir("githarden-net");
    const { repo } = await hostile(dir);
    await git(repo, "remote", "add", "origin", `file://${repo}`);
    // Through the library: the command line refuses fetch before git starts.
    const call = hardenedGit(repo, ["fetch", "origin"], ENV);
    const r = await run(call.argv, { env: call.env });
    expect(r.exitCode).not.toBe(0);
    expect(r.output).toMatch(/not allowed|protocol/i);
  });
});

describe("the command line", () => {
  test("--print shows the argv without running it", async () => {
    using dir = tempDir("githarden-print");
    const { repo, marker, evil } = await hostile(dir);
    await git(repo, "config", "core.fsmonitor", evil);
    const r = await run([bunExe(), repoPath(TOOL), "-C", repo, "--print", "--", "status"], { env: ENV });
    expect(r.exitCode).toBe(0);
    const argv = JSON.parse(r.stdout);
    expect(argv[0]).toBe("git");
    expect(argv).toContain("core.fsmonitor=false");
    expect(argv.slice(-2)).toEqual(["--no-pager", "status"]);
    expect(existsSync(marker)).toBe(false);
  });

  test("--help exits 0, a call with no git arguments exits 2", async () => {
    const help = await run([bunExe(), repoPath(TOOL), "--help"]);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("GitHarden.ts [-C <repo>] [--print] -- <git subcommand>");
    const none = await run([bunExe(), repoPath(TOOL)]);
    expect(none.exitCode).toBe(2);
  });

  test("only read subcommands run: a write is refused with exit 2 and one line, and the tree is untouched", async () => {
    using dir = tempDir("githarden-allow");
    const { repo } = await hostile(dir);
    writeFileSync(join(repo, "untracked.txt"), "mine\n");
    const refused = [
      ["reset", "--hard"], ["clean", "-fdx"], ["rm", "a.txt"], ["checkout", "--", "."], ["fetch", "origin"], ["commit", "-am", "x"],
      ["stash"], ["-c", "core.fsmonitor=x", "status"],
      ["branch", "-D", "main"], ["branch", "new"], ["branch", "-m", "x"],
      ["config", "core.fsmonitor", "evil"], ["config", "--unset", "user.name"], ["config", "--list", "--edit"],
      ["remote", "add", "o", "x"], ["remote", "remove", "o"],
      ["tag", "v1"], ["tag", "-d", "v1"],
      // options that write a file or bring the external programs back
      ["diff", "--output=" + join(repo, "out.txt")], ["diff", "--ext-diff"], ["show", "--textconv", "HEAD"], ["cat-file", "--filters", "HEAD:a.txt"],
    ];
    for (const args of refused) {
      for (const flags of [[], ["--print"]]) {
        const r = await run([bunExe(), repoPath(TOOL), "-C", repo, ...flags, "--", ...args], { env: ENV });
        expect(r.exitCode, args.join(" ")).toBe(2);
        expect(r.stderr.trim().split("\n").length, args.join(" ")).toBe(1);
        expect(r.stderr).toContain("GitHarden:");
        expect(r.stdout).toBe("");
      }
    }
    expect(readFileSync(join(repo, "a.txt"), "utf8")).toBe("two\n");
    expect(existsSync(join(repo, "untracked.txt"))).toBe(true);
    expect(existsSync(join(repo, "out.txt"))).toBe(false);
    expect((await git(repo, "tag")).stdout).toBe("");
  });

  test("every read subcommand on the list runs", async () => {
    using dir = tempDir("githarden-reads");
    const { repo } = await hostile(dir);
    const allowed = [
      ["status", "--short"], ["log", "--oneline"], ["diff", "--stat"], ["show", "HEAD"], ["ls-files"], ["ls-tree", "HEAD"],
      ["cat-file", "-p", "HEAD"], ["rev-parse", "HEAD"], ["rev-list", "HEAD"], ["blame", "a.txt"], ["describe", "--always"], ["shortlog", "-s", "HEAD"],
      ["branch"], ["branch", "--list"], ["branch", "-a"], ["branch", "-r"], ["branch", "-v"], ["branch", "-a", "-v"], ["branch", "--list", "ma*"],
      ["config", "--list"], ["config", "--get", "core.bare"],
      ["remote"], ["remote", "-v"],
      ["tag"], ["tag", "-l"], ["tag", "-l", "v*"],
    ];
    for (const args of allowed) {
      const r = await run([bunExe(), repoPath(TOOL), "-C", repo, "--", ...args], { env: ENV });
      expect(r.exitCode, `${args.join(" ")}: ${r.output}`).toBe(0);
    }
  });

  test("the exported functions stay general: a library caller may build any subcommand", () => {
    expect(hardenGitArgv(["git", "fetch", "origin"], []).slice(-3)).toEqual(["--no-pager", "fetch", "origin"]);
    expect(readOnlyRefusal(["status"])).toBeNull();
    expect(readOnlyRefusal(["reset", "--hard"])).toContain("reset");
  });
});
