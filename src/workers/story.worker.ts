/// <reference lib="webworker" />
/**
 * Screenplay analysis off the interface thread: line types for the
 * editor's colours, structure for the outline, checks against the sheets.
 */
import { analyzeText } from '../core/screenplay/analyze.ts';
import type { StoryRequest, StoryResult } from './storyProtocol.ts';

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener('message', (event: MessageEvent<StoryRequest>) => {
  const { version, text, context } = event.data;
  const result: StoryResult = { version, ...analyzeText(text, context) };
  self.postMessage(result, []);
});
