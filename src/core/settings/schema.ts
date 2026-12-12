/**
 * Settings schemas: every module describes its settings with these fields,
 * the interface builds its form from them, and `normalize` produces the
 * canonical form used for computing and for resource keys.
 */

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

interface FieldBase<T> {
  /** French label shown in the form. */
  label: string;
  /** Optional French help text. */
  help?: string;
  default: T;
  /** Shown only on large screens or in "advanced" mode. */
  advanced?: boolean;
}

export interface NumberField extends FieldBase<number> {
  type: 'number';
  min: number;
  max: number;
  step: number;
  unit?: string;
}

export interface IntegerField extends FieldBase<number> {
  type: 'integer';
  min: number;
  max: number;
  step?: number;
}

export interface BooleanField extends FieldBase<boolean> {
  type: 'boolean';
}

export interface ChoiceField<V extends string = string> extends FieldBase<V> {
  type: 'choice';
  options: readonly { value: V; label: string }[];
}

/** Colour as "#rrggbb" (lower case after normalisation). */
export interface ColorField extends FieldBase<string> {
  type: 'color';
}

export interface TextField extends FieldBase<string> {
  type: 'text';
  maxLength: number;
  multiline?: boolean;
}

export type Field = NumberField | IntegerField | BooleanField | ChoiceField | ColorField | TextField;

export type Schema = Readonly<Record<string, Field>>;

/** The settings object a schema describes. */
export type ValueOf<F extends Field> = F extends { type: 'choice'; options: readonly { value: infer V }[] }
  ? V
  : F extends { type: 'number' | 'integer' }
    ? number
    : F extends { type: 'boolean' }
      ? boolean
      : string;

export type SettingsOf<S extends Schema> = {
  -readonly [K in keyof S]: ValueOf<S[K]>;
};

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Rounds to the step grid anchored at `min`, removing float noise. */
export function snap(value: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  if (step <= 0) return clamped;
  const n = Math.round((clamped - min) / step);
  const decimals = Math.min(12, Math.max(0, -Math.floor(Math.log10(step)) + 2));
  const snapped = Number((min + n * step).toFixed(decimals));
  return snapped > max ? Number((snapped - step).toFixed(decimals)) : snapped;
}

function normalizeField(field: Field, raw: unknown): JsonValue {
  switch (field.type) {
    case 'number': {
      const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : field.default;
      return snap(v, field.min, field.max, field.step);
    }
    case 'integer': {
      const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : field.default;
      return snap(Math.round(v), field.min, field.max, field.step ?? 1);
    }
    case 'boolean':
      return typeof raw === 'boolean' ? raw : field.default;
    case 'choice':
      return typeof raw === 'string' && field.options.some((o) => o.value === raw) ? raw : field.default;
    case 'color':
      return (typeof raw === 'string' && COLOR_RE.test(raw) ? raw : field.default).toLowerCase();
    case 'text': {
      const v = typeof raw === 'string' ? raw : field.default;
      return [...v.normalize('NFC')].slice(0, field.maxLength).join('');
    }
  }
}

/**
 * Canonical settings: keys sorted, numbers clamped and snapped to their step,
 * invalid or missing values replaced by defaults, unknown keys dropped.
 */
export function normalize<S extends Schema>(schema: S, raw: Readonly<Record<string, unknown>> = {}): SettingsOf<S> {
  const out: Record<string, JsonValue> = {};
  for (const key of Object.keys(schema).toSorted()) {
    out[key] = normalizeField(schema[key] as Field, raw[key]);
  }
  return out as SettingsOf<S>;
}

export function defaults<S extends Schema>(schema: S): SettingsOf<S> {
  return normalize(schema, {});
}

/** JSON with object keys sorted at every level; same value, same text. */
export function canonicalJson(value: JsonValue): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('canonicalJson: non-finite number');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).toSorted();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k] as JsonValue)}`).join(',')}}`;
}
