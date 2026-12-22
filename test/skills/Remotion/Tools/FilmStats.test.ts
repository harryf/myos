/**
 * FilmStats measures a rendered film: length, how often the picture changes,
 * motion, brightness and loudness. With ffmpeg present the test renders two
 * short clips (one still and silent, one that cuts and has sound) and asserts
 * the numbers tell them apart, which is the only proof the measure is not
 * returning the same row for everything.
 */

import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";

import { bunExe, gate, haveBin, repoPath, run, tempDir } from "../../../harness.ts";

const TOOL = "payload/skills/Remotion/Tools/FilmStats.ts";
const { countBeats } = await import(repoPath(TOOL));

const noFfmpeg = gate("Remotion FilmStats (real measurement)", haveBin("ffmpeg") && haveBin("ffprobe"), "ffmpeg or ffprobe not on PATH (brew install ffmpeg)");

describe("counting beats", () => {
  test("a change within four frames of the last one is the same beat", () => {
    const quiet = Array(30).fill(0.01);
    expect(countBeats(quiet)).toBe(0);
    const scores = [...quiet];
    scores[5] = 0.5; scores[6] = 0.4; scores[8] = 0.2; // one slam, still settling
    scores[20] = 0.1;
    expect(countBeats(scores)).toBe(2);
    expect(countBeats(scores, 0.3)).toBe(1);
  });
});

describe("arguments", () => {
  test("--help exits 0 and names the columns' flags", async () => {
    const r = await run([bunExe(), repoPath(TOOL), "--help"]);
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("FilmStats.ts <film.mp4> [more.mp4 ...] [--json] [--sheet]");
  });

  test("no film is exit 2; a film that is not there is exit 1 and says which", async () => {
    expect((await run([bunExe(), repoPath(TOOL)])).exitCode).toBe(2);
    const r = await run([bunExe(), repoPath(TOOL), "/nonexistent/film.mp4"]);
    expect(r.exitCode).toBe(1);
    // without ffmpeg the tool stops one step earlier and says so (the CI runner has none)
    expect(r.stderr).toContain(noFfmpeg ? "ffmpeg and ffprobe must be on PATH" : "no such file: /nonexistent/film.mp4");
  });
});

describe.skipIf(noFfmpeg)("with ffmpeg present", () => {
  const render = (args: string[]) => run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...args]);

  test("a still silent clip and a cutting clip with sound measure differently", async () => {
    using dir = tempDir("filmstats");
    const still = dir.join("still.mp4");
    const cutting = dir.join("cutting.mp4");
    // 4 s of one grey frame, no sound.
    expect((await render(["-f", "lavfi", "-i", "color=c=gray:s=320x240:r=10:d=4", "-pix_fmt", "yuv420p", still])).exitCode).toBe(0);
    // 4 s: black, white, black, white (three hard cuts), with a tone.
    expect((await render([
      "-f", "lavfi", "-i", "color=c=black:s=320x240:r=10:d=1", "-f", "lavfi", "-i", "color=c=white:s=320x240:r=10:d=1",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=4",
      "-filter_complex", "[0:v][1:v][0:v][1:v]concat=n=4:v=1:a=0[v]", "-map", "[v]", "-map", "2:a", "-pix_fmt", "yuv420p", "-shortest", cutting,
    ])).exitCode).toBe(0);

    const r = await run([bunExe(), repoPath(TOOL), still, cutting, "--json"]);
    expect(r.exitCode).toBe(0);
    const [a, b] = r.stdout.trim().split("\n").map((l) => JSON.parse(l));
    expect(a.file).toBe("still.mp4");
    expect(a.durationS).toBeCloseTo(4, 0);
    expect(a.cuts).toBe(0);
    expect(a.beatsPer10s).toBe(0);
    expect(a.hasAudio).toBe(false);
    expect(a.lufs).toBeNull();
    expect(a.lumaMax - a.lumaMin).toBeLessThan(5);

    expect(b.cuts).toBe(3);
    expect(b.beatsPer10s).toBeGreaterThan(5);
    expect(b.motion).toBeGreaterThan(a.motion);
    expect(b.hasAudio).toBe(true);
    expect(b.lufs).toBeLessThan(0);
    expect(b.lumaMax - b.lumaMin).toBeGreaterThan(150);
  });

  test("the table has one header row and one row a film; --sheet writes the contact sheet beside it", async () => {
    using dir = tempDir("filmstats-sheet");
    const film = dir.join("clip.mp4");
    expect((await render(["-f", "lavfi", "-i", "testsrc=s=320x240:r=10:d=3", "-pix_fmt", "yuv420p", film])).exitCode).toBe(0);
    const r = await run([bunExe(), repoPath(TOOL), film, "--sheet"]);
    expect(r.exitCode).toBe(0);
    const lines = r.stdout.trim().split("\n");
    expect(lines.length).toBe(2);
    expect(lines[0]!.split("\t")).toEqual(["file", "durationS", "beatsPer10s", "meanBeatS", "motion", "ink", "cuts", "lumaMin", "lumaMax", "hasAudio", "lufs"]);
    expect(lines[1]!.split("\t")[0]).toBe("clip.mp4");
    expect(r.stderr).toContain("clip-sheet.png");
    expect(existsSync(dir.join("clip-sheet.png"))).toBe(true);
  });
});
