/**
 * Debounced saving: `schedule` after every change; the save runs once the
 * user has paused for `delayMs`. `flush` saves now (before switching
 * project, on page hide) and rejects if that save fails, so callers can
 * stop instead of losing edits. A failed value is kept for the next try.
 */
export class Autosaver<T> {
  private readonly save: (value: T) => Promise<void>;
  private readonly delayMs: number;
  private readonly onError: (e: unknown) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: { value: T } | null = null;
  /** Always resolves; keeps saves in order without overlap. */
  private chain: Promise<void> = Promise.resolve();

  constructor(save: (value: T) => Promise<void>, delayMs = 500, onError: (e: unknown) => void = (e) => console.error(e)) {
    this.save = save;
    this.delayMs = delayMs;
    this.onError = onError;
  }

  get dirty(): boolean {
    return this.pending !== null;
  }

  schedule(value: T): void {
    this.pending = { value };
    this.arm();
  }

  /** Drops a pending value (e.g. the project was deleted). */
  discard(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
  }

  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const p = this.pending;
    this.pending = null;
    if (!p) return this.chain;
    const run = this.chain.then(() => this.save(p.value));
    this.chain = run.catch((e: unknown) => {
      // Keep the unsaved value unless a newer one arrived meanwhile.
      this.pending ??= p;
      this.onError(e);
    });
    return run;
  }

  private arm(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      // Errors are reported through onError.
      this.flush().catch(() => undefined);
    }, this.delayMs);
  }
}
