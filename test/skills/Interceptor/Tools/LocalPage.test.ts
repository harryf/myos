/**
 * LocalPage turns what Viewport was given into the address the test tab loads.
 * What matters: a web address passes through untouched, a local path becomes a
 * file: address of a file that exists, and nothing is served or started.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { repoPath, tempDir } from "../../../harness.ts";

const TOOL = "payload/skills/Interceptor/Tools/LocalPage.ts";
const { localPage, FILE_ACCESS_HINT } = await import(repoPath(TOOL));

describe("addresses", () => {
  test("a web address passes through", () => {
    for (const url of ["https://example.com/a?b=1#c", "http://127.0.0.1:4949/", "about:blank"]) expect(localPage(url)).toEqual({ url, local: false });
  });

  test("a path or a file: address becomes the real file's address, query and fragment kept", () => {
    using dir = tempDir("localpage", { "site/index.html": "<p>hi</p>" });
    const real = realpathSync(dir.join("site/index.html"));
    const want = pathToFileURL(real).href;
    expect(localPage(dir.join("site/index.html"))).toEqual({ url: want, local: true, path: real });
    expect(localPage(`file://${dir.join("site/index.html")}?v=2#top`)).toEqual({ url: `${want}?v=2#top`, local: true, path: real });
    expect(localPage("./index.html", dir.join("site"))).toEqual({ url: want, local: true, path: real });
  });

  test("a tilde is read against the home it is given", () => {
    using dir = tempDir("localpage-home", { "page.html": "x" });
    expect(localPage("~/page.html", "/", dir.path).path).toBe(realpathSync(dir.join("page.html")));
  });

  test("a missing file or a folder is an error, said plainly", () => {
    using dir = tempDir("localpage-missing");
    expect(() => localPage(dir.join("nope.html"))).toThrow(/no such file/);
    expect(() => localPage(dir.path + "/")).toThrow(/is not a file/);
  });
});

describe("what it is not", () => {
  test("it serves nothing and starts nothing", () => {
    const source = readFileSync(repoPath(TOOL), "utf8");
    for (const banned of ["serve(", "listen(", "spawn", "createServer"]) expect(source).not.toContain(banned);
  });

  test("the hint names the switch that lets the test tab open a file", () => {
    expect(FILE_ACCESS_HINT).toContain("Allow access to file URLs");
  });
});
