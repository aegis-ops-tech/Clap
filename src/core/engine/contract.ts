/**
 * The module contract (SPEC § 3.3 and § 3.5). Modules only depend on this
 * file and on the core; they never import each other.
 */
import type { Rng } from '../rng/rng.ts';
import type { JsonValue, Schema, SettingsOf } from '../settings/schema.ts';

export type ResourceKind =
  | 'texture'
  | 'heightfield'
  | 'environment'
  | 'genome'
  | 'character'
  | 'population'
  | 'animation'
  | 'screenplay'
  | 'story-context'
  | 'scene-script'
  | 'camera-path'
  | 'audio'
  | 'frames'
  | 'timeline'
  | 'mapping'
  | 'video-file'
  | 'noise-field';

export type TypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array;

/** A computed result. Immutable once produced. */
export interface Resource {
  kind: ResourceKind;
  /** Version of the data layout of this kind. */
  format: number;
  /** Identity: hash of module, version, seed, settings and input keys. */
  key: string;
  meta: Record<string, JsonValue>;
  data: Record<string, TypedArray>;
}

/** What `run` returns; the runner adds the key. */
export type ResourceBody = Omit<Resource, 'key'>;

export interface PortSpec {
  kind: ResourceKind;
  label: string;
  optional?: boolean;
}

export interface Job<S, In = Record<string, Resource>> {
  seed: number;
  /** Normalised settings. */
  settings: S;
  inputs: In;
}

export interface RunContext {
  /** Generator for a named sub-seed of the job seed. */
  rng(label: string): Rng;
  /** Reports progress in [0, 1]; the runner throttles messages. */
  progress(fraction: number): void;
  signal: AbortSignal;
}

export interface ModuleDef<S extends Schema = Schema> {
  /** Stable id, e.g. "texture.wood". */
  id: string;
  /** Increase whenever the output for the same input changes. */
  version: number;
  /** French label. */
  label: string;
  settings: S;
  presets: Record<string, { label: string; values: Partial<SettingsOf<S>> }>;
  inputs: Record<string, PortSpec>;
  output: ResourceKind;
  run(job: Job<SettingsOf<S>>, ctx: RunContext): Promise<ResourceBody> | ResourceBody;
}

/** Typed failure with a French message for the user. */
export class ModuleError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ModuleError';
    this.code = code;
  }
}

/** Thrown when a job is cancelled. */
export class CancelledError extends Error {
  constructor() {
    super('Calcul annulé.');
    this.name = 'CancelledError';
  }
}

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new CancelledError();
}
