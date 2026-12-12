/**
 * Cache of computed resources in the blob store (OPFS when available),
 * under "cache/<key>". Resources are immutable, so a key is written once.
 * Layout: u32 header length, UTF-8 JSON header, then each array's bytes
 * (8-byte aligned so they can be viewed without copying).
 */
import type { ResourceCache } from '../core/graph/graph.ts';
import type { Resource, TypedArray } from '../core/engine/contract.ts';
import type { BlobStore } from './stores.ts';

const CTORS = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
} as const;
type CtorName = keyof typeof CTORS;

interface Header {
  v: 1;
  kind: Resource['kind'];
  format: number;
  key: string;
  meta: Resource['meta'];
  arrays: { name: string; type: CtorName; offset: number; length: number }[];
}

const align8 = (n: number): number => (n + 7) & ~7;

export function serializeResource(r: Resource): Uint8Array<ArrayBuffer> {
  const arrays: Header['arrays'] = [];
  let offset = 0;
  for (const name of Object.keys(r.data).toSorted()) {
    const arr = r.data[name] as TypedArray;
    arrays.push({ name, type: arr.constructor.name as CtorName, offset, length: arr.length });
    offset = align8(offset + arr.byteLength);
  }
  const header: Header = { v: 1, kind: r.kind, format: r.format, key: r.key, meta: r.meta, arrays };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const start = align8(4 + json.length);
  const out = new Uint8Array(start + offset);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4);
  for (const a of arrays) {
    const arr = r.data[a.name] as TypedArray;
    out.set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), start + a.offset);
  }
  return out;
}

export function deserializeResource(bytes: Uint8Array): Resource {
  // Copy into an aligned buffer we own.
  const own = bytes.byteOffset % 8 === 0 && bytes.buffer instanceof ArrayBuffer ? bytes : bytes.slice();
  const len = new DataView(own.buffer, own.byteOffset, own.byteLength).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(own.subarray(4, 4 + len))) as Header;
  if (header.v !== 1) throw new Error('Unknown cached resource layout');
  const start = align8(4 + len);
  const data: Record<string, TypedArray> = {};
  for (const a of header.arrays) {
    const Ctor = CTORS[a.type];
    if (!Ctor) throw new Error(`Unknown array type ${a.type}`);
    data[a.name] = new Ctor(own.buffer as ArrayBuffer, own.byteOffset + start + a.offset, a.length);
  }
  return { kind: header.kind, format: header.format, key: header.key, meta: header.meta, data };
}

const PREFIX = 'cache/';

export class BlobResourceCache implements ResourceCache {
  private readonly blobs: BlobStore;
  constructor(blobs: BlobStore) {
    this.blobs = blobs;
  }

  async get(key: string): Promise<Resource | undefined> {
    const bytes = await this.blobs.get(PREFIX + key);
    if (!bytes) return undefined;
    try {
      const r = deserializeResource(bytes);
      return r.key === key ? r : undefined;
    } catch {
      await this.blobs.delete(PREFIX + key);
      return undefined;
    }
  }

  async set(resource: Resource): Promise<void> {
    await this.blobs.put(PREFIX + resource.key, serializeResource(resource));
  }

  async clear(): Promise<number> {
    const keys = (await this.blobs.keys()).filter((k) => k.startsWith(PREFIX));
    for (const k of keys) await this.blobs.delete(k);
    return keys.length;
  }
}
