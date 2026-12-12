/**
 * PNG encoder written for Clap (PNG specification, W3C 2003): 8-bit RGBA,
 * RGB or grey, and 16-bit grey for height maps. Rows use the Paeth filter;
 * compression uses the browser's own zlib stream (CompressionStream).
 */
import { crc32 } from '../hash/crc32.ts';

export type PngColor = 'grey' | 'rgb' | 'rgba';

export interface PngImage {
  width: number;
  height: number;
  color: PngColor;
  /** 8 or 16; 16 only for grey. */
  depth: 8 | 16;
  /** Samples, row 0 at the top: Uint8Array for depth 8, Uint16Array for depth 16. */
  data: Uint8Array | Uint16Array;
}

const SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS: Record<PngColor, number> = { grey: 1, rgb: 3, rgba: 4 };
const COLOR_TYPE: Record<PngColor, number> = { grey: 0, rgb: 2, rgba: 6 };

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Raw scanlines, each prefixed with filter type 4 (Paeth). */
export function filteredScanlines(img: PngImage): Uint8Array {
  const bpp = CHANNELS[img.color] * (img.depth / 8);
  const stride = img.width * bpp;
  const raw = new Uint8Array(stride * img.height);
  if (img.depth === 16) {
    // Big-endian samples.
    const src = img.data;
    for (let i = 0; i < src.length; i++) {
      raw[i * 2] = ((src[i] as number) >> 8) & 255;
      raw[i * 2 + 1] = (src[i] as number) & 255;
    }
  } else raw.set(img.data as Uint8Array);
  const out = new Uint8Array((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++) {
    const row = y * stride;
    const prev = row - stride;
    const o = y * (stride + 1);
    out[o] = 4;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? (raw[row + x - bpp] as number) : 0;
      const b = y > 0 ? (raw[prev + x] as number) : 0;
      const c = y > 0 && x >= bpp ? (raw[prev + x - bpp] as number) : 0;
      out[o + 1 + x] = ((raw[row + x] as number) - paeth(a, b, c)) & 255;
    }
  }
  return out;
}

async function zlib(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function checkPng(img: PngImage): void {
  if (!Number.isInteger(img.width) || !Number.isInteger(img.height) || img.width < 1 || img.height < 1) throw new RangeError('png: bad size');
  if (img.depth === 16 && img.color !== 'grey') throw new RangeError('png: 16 bits only for grey');
  if (img.data.length !== img.width * img.height * CHANNELS[img.color]) throw new RangeError('png: data length does not match the size');
}

export async function encodePng(img: PngImage): Promise<Uint8Array> {
  checkPng(img);
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, img.width);
  view.setUint32(4, img.height);
  header[8] = img.depth;
  header[9] = COLOR_TYPE[img.color];
  // Compression 0, filter method 0, no interlace.
  const idat = await zlib(filteredScanlines(img));
  const parts = [SIGNATURE, chunk('IHDR', header), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
