/** Storage back-ends: records (projects, meta) and blobs (heavy bytes). */

export interface RecordStore<T> {
  get(id: string): Promise<T | undefined>;
  put(id: string, value: T): Promise<void>;
  delete(id: string): Promise<void>;
  keys(): Promise<string[]>;
}

export interface BlobStore {
  /** "opfs", "indexeddb" or "memory", shown on the Device screen. */
  readonly kind: string;
  put(id: string, bytes: Uint8Array): Promise<void>;
  get(id: string): Promise<Uint8Array | undefined>;
  delete(id: string): Promise<void>;
  keys(): Promise<string[]>;
}

export class MemoryRecordStore<T> implements RecordStore<T> {
  private readonly map = new Map<string, string>();
  // Stored as JSON so callers never share objects with the store.
  get(id: string): Promise<T | undefined> {
    const v = this.map.get(id);
    return Promise.resolve(v === undefined ? undefined : (JSON.parse(v) as T));
  }
  put(id: string, value: T): Promise<void> {
    this.map.set(id, JSON.stringify(value));
    return Promise.resolve();
  }
  delete(id: string): Promise<void> {
    this.map.delete(id);
    return Promise.resolve();
  }
  keys(): Promise<string[]> {
    return Promise.resolve([...this.map.keys()].toSorted());
  }
}

export class MemoryBlobStore implements BlobStore {
  readonly kind = 'memory';
  private readonly map = new Map<string, Uint8Array>();
  put(id: string, bytes: Uint8Array): Promise<void> {
    this.map.set(id, bytes.slice());
    return Promise.resolve();
  }
  get(id: string): Promise<Uint8Array | undefined> {
    return Promise.resolve(this.map.get(id)?.slice());
  }
  delete(id: string): Promise<void> {
    this.map.delete(id);
    return Promise.resolve();
  }
  keys(): Promise<string[]> {
    return Promise.resolve([...this.map.keys()].toSorted());
  }
}

/**
 * Writes to the primary store and still finds what an earlier session
 * wrote to the other one (OPFS appearing after an iOS update, or an OPFS
 * probe failing once). Deletes go to both.
 */
export class LayeredBlobStore implements BlobStore {
  private readonly primary: BlobStore;
  private readonly secondary: BlobStore | null;
  constructor(primary: BlobStore, secondary: BlobStore | null) {
    this.primary = primary;
    this.secondary = secondary;
  }
  get kind(): string {
    return this.primary.kind;
  }
  put(id: string, bytes: Uint8Array): Promise<void> {
    return this.primary.put(id, bytes);
  }
  async get(id: string): Promise<Uint8Array | undefined> {
    const own = await this.primary.get(id);
    if (own || !this.secondary) return own;
    try {
      return await this.secondary.get(id);
    } catch {
      return undefined;
    }
  }
  async delete(id: string): Promise<void> {
    await this.primary.delete(id);
    await this.secondary?.delete(id).catch(() => undefined);
  }
  async keys(): Promise<string[]> {
    const own = await this.primary.keys();
    const other = this.secondary ? await this.secondary.keys().catch(() => [] as string[]) : [];
    return [...new Set([...own, ...other])].toSorted();
  }
}
