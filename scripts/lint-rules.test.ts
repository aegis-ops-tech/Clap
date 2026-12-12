import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

// Runs the real linter with the project config on probe files placed where
// generators live. The probe directory is removed afterwards.
const modulesDir = join('src', 'modules');
const probeDir = join(modulesDir, '__lint_probe__');
const modulesExisted = existsSync(modulesDir);

interface Diagnostic {
  code: string;
  severity: string;
  message: string;
  help?: string;
}

/** Lints one probe file; JSON output keeps the test independent of the CI environment. */
function lint(file: string, code: string): Diagnostic[] {
  mkdirSync(probeDir, { recursive: true });
  const path = join(probeDir, file);
  writeFileSync(path, code);
  let raw: string;
  try {
    raw = execFileSync('node_modules/.bin/oxlint', ['-c', '.oxlintrc.json', '--format', 'json', path], { encoding: 'utf8' });
  } catch (e) {
    raw = (e as { stdout?: string }).stdout ?? '';
  }
  return (JSON.parse(raw) as { diagnostics: Diagnostic[] }).diagnostics;
}

const texts = (d: Diagnostic[]): string => d.map((x) => `${x.code} ${x.message} ${x.help ?? ''}`).join('\n');

afterAll(() => {
  rmSync(probeDir, { recursive: true, force: true });
  if (!modulesExisted) rmSync(modulesDir, { recursive: true, force: true });
});

describe('generator lint rules', () => {
  it('reject Math.random in a generator', () => {
    const d = lint('random.ts', 'export const x = (): number => Math.random();\n');
    expect(d.some((x) => x.severity === 'error')).toBe(true);
    expect(texts(d)).toContain('seeded Rng');
  });

  it('reject Date.now in a generator', () => {
    const d = lint('clock.ts', 'export const t = (): number => Date.now();\n');
    expect(d.some((x) => x.severity === 'error')).toBe(true);
    expect(texts(d)).toContain('clock');
  });

  it('reject network access in a generator', () => {
    const d = lint('net.ts', "export const f = (): Promise<Response> => fetch('/x');\n");
    expect(d.some((x) => x.severity === 'error')).toBe(true);
    expect(texts(d)).toContain('network');
  });

  it('accept pure code', () => {
    const d = lint('pure.ts', 'export const add = (a: number, b: number): number => a + b;\n');
    expect(d, texts(d)).toEqual([]);
  });
});
