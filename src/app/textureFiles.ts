/**
 * PNG files of a texture resource (SPEC § 5.2, export): colour, normals,
 * relief (16-bit grey), roughness, or all of them in one .zip.
 */
import type { Resource } from '../core/engine/contract.ts';
import { encodePng, type PngImage } from '../core/image/png.ts';
import { writeZip } from '../storage/zip.ts';

export type TextureMap = 'albedo' | 'normal' | 'height' | 'roughness';

export const MAP_LABELS: Record<TextureMap, string> = {
  albedo: 'Couleur',
  normal: 'Normales',
  height: 'Relief',
  roughness: 'Rugosité',
};

export const MAP_FILES: Record<TextureMap, string> = {
  albedo: 'couleur',
  normal: 'normales',
  height: 'relief',
  roughness: 'rugosite',
};

/** The resource data each map is made from. */
export const MAP_DATA: Record<TextureMap, string> = {
  albedo: 'albedo',
  normal: 'normal',
  height: 'height',
  roughness: 'orm',
};

function rgb(rgba: Uint8Array): Uint8Array {
  const out = new Uint8Array((rgba.length / 4) * 3);
  for (let i = 0, o = 0; i < rgba.length; i += 4, o += 3) {
    out[o] = rgba[i] as number;
    out[o + 1] = rgba[i + 1] as number;
    out[o + 2] = rgba[i + 2] as number;
  }
  return out;
}

/** The image of one map, ready to encode. */
export function mapImage(r: Resource, map: TextureMap): PngImage {
  const width = Number(r.meta['width']);
  const height = Number(r.meta['height']);
  const base = { width, height };
  switch (map) {
    case 'albedo':
      return { ...base, color: 'rgb', depth: 8, data: rgb(r.data['albedo'] as Uint8Array) };
    case 'normal':
      return { ...base, color: 'rgb', depth: 8, data: rgb(r.data['normal'] as Uint8Array) };
    case 'height': {
      const h = r.data['height'] as Float32Array;
      return { ...base, color: 'grey', depth: 16, data: Uint16Array.from(h, (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535)) };
    }
    case 'roughness': {
      const orm = r.data['orm'] as Uint8Array;
      const out = new Uint8Array(width * height);
      for (let i = 0; i < out.length; i++) out[i] = orm[i * 4 + 1] as number;
      return { ...base, color: 'grey', depth: 8, data: out };
    }
  }
}

export interface ExportedFile {
  name: string;
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
}

/** One PNG, or a .zip of the four maps when `maps` has several entries. */
export async function textureFiles(r: Resource, maps: readonly TextureMap[], base: string): Promise<ExportedFile> {
  const files = await Promise.all(maps.map(async (m) => ({ name: `${base}-${MAP_FILES[m]}.png`, data: await encodePng(mapImage(r, m)) })));
  if (files.length === 1) {
    const f = files[0] as { name: string; data: Uint8Array };
    return { name: f.name, type: 'image/png', bytes: new Uint8Array(f.data) };
  }
  return { name: `${base}.zip`, type: 'application/zip', bytes: writeZip(files) };
}
