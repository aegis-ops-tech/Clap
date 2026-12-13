/**
 * Sums the frames of a photo, applies the tone curve and encodes the PNG
 * (SPEC § 5.3b). In a worker, so the interface stays free; on this thread
 * only if workers are unavailable (same file).
 */
import { encodePng } from '../../core/image/png.ts';
import type { PhotoMessage, PhotoReply } from '../../workers/photoProtocol.ts';
import { accumulate, developPhoto, halfToFloat } from './photo.ts';

/** Frames given as GPU readings: 32-bit floats, or half floats as 16-bit integers. */
export function toFloats(data: Float32Array | Uint16Array): Float32Array {
  if (data instanceof Float32Array) return data;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = halfToFloat(data[i] as number);
  return out;
}

/** The developer's work, shared by the worker and the fallback on this thread. */
export class PhotoSum {
  private sum = new Float32Array(0);
  private width = 0;
  private height = 0;

  handle(m: Exclude<PhotoMessage, { type: 'develop' }>): void {
    if (m.type === 'start') {
      this.width = m.width;
      this.height = m.height;
      this.sum = new Float32Array(m.width * m.height * 4);
    } else accumulate(this.sum, toFloats(m.data));
  }

  async develop(passes: number, bottomUp: boolean): Promise<Uint8Array> {
    const rgb = developPhoto(this.sum, this.width, this.height, passes, 1, bottomUp);
    this.sum = new Float32Array(0);
    return encodePng({ width: this.width, height: this.height, color: 'rgb', depth: 8, data: rgb });
  }
}

export interface Developer {
  start(width: number, height: number): void;
  /** The array is handed over: do not use it afterwards. */
  add(data: Float32Array | Uint16Array): void;
  develop(passes: number, bottomUp: boolean): Promise<Uint8Array>;
  dispose(): void;
}

/** Rejects as soon as `signal` aborts. */
export async function abortable<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) throw new DOMException('Photo stopped', 'AbortError');
  let onAbort: (() => void) | null = null;
  const aborted = new Promise<never>((_, reject) => {
    const stop = (): void => reject(new DOMException('Photo stopped', 'AbortError'));
    onAbort = stop;
    signal.addEventListener('abort', stop, { once: true });
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

/**
 * The developer runs in a worker; without workers (every browser of the
 * project has them) the photo is refused rather than computed on the
 * interface thread.
 */
export function createDeveloper(): Developer {
  const w = new Worker(new URL('../../workers/photo.worker.ts', import.meta.url), { type: 'module', name: 'clap-photo' });
  // A worker can fail at any time (loading, memory): remembered, so develop() never waits for nothing.
  let failure: Error | null = null;
  const waiting = new Set<(e: Error) => void>();
  const fail = (message: string): void => {
    failure ??= new Error(message);
    for (const reject of waiting) reject(failure);
    waiting.clear();
  };
  w.addEventListener('error', () => fail('Le calcul de la photo s’est arrêté (mémoire ?).'));
  w.addEventListener('messageerror', () => fail('Réponse illisible du calcul de la photo.'));
  const post = (m: PhotoMessage, transfer: Transferable[] = []): void => w.postMessage(m, transfer);
  return {
    start: (width, height) => post({ type: 'start', width, height }),
    add: (data) => post({ type: 'add', data }, [data.buffer]),
    develop: (passes, bottomUp) =>
      new Promise((resolve, reject) => {
        if (failure) {
          reject(failure);
          return;
        }
        waiting.add(reject);
        w.addEventListener(
          'message',
          (e: MessageEvent<PhotoReply>) => {
            waiting.delete(reject);
            if ('png' in e.data) resolve(e.data.png);
            else reject(new Error(e.data.error));
          },
          { once: true },
        );
        post({ type: 'develop', passes, bottomUp });
      }),
    dispose: () => w.terminate(),
  };
}
