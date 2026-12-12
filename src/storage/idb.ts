/** Small promise wrapper over IndexedDB, written for Clap. */
import type { BlobStore, RecordStore } from './stores.ts';

export const DB_NAME = 'clap';
export const DB_VERSION = 1;
export const STORES = ['projects', 'blobs', 'meta'] as const;
export type StoreName = (typeof STORES)[number];

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed')));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.addEventListener('upgradeneeded', () => {
      const db = req.result;
      for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
    });
    req.addEventListener('success', () => {
      const db = req.result;
      // Another tab upgraded the schema: close so it can proceed.
      db.addEventListener('versionchange', () => {
        db.close();
        dbPromise = null;
      });
      resolve(db);
    });
    req.addEventListener('error', () => {
      dbPromise = null;
      reject(req.error ?? new Error('IndexedDB unavailable'));
    });
    req.addEventListener('blocked', () => console.warn('IndexedDB upgrade blocked by another tab'));
  });
  return dbPromise;
}

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  const tx = db.transaction(store, mode);
  const result = promisify(fn(tx.objectStore(store)));
  await new Promise<void>((resolve, reject) => {
    tx.addEventListener('complete', () => resolve());
    tx.addEventListener('error', () => reject(tx.error ?? new Error('IndexedDB transaction failed')));
    tx.addEventListener('abort', () => reject(tx.error ?? new Error('IndexedDB transaction aborted')));
  });
  return result;
}

export class IdbRecordStore<T> implements RecordStore<T> {
  private readonly store: StoreName;
  constructor(store: StoreName) {
    this.store = store;
  }
  get(id: string): Promise<T | undefined> {
    return run(this.store, 'readonly', (s) => s.get(id) as IDBRequest<T | undefined>);
  }
  async put(id: string, value: T): Promise<void> {
    await run(this.store, 'readwrite', (s) => s.put(value, id));
  }
  async delete(id: string): Promise<void> {
    await run(this.store, 'readwrite', (s) => s.delete(id));
  }
  async keys(): Promise<string[]> {
    const keys = await run(this.store, 'readonly', (s) => s.getAllKeys());
    return keys.map(String).toSorted();
  }
}

export class IdbBlobStore implements BlobStore {
  readonly kind = 'indexeddb';
  private readonly records = new IdbRecordStore<Uint8Array>('blobs');
  put(id: string, bytes: Uint8Array): Promise<void> {
    return this.records.put(id, bytes.slice());
  }
  get(id: string): Promise<Uint8Array | undefined> {
    return this.records.get(id);
  }
  delete(id: string): Promise<void> {
    return this.records.delete(id);
  }
  keys(): Promise<string[]> {
    return this.records.keys();
  }
}
