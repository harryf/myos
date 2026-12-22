/**
 * CommitOwn commits only the paths it is given, in a working tree another
 * session may have staged files in. What matters: nothing else rides along,
 * the other session's staged entries stay staged, and the message is the one
 * given (no trailer added, no record written anywhere).
 */

import { describe, expect, test } from "bun:test";
import { mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { bunExe, makeTestEnv, repoPath, run, tempDir, type TempDir } from "../harness.ts";

const TOOL = "payload/MYOS/TOOLS/CommitOwn.ts";
const { parseArgs } = await import(repoPath(TOOL));

const ENV = makeTestEnv({
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid",
});

async function git(repo: string, ...args: string[]): Promise<string> {
  const r = await run(["git", "-C", repo, ...args], { env: ENV });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.output}`);
  return r.stdout.trim();
}

/** A repo with mine.txt, theirs.txt and old.txt committed. */
async function repoIn(dir: TempDir, name = "repo"): Promise<string> {
  const repo = realpathSync(dir.mkdir(name));
  await git(repo, "init", "-q");
  for (const f of ["mine.txt", "theirs.txt", "old.txt"]) writeFileSync(join(repo, f), "one\n");
  await git(repo, "add", ".");
  await git(repo, "commit", "-q", "-m", "first");
  return repo;
}

async function commitOwn(cwd: string, args: string[]) {
  const r = await run([bunExe(), repoPath(TOOL), ...args], { env: ENV, cwd });
  let body: any = null;
  try { body = JSON.parse(r.stdout); } catch { /* usage errors print no JSON */ }
  return { ...r, body };
}

const filesInHead = async (repo: string) => (await git(repo, "show", "--name-only", "--format=", "HEAD")).split("\n").filter(Boolean).sort();

describe("arguments", () => {
  test("messages, flags and paths are split at --", () => {
    expect(parseArgs(["-m", "a", "-m", "b", "--force", "--", "x", "y"])).toEqual({ messages: ["a", "b"], paths: ["x", "y"], force: true, staged: false });
    expect(parseArgs(["-m", "a", "x"])).toBeNull();
    expect(parseArgs(["--unknown", "--", "x"])).toBeNull();
  });

  test("--help exits 0; no separator, no message or no path exits 2", async () => {
    using dir = tempDir("commitown-usage");
    const repo = await repoIn(dir);
    const help = await commitOwn(repo, ["--help"]);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain('CommitOwn.ts -m "subject"');
    expect((await commitOwn(repo, ["-m", "x", "mine.txt"])).exitCode).toBe(2);
    expect((await commitOwn(repo, ["--", "mine.txt"])).exitCode).toBe(2);
    expect((await commitOwn(repo, ["-m", "x", "--"])).exitCode).toBe(2);
    expect((await commitOwn(repo, ["-m", "x", "--force", "--staged", "--", "mine.txt"])).exitCode).toBe(2);
  });
});

describe("committing named paths", () => {
  test("only the named file is committed; another session's staged file stays staged", async () => {
    using dir = tempDir("commitown-own");
    const repo = await repoIn(dir);
    writeFileSync(join(repo, "mine.txt"), "two\n");
    writeFileSync(join(repo, "theirs.txt"), "theirs\n");
    await git(repo, "add", "theirs.txt");
    writeFileSync(join(repo, "old.txt"), "unstaged edit\n");

    const r = await commitOwn(repo, ["-m", "mine only", "--", "mine.txt"]);
    expect(r.exitCode).toBe(0);
    expect(r.body.ok).toBe(true);
    expect(r.body.files).toEqual(["mine.txt"]);
    expect(r.body.left_staged).toEqual(["theirs.txt"]);
    expect(await filesInHead(repo)).toEqual(["mine.txt"]);
    expect(await git(repo, "diff", "--cached", "--name-only")).toBe("theirs.txt");
    expect(await git(repo, "diff", "--name-only")).toBe("old.txt");
  });

  test("the message is exactly what was given: no trailer, no record", async () => {
    using dir = tempDir("commitown-message");
    const repo = await repoIn(dir);
    writeFileSync(join(repo, "mine.txt"), "two\n");
    const r = await commitOwn(repo, ["-m", "subject line", "-m", "body text", "--", "mine.txt"]);
    expect(r.exitCode).toBe(0);
    expect(await git(repo, "log", "-1", "--format=%B")).toBe("subject line\n\nbody text");
    expect(Object.keys(r.body).sort()).toEqual(["code", "commit", "error", "files", "left_staged", "ok", "repo"]);
  });

  test("a new file, a new directory and a deletion are committed", async () => {
    using dir = tempDir("commitown-new");
    const repo = await repoIn(dir);
    mkdirSync(join(repo, "fresh"));
    writeFileSync(join(repo, "fresh", "a.txt"), "a\n");
    writeFileSync(join(repo, "fresh", "b.txt"), "b\n");
    writeFileSync(join(repo, "stray.txt"), "not named\n");
    rmSync(join(repo, "old.txt"));
    const r = await commitOwn(repo, ["-m", "new and gone", "--", "fresh", "old.txt"]);
    expect(r.exitCode).toBe(0);
    expect(await filesInHead(repo)).toEqual(["fresh/a.txt", "fresh/b.txt", "old.txt"]);
    expect(await git(repo, "status", "--short")).toBe("?? stray.txt");
  });

  test("a path given from a subdirectory resolves against the repo", async () => {
    using dir = tempDir("commitown-sub");
    const repo = await repoIn(dir);
    mkdirSync(join(repo, "sub"));
    writeFileSync(join(repo, "sub", "deep.txt"), "x\n");
    const r = await commitOwn(join(repo, "sub"), ["-m", "deep", "--", "deep.txt"]);
    expect(r.exitCode).toBe(0);
    expect(await filesInHead(repo)).toEqual(["sub/deep.txt"]);
  });

  test("an ignored file needs --force", async () => {
    using dir = tempDir("commitown-force");
    const repo = await repoIn(dir);
    writeFileSync(join(repo, ".gitignore"), "kept.log\n");
    await git(repo, "add", ".gitignore");
    await git(repo, "commit", "-q", "-m", "ignore");
    writeFileSync(join(repo, "kept.log"), "evidence\n");
    expect((await commitOwn(repo, ["-m", "no", "--", "kept.log"])).exitCode).toBe(3);
    const r = await commitOwn(repo, ["-m", "yes", "--force", "--", "kept.log"]);
    expect(r.exitCode).toBe(0);
    expect(await filesInHead(repo)).toEqual(["kept.log"]);
  });

  test("the first commit of a repository works", async () => {
    using dir = tempDir("commitown-unborn");
    const repo = realpathSync(dir.mkdir("fresh"));
    await git(repo, "init", "-q");
    writeFileSync(join(repo, "a.txt"), "a\n");
    writeFileSync(join(repo, "b.txt"), "b\n");
    const r = await commitOwn(repo, ["-m", "root", "--", "a.txt"]);
    expect(r.exitCode).toBe(0);
    expect(await git(repo, "ls-tree", "--name-only", "HEAD")).toBe("a.txt");
  });
});

describe("refusals", () => {
  test("nothing to commit is exit 3 and leaves no intent-to-add mark", async () => {
    using dir = tempDir("commitown-nothing");
    const repo = await repoIn(dir);
    const r = await commitOwn(repo, ["-m", "x", "--", "mine.txt"]);
    expect(r.exitCode).toBe(3);
    expect(r.body.ok).toBe(false);
    expect(await git(repo, "status", "--short")).toBe("");
  });

  test("paths in two repositories are refused", async () => {
    using dir = tempDir("commitown-two");
    const a = await repoIn(dir, "a");
    const b = await repoIn(dir, "b");
    writeFileSync(join(a, "mine.txt"), "two\n");
    writeFileSync(join(b, "mine.txt"), "two\n");
    const r = await commitOwn(a, ["-m", "x", "--", join(a, "mine.txt"), join(b, "mine.txt")]);
    expect(r.exitCode).toBe(2);
    expect(r.body.error).toContain("2 repositories");
  });

  test("a path outside any repository is refused", async () => {
    using dir = tempDir("commitown-outside");
    writeFileSync(dir.join("loose.txt"), "x\n");
    const r = await commitOwn(dir.path, ["-m", "x", "--", "loose.txt"]);
    expect(r.exitCode).toBe(2);
  });

  test("a file staged as removed but still on disk is refused without --staged", async () => {
    using dir = tempDir("commitown-removed");
    const repo = await repoIn(dir);
    await git(repo, "rm", "-q", "--cached", "old.txt");
    const r = await commitOwn(repo, ["-m", "x", "--", "old.txt"]);
    expect(r.exitCode).toBe(2);
    expect(r.body.error).toContain("staged as removed");
    const s = await commitOwn(repo, ["-m", "untrack", "--staged", "--", "old.txt"]);
    expect(s.exitCode).toBe(0);
    expect(await filesInHead(repo)).toEqual(["old.txt"]);
    expect(await git(repo, "ls-files")).not.toContain("old.txt");
  });
});

describe("--staged", () => {
  test("commits the index entry, leaves later lines on disk and other staged files alone", async () => {
    using dir = tempDir("commitown-staged");
    const repo = await repoIn(dir);
    writeFileSync(join(repo, "mine.txt"), "staged\n");
    await git(repo, "add", "mine.txt");
    writeFileSync(join(repo, "mine.txt"), "staged\nlater line\n");
    writeFileSync(join(repo, "theirs.txt"), "theirs\n");
    await git(repo, "add", "theirs.txt");

    const r = await commitOwn(repo, ["-m", "staged part", "--staged", "--", "mine.txt"]);
    expect(r.exitCode).toBe(0);
    expect(await git(repo, "show", "HEAD:mine.txt")).toBe("staged");
    expect(await filesInHead(repo)).toEqual(["mine.txt"]);
    expect(await git(repo, "diff", "--cached", "--name-only")).toBe("theirs.txt");
    expect(await git(repo, "diff", "--name-only")).toBe("mine.txt");
  });
});
