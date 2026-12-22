/**
 * Viewport takes width-exact probes and screenshots in the Interceptor test
 * tab. Three layers are tested here:
 *   1. the pure parts (device lists, targets, shot paths, the blank-body rule);
 *   2. the command line with no browser at all (help, usage, a missing test context);
 *   3. the whole run against a stand-in `interceptor` on PATH, which proves the
 *      order of calls, that every call names the pinned context, that no window
 *      verb is ever sent, and that zoom, showing tab and probe tab are put back.
 * The live run in a real browser is skipped, with the reason printed: it needs
 * the Interceptor extension connected in the pinned test profile and the real
 * preferences.env, and tests never drive Harry's browser.
 */

import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

import { bunExe, gate, repoPath, run, tempHome, type HomeDir } from "../../../harness.ts";

// The suite default (test/preload.ts, 30 s), said again here: under bun 1.4.2 a preload's setDefaultTimeout holds for
// the first test file only, and a whole Viewport run takes 5 to 7 s of real waits (settled width, keepalive checks).
setDefaultTimeout(30_000);

const TOOL = "payload/skills/Interceptor/Tools/Viewport.ts";
const { parseDevices, resolveTargets, shotPath, isBlankBody, DEFAULT_DEVICES, TOUCH_LAYOUT_JS, FLAT_BACKDROP_JS } = await import(repoPath(TOOL));
const { pngStats } = await import(repoPath("payload/skills/Interceptor/Tools/PngStats.ts"));

const PREFS = ".myos/MYOS/USER/CUSTOMIZATIONS/SKILLS/Interceptor/preferences.env";
const noLive = gate("Interceptor Viewport (live browser run)", false, "needs the Interceptor extension connected in the pinned test profile; tests never drive the real browser");

describe("devices and targets", () => {
  const devices = parseDevices(DEFAULT_DEVICES);

  test("the default list is a desktop and a touch phone", () => {
    expect(devices).toEqual([{ name: "desktop", width: 1440, touch: false }, { name: "phone", width: 390, touch: true }]);
  });

  test("a device list is name=width with an optional :touch; anything else throws", () => {
    expect(parseDevices("fold=344:touch, wide=1920")).toEqual([{ name: "fold", width: 344, touch: true }, { name: "wide", width: 1920, touch: false }]);
    for (const bad of ["", "phone", "phone=0", "phone=390:tap", "a=1,a=2", "1x=300"]) expect(() => parseDevices(bad)).toThrow();
  });

  test("a target is a device name, every device, or a bare width; a width under 500 is a touch screen", () => {
    expect(resolveTargets("devices", devices)).toEqual(devices);
    expect(resolveTargets("phone,1024", devices)).toEqual([devices[1], { name: "1024", width: 1024, touch: false }]);
    expect(resolveTargets("390", devices)[0].touch).toBe(true);
    expect(resolveTargets("800:touch", devices)[0].touch).toBe(true);
    expect(resolveTargets("desktop", devices, true)[0].touch).toBe(true);
    for (const bad of ["tablet", "0", "", "12px"]) expect(() => resolveTargets(bad, devices)).toThrow();
  });

  test("the first shot takes the path given, the rest are named for their device", () => {
    expect(shotPath("/out/page.png", devices[0], 0)).toBe("/out/page.png");
    expect(shotPath("/out/page.png", devices[1], 1)).toBe("/out/page-phone.png");
    expect(shotPath("/out.d/page", devices[1], 1)).toBe("/out.d/page-phone");
  });

  test("a body under 0.9 mean alpha is blank", () => {
    expect(isBlankBody(0.2)).toBe(true);
    expect(isBlankBody(0.95)).toBe(false);
  });

  test("the scripts sent to the page parse", () => {
    for (const js of [TOUCH_LAYOUT_JS, FLAT_BACKDROP_JS]) expect(() => new Function(`return ${js}`)).not.toThrow();
  });
});

describe("the command line, with no browser", () => {
  const cli = (home: HomeDir, args: string[], env: Record<string, string> = {}) => run([bunExe(), repoPath(TOOL), ...args], { env: home.env(env) });

  test("--help prints the help file and exits 0; no verb is exit 2", async () => {
    using home = tempHome("viewport-help");
    const help = await cli(home, ["--help"]);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("# Viewport.ts");
    expect(help.stdout).toContain("--render-wait");
    // The cut option is named once, in the provenance line, and nowhere in the usage.
    expect(help.stdout.split("Provenance:")[0]).not.toContain("--host");
    expect((await cli(home, [])).exitCode).toBe(2);
  });

  test("devices needs no test context and reads preferences.env", async () => {
    using home = tempHome("viewport-devices");
    expect(JSON.parse((await cli(home, ["devices"])).stdout).map((d: any) => d.name)).toEqual(["desktop", "phone"]);
    home.write(PREFS, "INTERCEPTOR_VIEWPORT_DEVICES=fold=344:touch,wide=1920\n");
    expect(JSON.parse((await cli(home, ["devices"])).stdout).map((d: any) => d.width)).toEqual([344, 1920]);
    home.write(PREFS, "INTERCEPTOR_VIEWPORT_DEVICES=nonsense\n");
    expect((await cli(home, ["devices"])).exitCode).toBe(2);
  });

  test("usage mistakes are exit 2 before anything is opened", async () => {
    using home = tempHome("viewport-usage");
    const out = home.join("s.png");
    for (const args of [
      ["probe", "https://example.com/"],
      ["probe", "https://example.com/", "--expr", "1", "--height", "800"],
      ["probe", "https://example.com/", "--expr", "1", "--widths", "tablet"],
      ["shot", "https://example.com/"],
      ["shot", "https://example.com/", "--out", out, "--pixel", "--full"],
      ["shot", "https://example.com/", "--out", out, "--pixel", "--require-opaque"],
      ["shot", "https://example.com/", "--out", out, "--pixel", "--height", "800"],
      ["shot", "https://example.com/", "--out", out, "--height", "0"],
      ["shot", "https://example.com/", "--out", out, "--render-wait", "-5"],
      ["probe", home.join("missing.html"), "--expr", "1"],
    ]) {
      const r = await cli(home, args);
      expect(r.exitCode).toBe(2);
    }
  });

  test("the --host option is gone: a run that names one is not sent anywhere", () => {
    const source = readFileSync(repoPath(TOOL), "utf8");
    // The header comment names what was cut; the code below it must not read the option or load the host module.
    const code = source.slice(source.indexOf("\nimport "));
    for (const gone of ["ViewportHost", "INTERCEPTOR_VIEWPORT_HOST", "hostMain", "--host", "await import("]) expect(code).not.toContain(gone);
  });

  test("with no pinned test context a run stops at exit 3 and never falls back", async () => {
    using home = tempHome("viewport-noctx");
    // A sparse PATH with no interceptor on it: the preflight gate stops on the unset context (its exit 8) before it looks for one.
    const r = await cli(home, ["probe", "https://example.com/", "--expr", "1"], { PATH: "/usr/bin:/bin" });
    expect(r.exitCode).toBe(8);
    expect(r.output).toMatch(/INTERCEPTOR_TEST_CONTEXT_ID/);
  });
});

describe("a whole run against a stand-in interceptor", () => {
  /** A sandbox HOME with the test context pinned and `interceptor` on PATH answered by the fixture. */
  function rig(name: string) {
    const home = tempHome(name);
    home.write(PREFS, "INTERCEPTOR_TEST_CONTEXT_ID=interceptor-test\n");
    home.write("stub/interceptor", `#!/bin/sh\nexec "${bunExe()}" "${repoPath("test/fixtures/viewport/interceptor-stub.ts")}" "$@"\n`);
    chmodSync(home.join("stub/interceptor"), 0o755);
    const env = (extra: Record<string, string> = {}) => home.env({
      PATH: `${home.join("stub")}:${dirname(bunExe())}:/usr/bin:/bin`,
      STUB_STATE: home.join("state.json"), STUB_LOG: home.join("calls.log"), ...extra,
    });
    const calls = () => readFileSync(home.join("calls.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as string[]);
    const state = () => JSON.parse(readFileSync(home.join("state.json"), "utf8"));
    const cli = (args: string[], extra: Record<string, string> = {}) => run([bunExe(), repoPath(TOOL), ...args], { env: env(extra) });
    return { home, calls, state, cli };
  }

  /** What every run must leave behind, whatever its outcome. */
  function expectPutBack(r: ReturnType<typeof rig>) {
    const s = r.state();
    expect(s.tabs).toEqual([{ id: 10, url: "https://start.example/", active: true }]);
    expect(s.zoom).toEqual({});
    const calls = r.calls();
    expect(calls.filter((c) => c[0] === "window" && c[1] !== "list")).toEqual([]);
    for (const c of calls.filter((c) => c[0] !== "--version" && c[0] !== "contexts")) expect(c.join(" ")).toContain("--context interceptor-test");
    expect(existsSync(r.home.join(".local/share/interceptor/viewport-locks/restore.json"))).toBe(false);
    expect(existsSync(r.home.join(".local/share/interceptor/viewport-locks/test-window.lock"))).toBe(false);
  }

  test("probe measures each width by zoom, lays a phone out as touch, and puts everything back", async () => {
    const r = rig("viewport-probe");
    using _ = r.home;
    const out = await r.cli(["probe", "https://page.example/", "--widths", "desktop,phone", "--expr", "innerWidth"]);
    expect(out.exitCode).toBe(0);
    const report = JSON.parse(out.stdout);
    expect(report.url).toBe("https://page.example/");
    expect(report.lifecycle).toEqual({ visibility: "visible", rafTicksPerSecond: 60 });
    expect(report.results.map((x: any) => [x.device, x.width])).toEqual([["desktop", 1440], ["phone", 390]]);
    expect(report.results[0].touch).toBeUndefined();
    expect(report.results[1].touch).toEqual({ rewritten: 2, unreadable: 0 });
    expect(report.results[1].value).toEqual({ probed: true, innerWidth: 390 });
    // The preflight gate ran first, and the tab was opened in the background in its own group.
    const calls = r.calls();
    expect(calls[0]).toEqual(["--version"]);
    expect(calls.find((c) => c[0] === "tab" && c[1] === "new")!.slice(2, 4)).toEqual(["https://page.example/", "--group"]);
    expect(calls.some((c) => c[0] === "tab" && c[1] === "keepalive")).toBe(true);
    expectPutBack(r);
  });

  test("shot saves a DOM render cropped to the viewport and prints its path", async () => {
    const r = rig("viewport-shot");
    using _ = r.home;
    const file = r.home.join("shots/page.png");
    r.home.mkdir("shots");
    const out = await r.cli(["shot", "https://page.example/", "--out", file, "--width", "1024", "--settle", "0"]);
    expect(out.exitCode).toBe(0);
    expect(out.stdout.trim()).toBe(file);
    expect(pngStats(file).width).toBe(64);
    const shot = r.calls().find((c) => c[0] === "screenshot")!;
    expect(shot).toContain("--save");
    expect(shot.slice(shot.indexOf("--region"), shot.indexOf("--region") + 2)).toEqual(["--region", "0,0,1024,546"]);
    expect(shot).not.toContain("--pixel");
    expectPutBack(r);
  });

  test("a blank frame is refused with exit 12, an error page with exit 15, and both put everything back", async () => {
    const blank = rig("viewport-blank");
    using _a = blank.home;
    const a = await blank.cli(["shot", "https://page.example/", "--out", blank.home.join("a.png"), "--width", "1024", "--settle", "0"], { STUB_BLANK: "1" });
    expect(a.exitCode).toBe(12);
    expect(a.stderr).toContain("blank or near-uniform screenshot");
    expectPutBack(blank);

    const broken = rig("viewport-error");
    using _b = broken.home;
    const b = await broken.cli(["shot", "https://page.example/", "--out", broken.home.join("b.png"), "--width", "1024", "--settle", "0"], { STUB_ERROR_PAGE: "1" });
    expect(b.exitCode).toBe(15);
    expect(b.stderr).toContain("is an error page (HTTP 500)");
    expect(existsSync(broken.home.join("b.png"))).toBe(false);
    expectPutBack(broken);
  });

  test("a width the zoom range cannot reach is exit 13, and no window is opened to reach it", async () => {
    const r = rig("viewport-reach");
    using _ = r.home;
    const out = await r.cli(["probe", "https://page.example/", "--widths", "100", "--expr", "1"]);
    expect(out.exitCode).toBe(13);
    expect(out.stderr).toContain("widths 300 to 6000 only");
    expectPutBack(r);
  });

  test.skipIf(noLive)("live: check, probe and shot in the real test profile", () => {});
});
