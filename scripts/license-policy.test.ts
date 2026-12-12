import { describe, expect, it } from 'vitest';
import { checkLicenses, collectPackages, isPlatformBinary, parseSpdx, renderLicensesMarkdown, type PackageLicense } from './license-policy.ts';

const pkg = (name: string, license: string, shipped = false): PackageLicense => ({ name, version: '1.0.0', license, shipped });

describe('license policy', () => {
  it('accepts every license named in CLAUDE.md', () => {
    const ok = ['MIT', 'Apache-2.0', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'MPL-2.0'].map((l) => pkg(`p-${l}`, l));
    expect(checkLicenses(ok)).toEqual([]);
  });

  it('fails on a forbidden license (GPL, CC-BY, BlueOak, unknown)', () => {
    const bad = [pkg('a', 'GPL-3.0-only'), pkg('b', 'CC-BY-4.0'), pkg('c', 'BlueOak-1.0.0'), pkg('d', 'UNKNOWN')];
    expect(checkLicenses(bad).map((v) => v.pkg.name)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('handles SPDX OR / AND expressions', () => {
    expect(checkLicenses([pkg('a', '(MIT OR GPL-3.0)')])).toEqual([]);
    expect(checkLicenses([pkg('b', 'MIT AND CC-BY-4.0')])).toHaveLength(1);
    expect(checkLicenses([pkg('c', '(MIT AND Apache-2.0) OR GPL-2.0')])).toEqual([]);
    expect(parseSpdx('Apache-2.0 WITH LLVM-exception')).toEqual({ kind: 'id', id: 'Apache-2.0 WITH LLVM-exception' });
  });

  it('accepts OFL only for font packages', () => {
    expect(checkLicenses([pkg('@fontsource/inter', 'OFL-1.1')])).toEqual([]);
    expect(checkLicenses([pkg('some-lib', 'OFL-1.1')])).toHaveLength(1);
    expect(checkLicenses([pkg('@fontsource/roboto', 'Apache-2.0')])).toEqual([]);
  });

  it('honours an exception only for the exact name, version and license approved', () => {
    const p = pkg('x', 'CC0-1.0');
    const ex = { name: 'x', version: '1.0.0', license: 'CC0-1.0', approvedOn: '2026-12-12', reason: 'test' };
    expect(checkLicenses([p], [ex])).toEqual([]);
    expect(checkLicenses([{ ...p, version: '2.0.0' }], [ex])).toHaveLength(1);
  });

  it('lists packages without platform-specific binaries', () => {
    expect(isPlatformBinary('@rolldown/binding-linux-x64-gnu')).toBe(true);
    expect(isPlatformBinary('lightningcss-darwin-arm64')).toBe(true);
    expect(isPlatformBinary('react-dom')).toBe(false);
    const md = renderLicensesMarkdown([pkg('react', 'MIT', true), pkg('@x/binding-linux-x64-gnu', 'MIT')]);
    expect(md).toContain('| react | 1.0.0 | MIT | application |');
    expect(md).not.toContain('binding-linux');
  });

  it('keeps every version when one package has versions under different licenses', () => {
    const all = {
      'GPL-3.0': [{ name: 'foo', versions: ['2.0.0'] }],
      MIT: [{ name: 'foo', versions: ['1.0.0'] }, { name: 'react', versions: ['19.0.0'] }],
    };
    const prod = { MIT: [{ name: 'react', versions: ['19.0.0'] }] };
    const pkgs = collectPackages(all, prod);
    expect(pkgs).toHaveLength(3);
    expect(checkLicenses(pkgs).map((v) => `${v.pkg.name}@${v.pkg.version}`)).toEqual(['foo@2.0.0']);
    expect(pkgs.find((p) => p.name === 'react')?.shipped).toBe(true);
    expect(pkgs.find((p) => p.name === 'foo')?.shipped).toBe(false);
  });

  it('checks but does not list packages installed only on some systems (os/cpu)', () => {
    const all = { MIT: [{ name: 'fsevents', versions: ['2.3.3'], paths: ['/nm/fsevents'] }, { name: 'vite', versions: ['8.0.0'], paths: ['/nm/vite'] }] };
    const pkgs = collectPackages(all, {}, (path) => path.endsWith('fsevents'));
    expect(pkgs).toHaveLength(2);
    const md = renderLicensesMarkdown(pkgs);
    expect(md).toContain('| vite |');
    expect(md).not.toContain('| fsevents |');
    const bad = collectPackages({ 'GPL-3.0': [{ name: 'fsevents', versions: ['9.0.0'], paths: ['/nm/fsevents'] }] }, {}, () => true);
    expect(checkLicenses(bad)).toHaveLength(1);
  });
});
