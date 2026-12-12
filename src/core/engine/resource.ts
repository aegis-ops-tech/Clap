import { ByteCollector } from '../hash/sha256.ts';
import { canonicalJson, type JsonValue } from '../settings/schema.ts';
import type { Resource, ResourceBody } from './contract.ts';

/** key = hash(module id, version, seed, normalised settings, input keys). */
export function resourceKey(
  moduleId: string,
  version: number,
  seed: number,
  settings: JsonValue,
  inputKeys: Readonly<Record<string, string>>,
): Promise<string> {
  const inputs: Record<string, JsonValue> = { ...inputKeys };
  return new ByteCollector()
    .text('clap.resource-key.v1')
    .text(moduleId)
    .u32(version)
    .u32(seed)
    .text(canonicalJson(settings))
    .text(canonicalJson(inputs))
    .digest();
}

/** Hash of the content only (kind, format, meta, data), independent of key. */
export function contentHash(resource: ResourceBody | Resource): Promise<string> {
  const c = new ByteCollector()
    .text('clap.content.v1')
    .text(resource.kind)
    .u32(resource.format)
    .text(canonicalJson(resource.meta));
  for (const name of Object.keys(resource.data).toSorted()) {
    const arr = resource.data[name];
    if (!arr) continue;
    c.text(name).text(arr.constructor.name).u32(arr.length);
    c.bytes(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
  }
  return c.digest();
}
