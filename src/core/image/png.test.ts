import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crc32 } from '../hash/crc32.ts';
import { encodePng, type PngImage } from './png.ts';

/** Minimal PNG reader for the tests: checks chunks and CRCs, undoes filters. */
function decode(bytes: Uint8Array): { width: number; height: number; depth: number; colorType: number; raw: Uint8Array } {
  expect(Array.from(bytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 8;
  let ihdr: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  const types: string[] = [];
  while (o < bytes.length) {
    const len = view.getUint32(o);
    const type = String.fromCharCode(...bytes.slice(o + 4, o + 8));
    const body = bytes.slice(o + 8, o + 8 + len);
    expect(view.getUint32(o + 8 + len)).toBe(crc32(bytes.slice(o + 4, o + 8 + len)));
    types.push(type);
    if (type === 'IHDR') ihdr = body;
    if (type === 'IDAT') idat.push(body);
    o += 12 + len;
  }
  expect(types).toEqual(['IHDR', 'IDAT', 'IEND']);
  if (!ihdr) throw new Error('no IHDR');
  const h = new DataView(ihdr.buffer);
  const width = h.getUint32(0);
  const height = h.getUint32(4);
  const depth = ihdr[8] as number;
  const colorType = ihdr[9] as number;
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const bpp = channels * (depth / 8);
  const stride = width * bpp;
  const data = inflateSync(Buffer.concat(idat));
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const f = data[y * (stride + 1)] as number;
    for (let x = 0; x < stride; x++) {
      const v = data[y * (stride + 1) + 1 + x] as number;
      const a = x >= bpp ? (raw[y * stride + x - bpp] as number) : 0;
      const b = y > 0 ? (raw[(y - 1) * stride + x] as number) : 0;
      const c = y > 0 && x >= bpp ? (raw[(y - 1) * stride + x - bpp] as number) : 0;
      let pred = 0;
      if (f === 1) pred = a;
      else if (f === 2) pred = b;
      else if (f === 3) pred = (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      raw[y * stride + x] = (v + pred) & 255;
    }
  }
  return { width, height, depth, colorType, raw };
}

describe('PNG encoder', () => {
  it('writes RGBA, RGB and grey images that decode to the same bytes', async () => {
    for (const color of ['rgba', 'rgb', 'grey'] as const) {
      const ch = color === 'rgba' ? 4 : color === 'rgb' ? 3 : 1;
      const w = 37;
      const h = 23;
      const data = new Uint8Array(w * h * ch).map((_, i) => (i * 7919) % 251);
      const out = decode(await encodePng({ width: w, height: h, color, depth: 8, data }));
      expect(out.width).toBe(w);
      expect(out.height).toBe(h);
      expect(out.depth).toBe(8);
      expect(out.colorType).toBe({ rgba: 6, rgb: 2, grey: 0 }[color]);
      expect(out.raw).toEqual(data);
    }
  });

  it('writes 16-bit grey (big-endian) for height maps', async () => {
    const data = Uint16Array.from({ length: 16 }, (_, i) => i * 4000 + 7);
    const out = decode(await encodePng({ width: 4, height: 4, color: 'grey', depth: 16, data }));
    expect(out.depth).toBe(16);
    const back = Array.from({ length: 16 }, (_, i) => ((out.raw[i * 2] as number) << 8) | (out.raw[i * 2 + 1] as number));
    expect(back).toEqual([...data]);
  });

  it('rejects wrong sizes', async () => {
    const bad: PngImage = { width: 2, height: 2, color: 'rgb', depth: 8, data: new Uint8Array(5) };
    await expect(encodePng(bad)).rejects.toThrow(RangeError);
    await expect(encodePng({ ...bad, depth: 16, data: new Uint16Array(12) })).rejects.toThrow(RangeError);
  });
});
