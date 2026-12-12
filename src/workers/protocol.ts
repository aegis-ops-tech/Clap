import type { Resource } from '../core/engine/contract.ts';

export interface RunRequest {
  type: 'run';
  jobId: number;
  moduleId: string;
  seed: number;
  settings: Record<string, unknown>;
  inputs: Record<string, Resource>;
}

export interface CancelRequest {
  type: 'cancel';
  jobId: number;
}

export type ToWorker = RunRequest | CancelRequest;

export interface SerializedError {
  name: string;
  message: string;
  code?: string;
}

export type FromWorker =
  | { type: 'progress'; jobId: number; fraction: number }
  | { type: 'done'; jobId: number; resource: Resource; contentHash: string; ms: number }
  | { type: 'error'; jobId: number; error: SerializedError };

/** Buffers of a resource, to transfer them instead of copying. */
export function transferables(resource: Resource): ArrayBuffer[] {
  const out = new Set<ArrayBuffer>();
  for (const arr of Object.values(resource.data)) {
    if (arr.buffer instanceof ArrayBuffer) out.add(arr.buffer);
  }
  return [...out];
}
