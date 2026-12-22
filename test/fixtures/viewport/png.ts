/**
 * A tiny PNG writer for tests: 8 bit, non-interlaced, filter 0 on every row.
 * Chunk checksums are left zero; the readers under test do not check them.
 */
import { deflateSync } from "node:zlib";

/** colourType 6 = RGBA, 2 = RGB, 0 = grey. `pixel(x, y)` returns one sample per channel. */
export function makePng(width: number, height: number, colourType: 0 | 2 | 6, pixel: (x: number, y: number) => number[]): Uint8Array {
  const channels = { 0: 1, 2: 3, 6: 4 }[colourType];
  const raw = Buffer.alloc((width * channels + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * channels + 1);
    for (let x = 0; x < width; x++) pixel(x, y).forEach((v, c) => { raw[row + 1 + x * channels + c] = v; });
  }
  const chunk = (kind: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(kind, 4, "latin1");
    return Buffer.concat([head, data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colourType;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
