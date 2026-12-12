import { useId, type ReactElement } from 'react';
import type { Field, JsonValue, Schema } from '../core/settings/schema.ts';

interface Props {
  schema: Schema;
  values: Readonly<Record<string, JsonValue>>;
  onChange: (key: string, value: JsonValue) => void;
}

function FieldInput({ name, field, value, onChange }: { name: string; field: Field; value: JsonValue; onChange: (v: JsonValue) => void }): ReactElement {
  const id = useId();
  const help = field.help ? <p className="help">{field.help}</p> : null;
  switch (field.type) {
    case 'number':
    case 'integer': {
      const step = field.type === 'number' ? field.step : (field.step ?? 1);
      return (
        <div className="field">
          <label htmlFor={id}>
            {field.label} <output htmlFor={id}>{Number(value).toLocaleString('fr-FR')}{field.type === 'number' && field.unit ? ` ${field.unit}` : ''}</output>
          </label>
          <input id={id} name={name} type="range" min={field.min} max={field.max} step={step} value={Number(value)} onChange={(e) => onChange(Number(e.target.value))} />
          {help}
        </div>
      );
    }
    case 'boolean':
      return (
        <div className="field">
          <label className="check">
            <input name={name} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
            {field.label}
          </label>
          {help}
        </div>
      );
    case 'choice':
      return (
        <div className="field">
          <label htmlFor={id}>{field.label}</label>
          <select id={id} name={name} value={String(value)} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {help}
        </div>
      );
    case 'color':
      return (
        <div className="field">
          <label htmlFor={id}>{field.label}</label>
          <input id={id} name={name} type="color" value={String(value)} onChange={(e) => onChange(e.target.value)} />
          {help}
        </div>
      );
    case 'text':
      return (
        <div className="field">
          <label htmlFor={id}>{field.label}</label>
          {field.multiline ? (
            <textarea id={id} name={name} maxLength={field.maxLength} value={String(value)} onChange={(e) => onChange(e.target.value)} />
          ) : (
            <input id={id} name={name} type="text" maxLength={field.maxLength} value={String(value)} onChange={(e) => onChange(e.target.value)} />
          )}
          {help}
        </div>
      );
  }
}

/** Form generated from a module's settings schema. */
export function SettingsForm({ schema, values, onChange }: Props): ReactElement {
  return (
    <div className="settings-form">
      {Object.entries(schema).map(([key, field]) => (
        <FieldInput key={key} name={key} field={field} value={values[key] ?? field.default} onChange={(v) => onChange(key, v)} />
      ))}
    </div>
  );
}
