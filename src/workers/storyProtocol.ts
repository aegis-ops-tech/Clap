import type { StoryAnalysis } from '../core/screenplay/analyze.ts';
import type { StoryContext } from '../core/screenplay/context.ts';

export interface StoryRequest {
  /** Editor document version the text belongs to. */
  version: number;
  text: string;
  context: StoryContext;
}

export interface StoryResult extends StoryAnalysis {
  version: number;
}
