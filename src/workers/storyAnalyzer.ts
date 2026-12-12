/**
 * Sends the screenplay to the analysis worker. Only one request runs at a
 * time; while it runs, newer texts replace each other and only the latest
 * is sent next, so fast typing never queues work.
 */
import { analyzeText } from '../core/screenplay/analyze.ts';
import type { StoryRequest, StoryResult } from './storyProtocol.ts';

export interface AnalyzerWorker {
  postMessage(message: StoryRequest, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (e: MessageEvent<StoryResult>) => void): void;
  addEventListener(type: 'error', listener: (e: Event) => void): void;
  terminate(): void;
}

export class StoryAnalyzer {
  private worker: AnalyzerWorker | null;
  private busy = false;
  private queued: StoryRequest | null = null;
  /** The request the worker is working on, to send again if it fails. */
  private inFlight: StoryRequest | null = null;
  private disposed = false;
  private readonly onResult: (r: StoryResult) => void;

  constructor(onResult: (r: StoryResult) => void, createWorker: (() => AnalyzerWorker) | null = defaultWorker) {
    this.onResult = onResult;
    this.worker = null;
    try {
      this.worker = createWorker ? createWorker() : null;
    } catch {
      this.worker = null;
    }
    this.worker?.addEventListener('message', (e) => this.done(e.data));
    // A worker that cannot start: same work, later, on this thread.
    this.worker?.addEventListener('error', () => {
      this.worker?.terminate();
      this.worker = null;
      this.busy = false;
      // The request it was working on is redone here, unless a newer one waits.
      this.queued ??= this.inFlight;
      this.inFlight = null;
      if (this.queued) this.flushQueue();
    });
  }

  request(req: StoryRequest): void {
    this.queued = req;
    if (!this.busy) this.flushQueue();
  }

  dispose(): void {
    this.disposed = true;
    this.worker?.terminate();
    this.worker = null;
    this.queued = null;
  }

  private flushQueue(): void {
    const req = this.queued;
    if (!req) return;
    this.queued = null;
    this.busy = true;
    if (this.worker) {
      this.inFlight = req;
      this.worker.postMessage(req, []);
    } else {
      setTimeout(() => {
        if (this.disposed) return;
        let result: StoryResult;
        try {
          result = { version: req.version, ...analyzeText(req.text, req.context) };
        } catch {
          // A text the analysis cannot read: skip it, keep the next ones going.
          this.busy = false;
          if (this.queued) this.flushQueue();
          return;
        }
        this.done(result);
      }, 0);
    }
  }

  private done(result: StoryResult): void {
    if (this.disposed) return;
    this.busy = false;
    this.inFlight = null;
    this.onResult(result);
    if (this.queued) this.flushQueue();
  }
}

function defaultWorker(): AnalyzerWorker {
  return new Worker(new URL('./story.worker.ts', import.meta.url), { type: 'module', name: 'clap-story' }) as unknown as AnalyzerWorker;
}
