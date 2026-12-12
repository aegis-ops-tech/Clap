/**
 * Minimal ZIP writer and reader, written for Clap (PKWARE APPNOTE 6.3).
 * Entries are stored without compression (media files are already
 * compressed), names are UTF-8 (flag bit 11), dates fixed to 1980-01-01 so
 * the same content gives the same bytes. No ZIP64: 4 GiB maximum.
 */
import { crc32 } from '../core/hash/crc32.ts';

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const END_SIG = 0x06054b50;
const UTF8_FLAG = 0x0800;
const DOS_DATE_1980 = 0x0021; // 1980-01-01
const MAX = 0xffffffff;

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipError';
  }
}

function checkName(name: string): void {
  if (name === '' || name.startsWith('/') || name.includes('\\') || name.split('/').some((p) => p === '..' || p === '.')) {
    throw new ZipError(`Nom de fichier interdit dans l'archive : « ${name} ».`);
  }
}

export function writeZip(entries: readonly ZipEntry[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const prepared = entries.map((e) => {
    checkName(e.name);
    return { name: enc.encode(e.name), data: e.data, crc: crc32(e.data) };
  });
  const names = new Set(entries.map((e) => e.name));
  if (names.size !== entries.length) throw new ZipError('Deux fichiers portent le même nom dans l’archive.');

  let localSize = 0;
  for (const p of prepared) localSize += 30 + p.name.length + p.data.length;
  let centralSize = 0;
  for (const p of prepared) centralSize += 46 + p.name.length;
  const total = localSize + centralSize + 22;
  if (localSize > MAX || prepared.length > 0xffff) throw new ZipError('Archive trop grande (4 Go au maximum).');

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let o = 0;
  const offsets: number[] = [];
  for (const p of prepared) {
    offsets.push(o);
    view.setUint32(o, LOCAL_SIG, true);
    view.setUint16(o + 4, 20, true);
    view.setUint16(o + 6, UTF8_FLAG, true);
    view.setUint16(o + 8, 0, true);
    view.setUint16(o + 10, 0, true);
    view.setUint16(o + 12, DOS_DATE_1980, true);
    view.setUint32(o + 14, p.crc, true);
    view.setUint32(o + 18, p.data.length, true);
    view.setUint32(o + 22, p.data.length, true);
    view.setUint16(o + 26, p.name.length, true);
    view.setUint16(o + 28, 0, true);
    out.set(p.name, o + 30);
    out.set(p.data, o + 30 + p.name.length);
    o += 30 + p.name.length + p.data.length;
  }
  const centralStart = o;
  prepared.forEach((p, i) => {
    view.setUint32(o, CENTRAL_SIG, true);
    view.setUint16(o + 4, 20, true);
    view.setUint16(o + 6, 20, true);
    view.setUint16(o + 8, UTF8_FLAG, true);
    view.setUint16(o + 10, 0, true);
    view.setUint16(o + 12, 0, true);
    view.setUint16(o + 14, DOS_DATE_1980, true);
    view.setUint32(o + 16, p.crc, true);
    view.setUint32(o + 20, p.data.length, true);
    view.setUint32(o + 24, p.data.length, true);
    view.setUint16(o + 28, p.name.length, true);
    // extra, comment, disk, internal attrs: 0; external attrs: 0
    view.setUint32(o + 42, offsets[i] as number, true);
    out.set(p.name, o + 46);
    o += 46 + p.name.length;
  });
  view.setUint32(o, END_SIG, true);
  view.setUint16(o + 8, prepared.length, true);
  view.setUint16(o + 10, prepared.length, true);
  view.setUint32(o + 12, o - centralStart, true);
  view.setUint32(o + 16, centralStart, true);
  return out;
}

function fail(why: string): never {
  throw new ZipError(`Fichier illisible : ${why}.`);
}

export function readZip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === END_SIG) {
      end = i;
      break;
    }
  }
  if (end < 0) fail("ce n'est pas une archive ZIP");
  const count = view.getUint16(end + 10, true);
  const cdSize = view.getUint32(end + 12, true);
  let o = view.getUint32(end + 16, true);
  if (o + cdSize > end) fail('répertoire central hors limites');
  const dec = new TextDecoder('utf-8', { fatal: true });
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (o + 46 > end || view.getUint32(o, true) !== CENTRAL_SIG) fail('répertoire central abîmé');
    const method = view.getUint16(o + 10, true);
    const crc = view.getUint32(o + 16, true);
    const size = view.getUint32(o + 20, true);
    const nameLen = view.getUint16(o + 28, true);
    const extraLen = view.getUint16(o + 30, true);
    const commentLen = view.getUint16(o + 32, true);
    const local = view.getUint32(o + 42, true);
    const name = dec.decode(bytes.subarray(o + 46, o + 46 + nameLen));
    checkName(name);
    if (method !== 0) fail(`le fichier « ${name} » est compressé, ce que Clap ne lit pas`);
    if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL_SIG) fail('en-tête local abîmé');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + size > bytes.length) fail(`le fichier « ${name} » est tronqué`);
    const data = bytes.slice(start, start + size);
    if (crc32(data) !== crc) fail(`le fichier « ${name} » est abîmé (somme de contrôle)`);
    entries.push({ name, data });
    o += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}
