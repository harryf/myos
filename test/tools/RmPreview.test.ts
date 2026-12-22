/**
 * RmPreview says what a recursive or forced rm would remove. What matters: it
 * counts the right files, never follows a link, never expands a shell variable,
 * and removes nothing.
 */

import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { bunExe, repoPath, run, tempDir } from "../harness.ts";

const TOOL = "payload/MYOS/TOOLS/RmPreview.ts";
const { words, rmArgs, preview, noticeLine } = await import(repoPath(TOOL));

/** dist/ with 3 files (one nested), build/ with 1, app.log, outside/ with 5 files and a link to it inside dist/. */
function tree() {
  const dir = tempDir("rmpreview");
  const root = realpathSync(dir.path);
  for (const f of ["dist/a.js", "dist/b.js", "dist/sub/c.js", "build/x.o", "app.log", "one.tmp", "two.tmp"]) {
    mkdirSync(join(root, f, ".."), { recursive: true });
    writeFileSync(join(root, f), "x");
  }
  mkdirSync(join(root, "outside"));
  for (let i = 0; i < 5; i++) writeFileSync(join(root, "outside", `f${i}`), "x");
  symlinkSync(join(root, "outside"), join(root, "dist", "link"));
  return { dir, root };
}

describe("reading the command", () => {
  test("words honours quotes and backslashes", () => {
    expect(words(`rm -rf "my dir" 'a b' c\\ d ""`)).toEqual(["rm", "-rf", "my dir", "a b", "c d", ""]);
  });

  test("only an rm with a recursive or force flag counts", () => {
    expect(rmArgs("rm notes.txt")).toBeNull();
    expect(rmArgs("ls -la && echo rm -rf x")).toBeNull();
    expect(rmArgs("rm -rf dist build")).toEqual(["dist", "build"]);
    expect(rmArgs("cd x && sudo rm --recursive -- -odd")).toEqual(["-odd"]);
    expect(rmArgs("FOO=1 /bin/rm -f a.log; rm -r b")).toEqual(["a.log", "b"]);
  });
});

describe("the preview", () => {
  test("counts files under each target and never follows a link", () => {
    const { dir, root } = tree();
    using _ = dir;
    const p = preview("rm -rf dist app.log gone", root);
    expect(p.isRm).toBe(true);
    const by = Object.fromEntries(p.targets.map((t: any) => [t.arg, t]));
    // a.js, b.js, sub/c.js and the link itself: the five files behind the link are not counted.
    expect(by.dist.kind).toBe("dir");
    expect(by.dist.files).toBe(4);
    expect(by["app.log"].files).toBe(1);
    expect(by.gone.kind).toBe("missing");
    expect(p.total).toBe(5);
    expect(noticeLine(p, root)).toBe("rm preview: removes 5 files: dist/ (4), app.log; not found: gone");
  });

  test("a link named directly is one entry", () => {
    const { dir, root } = tree();
    using _ = dir;
    const p = preview("rm -rf dist/link", root);
    expect(p.targets[0].kind).toBe("link");
    expect(p.total).toBe(1);
  });

  test("globs are expanded, shell variables are not", () => {
    const { dir, root } = tree();
    using _ = dir;
    const p = preview("rm -f *.tmp $HOME/x `pwd`", root);
    expect(p.targets.map((t: any) => t.path).sort()).toEqual([join(root, "one.tmp"), join(root, "two.tmp")]);
    expect(p.unexpanded).toEqual(["$HOME/x", "`pwd`"]);
    expect(noticeLine(p, root)).toContain("can't preview $HOME/x");
  });

  test("a tilde is read against the home it is given", () => {
    const { dir, root } = tree();
    using _ = dir;
    const p = preview("rm -rf ~/dist", "/", root);
    expect(p.targets[0].path).toBe(join(root, "dist"));
    expect(p.targets[0].files).toBe(4);
  });

  test("a command with no forced rm has no line", () => {
    const p = preview("ls", "/");
    expect(p.isRm).toBe(false);
    expect(noticeLine(p, "/")).toBeNull();
  });
});

describe("the command line", () => {
  test("prints the line, or JSON with --json, and removes nothing", async () => {
    const { dir, root } = tree();
    using _ = dir;
    const before = readdirSync(root, { recursive: true }).length;
    const plain = await run([bunExe(), repoPath(TOOL), root], { stdin: "rm -rf dist build" });
    expect(plain.exitCode).toBe(0);
    expect(plain.stdout.trim()).toBe("rm preview: removes 5 files: dist/ (4), build/ (1)");
    const json = await run([bunExe(), repoPath(TOOL), root, "--json"], { stdin: "rm -rf dist build" });
    const body = JSON.parse(json.stdout);
    expect(body.total).toBe(5);
    expect(body.line).toBe(plain.stdout.trim());
    expect(readdirSync(root, { recursive: true }).length).toBe(before);
    expect(existsSync(join(root, "dist", "a.js"))).toBe(true);
  });

  test("a command that is no forced rm says so", async () => {
    const r = await run([bunExe(), repoPath(TOOL), "/"], { stdin: "ls -la" });
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("not a recursive or forced rm");
  });

  test("--help exits 0 and names the usage", async () => {
    const r = await run([bunExe(), repoPath(TOOL), "--help"]);
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("RmPreview.ts [<cwd>] [--json]");
  });
});
