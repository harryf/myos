/**
 * PngStats is what tells a real screenshot from a blank one. What matters: a
 * flat image reads as zero spread and a busy one does not, the alpha band is
 * read from the rows asked for, and a file it could misread throws.
 */

import { describe, expect, test } from "bun:test";

import { repoPath, tempDir } from "../../../harness.ts";
import { makePng } from "../../../fixtures/viewport/png.ts";

const { pngStats } = await import(repoPath("payload/skills/Interceptor/Tools/PngStats.ts"));

describe("spread", () => {
  test("a flat image has none; a checkerboard has plenty", () => {
    const flat = pngStats(makePng(40, 30, 2, () => [255, 255, 255]));
    expect(flat.width).toBe(40);
    expect(flat.height).toBe(30);
    expect(flat.stddev).toBe(0);
    expect(flat.alpha).toBe(1);
    const busy = pngStats(makePng(40, 30, 2, (x, y) => ((x + y) % 2 ? [0, 0, 0] : [255, 255, 255])));
    expect(busy.stddev).toBeCloseTo(0.5, 5);
  });

  test("a grey image counts its one channel once", () => {
    expect(pngStats(makePng(10, 10, 0, (x) => [x < 5 ? 0 : 255])).stddev).toBeCloseTo(0.5, 5);
  });
});

describe("alpha", () => {
  // Opaque for the first 10 rows, see-through below: a drawn header over a blank body.
  const header = makePng(20, 40, 6, (_x, y) => [10, 20, 30, y < 10 ? 255 : 0]);

  test("the mean is over every row, or over the band asked for", () => {
    expect(pngStats(header).alpha).toBeCloseTo(0.25, 5);
    expect(pngStats(header, { top: 0, rows: 10 }).alpha).toBe(1);
    expect(pngStats(header, { top: 10, rows: 30 }).alpha).toBe(0);
    expect(pngStats(header, { top: 5, rows: 10 }).alpha).toBeCloseTo(0.5, 5);
  });

  test("a band past the end is clipped to the image", () => {
    expect(pngStats(header, { top: 30, rows: 500 }).alpha).toBe(0);
  });
});

describe("files", () => {
  test("a path is read from disk", () => {
    using dir = tempDir("pngstats");
    const file = dir.join("a.png");
    require("node:fs").writeFileSync(file, makePng(4, 4, 2, () => [1, 2, 3]));
    expect(pngStats(file).width).toBe(4);
  });

  test("anything it could misread throws", () => {
    expect(() => pngStats(new Uint8Array(50))).toThrow("not a PNG");
    const ok = makePng(4, 4, 2, () => [1, 2, 3]);
    expect(() => pngStats(ok.slice(0, ok.length - 12))).toThrow("no end chunk");
    const sixteen = Buffer.from(ok);
    sixteen[24] = 16;
    expect(() => pngStats(sixteen)).toThrow("bit depth 16");
    const interlaced = Buffer.from(ok);
    interlaced[28] = 1;
    expect(() => pngStats(interlaced)).toThrow("interlaced");
  });
});
