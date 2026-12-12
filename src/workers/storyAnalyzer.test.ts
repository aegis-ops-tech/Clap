import { describe, expect, it } from 'vitest';
import { emptyStory } from '../core/screenplay/context.ts';
import { StoryAnalyzer, type AnalyzerWorker } from './storyAnalyzer.ts';
import type { StoryRequest, StoryResult } from './storyProtocol.ts';
import { analyzeText } from '../core/screenplay/analyze.ts';

class FakeWorker implements AnalyzerWorker {
  sent: StoryRequest[] = [];
  private listener: ((e: MessageEvent<StoryResult>) => void) | null = null;
  postMessage(m: StoryRequest, _transfer: Transferable[]): void {
    this.sent.push(m);
  }
  private onError: ((e: Event) => void) | null = null;
  addEventListener(type: string, l: (e: never) => void): void {
    if (type === 'message') this.listener = l as (e: MessageEvent<StoryResult>) => void;
    else this.onError = l as (e: Event) => void;
  }
  fail(): void {
    this.onError?.(new Event('error'));
  }
  terminate(): void {}
  answer(): void {
    const req = this.sent.at(-1) as StoryRequest;
    this.listener?.({ data: { version: req.version, ...analyzeText(req.text, req.context) } } as MessageEvent<StoryResult>);
  }
}

const ctx = emptyStory().context;

describe('StoryAnalyzer', () => {
  it('sends one request at a time and only the latest text after it', () => {
    const w = new FakeWorker();
    const results: number[] = [];
    const a = new StoryAnalyzer((r) => results.push(r.version), () => w);
    a.request({ version: 1, text: 'A', context: ctx });
    a.request({ version: 2, text: 'AB', context: ctx });
    a.request({ version: 3, text: 'ABC', context: ctx });
    expect(w.sent.map((r) => r.version)).toEqual([1]);
    w.answer();
    expect(w.sent.map((r) => r.version)).toEqual([1, 3]);
    w.answer();
    expect(results).toEqual([1, 3]);
  });

  it('works without a worker', async () => {
    const results: StoryResult[] = [];
    const a = new StoryAnalyzer((r) => results.push(r), null);
    a.request({ version: 7, text: 'INT. A — JOUR\n\nZOÉ\nSalut.\n', context: ctx });
    await new Promise((r) => setTimeout(r, 5));
    expect(results[0]?.version).toBe(7);
    expect(results[0]?.types.slice(0, 4)).toEqual(['heading', 'blank', 'character', 'dialogue']);
    expect(results[0]?.play.scenes).toHaveLength(1);
    expect(results[0]?.issues.map((i) => i.kind)).toEqual(['missing-place', 'missing-character']);
  });

  it('redoes the request in flight on this thread when the worker fails', async () => {
    const w = new FakeWorker();
    const results: number[] = [];
    const a = new StoryAnalyzer((r) => results.push(r.version), () => w);
    a.request({ version: 1, text: 'INT. A — JOUR\n', context: ctx });
    w.fail();
    await new Promise((r) => setTimeout(r, 5));
    expect(results).toEqual([1]);
    a.request({ version: 2, text: 'INT. B — NUIT\n', context: ctx });
    await new Promise((r) => setTimeout(r, 5));
    expect(results).toEqual([1, 2]);
  });
});
