import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readZip, writeZip, ZipError } from './zip.ts';

const enc = new TextEncoder();
const entries = [
  { name: 'clap.json', data: enc.encode('{"app":"clap"}') },
  { name: 'files/éclair 🎬.txt', data: enc.encode('bonjour') },
  { name: 'files/empty', data: new Uint8Array() },
];

describe('zip', () => {
  it('round-trips names (UTF-8) and bytes', () => {
    const back = readZip(writeZip(entries));
    expect(back.map((e) => e.name)).toEqual(entries.map((e) => e.name));
    back.forEach((e, i) => expect(e.data).toEqual(entries[i]?.data));
  });

  it('is deterministic', () => {
    expect(writeZip(entries)).toEqual(writeZip(entries));
  });

  it('is readable by the system unzip tool when available', () => {
    let hasUnzip = true;
    try {
      execFileSync('unzip', ['-v'], { stdio: 'ignore' });
    } catch {
      hasUnzip = false;
    }
    if (!hasUnzip) return;
    const dir = mkdtempSync(join(tmpdir(), 'clap-zip-'));
    try {
      const file = join(dir, 'a.zip');
      writeFileSync(file, writeZip(entries));
      const out = execFileSync('unzip', ['-t', file], { encoding: 'utf8' });
      expect(out).toContain('No errors detected');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects corrupted, foreign or dangerous archives in French', () => {
    const zip = writeZip(entries);
    const bad = zip.slice();
    bad[45] = (bad[45] as number) ^ 0xff; // inside the first file's data
    expect(() => readZip(bad)).toThrow(/abîmé/);
    expect(() => readZip(enc.encode('pas une archive'))).toThrow(ZipError);
    expect(() => writeZip([{ name: '../evil', data: new Uint8Array() }])).toThrow(/interdit/);
    expect(() => writeZip([{ name: 'a', data: new Uint8Array() }, { name: 'a', data: new Uint8Array() }])).toThrow(ZipError);
  });
});
