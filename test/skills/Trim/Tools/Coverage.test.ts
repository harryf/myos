/**
 * Coverage is the mechanical half of Trim's safety gate. What matters: a
 * replacement that drops a path, a flag, a name or a never/always is caught,
 * one that keeps them all passes, and a relocated excerpt must sit in its new
 * home unchanged.
 */

import { describe, expect, test } from "bun:test";

import { bunExe, repoPath, run, tempDir } from "../../../harness.ts";

const TOOL = "payload/skills/Trim/Tools/Coverage.ts";
const { tokens, missing, verbatim } = await import(repoPath(TOOL));

const ORIGINAL = [
  "Never run `claude` as a subprocess inline; the CLAUDECODE variable blocks nested sessions.",
  "Publish with ~/bin/publish <file> --private and check MYOS/RULES/Verification.md first.",
  "Always ask Harry before a push; StyleCheck.ts must exit 0.",
].join("\n");

describe("tokens", () => {
  test("backtick spans, paths, file names, caps names, flags, CamelCase, names and directives are all found", () => {
    const t = tokens(ORIGINAL);
    for (const want of ["claude", "CLAUDECODE", "~/bin/publish", "--private", "MYOS/RULES/Verification.md", "Verification.md", "StyleCheck.ts", "StyleCheck", "Harry", "never", "always", "must"]) expect(t).toContain(want);
  });
});

describe("missing", () => {
  test("a tighter wording that keeps everything passes", () => {
    const tight = "Never run `claude` inline (CLAUDECODE blocks it). Publish: ~/bin/publish <file> --private, after MYOS/RULES/Verification.md. Always ask Harry before a push; StyleCheck.ts must exit 0.";
    expect(missing(ORIGINAL, tight)).toEqual([]);
  });

  test("a dropped flag, path, name or directive is named", () => {
    const lossy = "Do not run `claude` inline (CLAUDECODE blocks it). Publish with ~/bin/publish <file>, after the verification rules. Ask before a push; StyleCheck.ts must exit 0.";
    const lost = missing(ORIGINAL, lossy);
    for (const want of ["--private", "MYOS/RULES/Verification.md", "Harry", "never", "always"]) expect(lost).toContain(want);
    expect(lost).not.toContain("CLAUDECODE");
    expect(lost).not.toContain("must");
  });

  test("a directive survives a change of case, a name does not", () => {
    expect(missing("Never push.", "never push.")).toEqual([]);
    expect(missing("Ask Harry first.", "Ask harry first.")).toEqual(["Harry"]);
  });
});

describe("verbatim", () => {
  test("an excerpt must sit in the reference unchanged, trailing spaces aside", () => {
    expect(verbatim("line one  \nline two", "# Head\n\nline one\nline two   \n\nmore")).toBe(true);
    expect(verbatim("line one\nline 2", "line one\nline two")).toBe(false);
  });
});

describe("the command line", () => {
  test("exit 0 with everything kept, exit 1 naming what was lost", async () => {
    using dir = tempDir("trim-coverage", { "a.md": ORIGINAL, "same.md": ORIGINAL + "\nextra", "lossy.md": "Publish with ~/bin/publish." });
    const ok = await run([bunExe(), repoPath(TOOL), dir.join("a.md"), dir.join("same.md")]);
    expect(ok.exitCode).toBe(0);
    expect(JSON.parse(ok.stdout)).toMatchObject({ mode: "coverage", ok: true, missing: [] });
    const lost = await run([bunExe(), repoPath(TOOL), dir.join("a.md"), dir.join("lossy.md")]);
    expect(lost.exitCode).toBe(1);
    const body = JSON.parse(lost.stdout);
    expect(body.ok).toBe(false);
    expect(body.missing).toContain("--private");
    expect(body.checked).toBeGreaterThan(body.missing.length);
  });

  test("--verbatim checks a relocated excerpt", async () => {
    using dir = tempDir("trim-verbatim", { "excerpt.md": "moved text", "ref.md": "intro\nmoved text\n", "other.md": "intro\nmoved words\n" });
    expect((await run([bunExe(), repoPath(TOOL), "--verbatim", dir.join("excerpt.md"), dir.join("ref.md")])).exitCode).toBe(0);
    const bad = await run([bunExe(), repoPath(TOOL), "--verbatim", dir.join("excerpt.md"), dir.join("other.md")]);
    expect(bad.exitCode).toBe(1);
    expect(JSON.parse(bad.stdout)).toEqual({ mode: "verbatim", ok: false });
  });

  test("--help exits 0; a wrong count of files or an unreadable one exits 2", async () => {
    const help = await run([bunExe(), repoPath(TOOL), "--help"]);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("Coverage.ts <original> <replacement>");
    expect((await run([bunExe(), repoPath(TOOL), "only-one.md"])).exitCode).toBe(2);
    expect((await run([bunExe(), repoPath(TOOL), "/nonexistent/a.md", "/nonexistent/b.md"])).exitCode).toBe(2);
  });
});
