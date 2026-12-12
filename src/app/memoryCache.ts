/**
 * Small in-memory cache of resources, bounded in bytes (least recently used
 * first out). For results that are quick to compute again, such as
 * textures being tuned: they are not written to the device's storage.
 */
import type { Resource } from '../core/engine/contract.ts';
import type { ResourceCache } from '../core/graph/graph.ts';

function bytesOf(r: Resource): number {
  return Object.values(r.data).reduce((n, a) => n + a.byteLength, 0);
}

export class MemoryCache implements ResourceCache {
  private readonly items = new Map<string, Resource>();
  private bytes = 0;
  private readonly budget: number;

  constructor(budget: number) {
    this.budget = budget;
  }

  get(key: string): Resource | undefined {
    const r = this.items.get(key);
    if (r) {
      // Most recently used goes last.
      this.items.delete(key);
      this.items.set(key, r);
    }
    return r;
  }

  set(r: Resource): void {
    if (this.items.has(r.key)) return;
    const size = bytesOf(r);
    if (size > this.budget) return;
    this.items.set(r.key, r);
    this.bytes += size;
    for (const [key, old] of this.items) {
      if (this.bytes <= this.budget) break;
      this.items.delete(key);
      this.bytes -= bytesOf(old);
    }
  }

  get size(): number {
    return this.items.size;
  }

  get usedBytes(): number {
    return this.bytes;
  }
}

/** Shared by the texture workshop: about three 2048 px textures. */
export const textureMemory = new MemoryCache(200 * 1024 * 1024);
