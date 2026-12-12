import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

// Runs the real linter with the project config on probe files placed where
// generators live. The probe directory is removed afterwards.
const modulesDir = join('src', 'modules');
const probeDir = join(modulesDir, '__lint_probe__');
const modulesExisted = existsSync(modulesDir);

function lint(file: string, code: string): { ok: boolean; output: string } {
  mkdirSync(probeDir, { recursive: true });
  const path = join(probeDir, file);
  writeFileSync(path, code);
  try {
    const output = execFileSync('node_modules/.bin/oxlint', ['-c', '.oxlintrc.json', '--deny-warnings', path], { encoding: 'utf8' });
    return { ok: true, output };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string };
    return { ok: false, output: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
}

afterAll(() => {
  rmSync(probeDir, { recursive: true, force: true });
  if (!modulesExisted) rmSync(modulesDir, { recursive: true, force: true });
});

describe('generator lint rules', () => {
  it('reject Math.random in a generator', () => {
    const r = lint('random.ts', 'export const x = (): number => Math.random();\n');
    expect(r.ok).toBe(false);
    expect(r.output).toContain('seeded Rng');
  });

  it('reject Date.now in a generator', () => {
    const r = lint('clock.ts', 'export const t = (): number => Date.now();\n');
    expect(r.ok).toBe(false);
    expect(r.output).toContain('clock');
  });

  it('reject network access in a generator', () => {
    const r = lint('net.ts', "export const f = (): Promise<Response> => fetch('/x');\n");
    expect(r.ok).toBe(false);
    expect(r.output).toContain('network');
  });

  it('accept pure code', () => {
    const r = lint('pure.ts', 'export const add = (a: number, b: number): number => a + b;\n');
    expect(r.ok, r.output).toBe(true);
    expect(r.output).not.toMatch(/error|warning/i);
  });
});
