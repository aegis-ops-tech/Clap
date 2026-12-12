/**
 * Blob store in the Origin Private File System. Blob ids may contain "/";
 * they are encoded into flat file names. If OPFS or createWritable is
 * missing (older WebKit), `openBlobStore` falls back to IndexedDB.
 */
import { IdbBlobStore } from './idb.ts';
import { LayeredBlobStore, type BlobStore } from './stores.ts';

const DIR = 'clap-blobs';

const toName = (id: string): string => encodeURIComponent(id);
const fromName = (name: string): string => decodeURIComponent(name);

export class OpfsBlobStore implements BlobStore {
  readonly kind = 'opfs';
  private readonly dir: FileSystemDirectoryHandle;
  constructor(dir: FileSystemDirectoryHandle) {
    this.dir = dir;
  }

  async put(id: string, bytes: Uint8Array): Promise<void> {
    const handle = await this.dir.getFileHandle(toName(id), { create: true });
    const writable = await handle.createWritable();
    try {
      await writable.write(bytes as Uint8Array<ArrayBuffer>);
      await writable.close();
    } catch (e) {
      await writable.abort().catch(() => undefined);
      throw e;
    }
  }

  async get(id: string): Promise<Uint8Array | undefined> {
    try {
      const handle = await this.dir.getFileHandle(toName(id));
      return new Uint8Array(await (await handle.getFile()).arrayBuffer());
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotFoundError') return undefined;
      throw e;
    }
  }

  async delete(id: string): Promise<void> {
    try {
      await this.dir.removeEntry(toName(id));
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e;
    }
  }

  async keys(): Promise<string[]> {
    const out: string[] = [];
    for await (const name of (this.dir as unknown as { keys(): AsyncIterable<string> }).keys()) out.push(fromName(name));
    return out.toSorted();
  }
}

async function opfsDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (!navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(DIR, { create: true });
  } catch {
    return null;
  }
}

/** True if a file can be written, read back and deleted. */
async function canWrite(store: OpfsBlobStore): Promise<boolean> {
  try {
    await store.put('.probe', Uint8Array.of(1, 2, 3));
    const back = await store.get('.probe');
    await store.delete('.probe');
    return back?.length === 3;
  } catch {
    return false;
  }
}

/**
 * OPFS when it works end to end, else IndexedDB. The other store stays
 * readable, so files saved by an earlier session are never lost.
 */
export async function openBlobStore(): Promise<BlobStore> {
  const idb = new IdbBlobStore();
  const dir = await opfsDir();
  if (!dir) return new LayeredBlobStore(idb, null);
  const opfs = new OpfsBlobStore(dir);
  return (await canWrite(opfs)) ? new LayeredBlobStore(opfs, idb) : new LayeredBlobStore(idb, opfs);
}
