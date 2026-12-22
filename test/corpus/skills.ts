/**
 * test/corpus/skills.ts: Skill tools (payload/skills/<Skill>/Tools/*.ts). Owner: skills work.
 * Aggregated by test/corpus.ts; TestCoverageCheck reads the union.
 */
import type { ToolRow } from "./types.ts";

export const ROWS: ToolRow[] = [
  {
    source: "payload/skills/ContextSearch/Tools/ContextSearch.ts",
    test: "test/skills/ContextSearch/Tools/ContextSearch.test.ts",
    kind: "static",
    note: "searches a sandbox HOME's work registry, ISAs and transcripts. The rg-backed sources are exercised when rg is on PATH and come back empty (not failing) without it.",
  },
  {
    source: "payload/skills/Interceptor/Tools/FrameScrub.ts",
    test: "test/skills/Interceptor/Tools/FrameScrub.test.ts",
    kind: "gated",
    needs: ["bin:ffmpeg"],
    note: "extracts frames from a screen recording.",
  },
  {
    source: "payload/skills/Interceptor/Tools/LocalPage.ts",
    test: "test/skills/Interceptor/Tools/LocalPage.test.ts",
    kind: "static",
    note: "a library Viewport.ts imports. Stands in for the LifeOS 10.0.311.1 file of the same name with its loopback server cut; the test asserts nothing is served.",
  },
  {
    source: "payload/skills/Interceptor/Tools/PngStats.ts",
    test: "test/skills/Interceptor/Tools/PngStats.test.ts",
    kind: "static",
    note: "a library Viewport.ts imports, lifted from LifeOS 10.0.311.1. PNGs are built in the test (test/fixtures/viewport/png.ts).",
  },
  {
    source: "payload/skills/Interceptor/Tools/VerifyImageProbe.ts",
    test: "test/skills/Interceptor/Tools/VerifyImageProbe.test.ts",
    kind: "gated",
    needs: ["bin:magick"],
    note: "the blank-frame degeneracy probe. With magick present the test builds a blank and a textured image and asserts the classification both ways.",
  },
  {
    source: "payload/skills/Interceptor/Tools/Viewport.ts",
    test: "test/skills/Interceptor/Tools/Viewport.test.ts",
    kind: "gated",
    needs: ["bin:interceptor"],
    note: "lifted from LifeOS 10.0.311.1. Pure parts and the command line are tested directly; the whole run goes against a stand-in interceptor on PATH (test/fixtures/viewport/interceptor-stub.ts). The live run in a real browser is always skipped, with the reason printed: it needs the extension connected in the pinned test profile.",
  },
  {
    source: "payload/skills/MyTokens/Tools/TokenLog.ts",
    test: "test/skills/MyTokens/Tools/TokenLog.test.ts",
    kind: "static",
    note: "transcripts in, aggregates out, from fixtures; the CLI runs against a fixture store in a sandbox HOME. rtk is suppressed with MYOS_TOKENLOG_NO_RTK.",
  },
  {
    source: "payload/skills/Remotion/Tools/FilmStats.ts",
    test: "test/skills/Remotion/Tools/FilmStats.test.ts",
    kind: "gated",
    needs: ["bin:ffmpeg", "bin:ffprobe"],
    note: "lifted from LifeOS 10.0.311.1 (skills/HyperFrames). With ffmpeg present the test renders a still clip and a cutting clip and asserts the numbers tell them apart.",
  },
  {
    source: "payload/skills/Scheduler/Tools/Scheduler.ts",
    test: "test/skills/Scheduler/Tools/Scheduler.test.ts",
    kind: "static",
    note: "plists are written into a sandbox HOME's Library/LaunchAgents; launchctl and myos are stubs on a sparse PATH, so the real launchctl is never reached.",
  },
  {
    source: "payload/skills/Trim/Tools/Coverage.ts",
    test: "test/skills/Trim/Tools/Coverage.test.ts",
    kind: "static",
    note: "lifted from LifeOS 10.0.311.1. Asserts both ways: a lossy replacement is caught and a faithful one passes.",
  },
  { source: "payload/skills/Writing/Tools/StyleCheck.ts", test: "test/skills/Writing/Tools/StyleCheck.test.ts", kind: "static" },
];
