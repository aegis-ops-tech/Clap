import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  checkLicenses,
  collectPackages,
  renderLicensesMarkdown,
  type LicenseException,
  type PnpmLicenseJson,
} from './license-policy.ts';

function list(prodOnly: boolean): PnpmLicenseJson {
  const args = ['licenses', 'list', '--json', ...(prodOnly ? ['--prod'] : [])];
  const raw = execFileSync('pnpm', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return raw.trim() === '' ? {} : (JSON.parse(raw) as PnpmLicenseJson);
}

function isPlatformSpecific(pkgDir: string): boolean {
  try {
    const manifest = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')) as { os?: unknown; cpu?: unknown };
    return manifest.os !== undefined || manifest.cpu !== undefined;
  } catch {
    return false;
  }
}

const pkgs = collectPackages(list(false), list(true), isPlatformSpecific);

const exceptionsFile = 'docs/license-exceptions.json';
const exceptions: LicenseException[] = existsSync(exceptionsFile)
  ? (JSON.parse(readFileSync(exceptionsFile, 'utf8')) as { exceptions: LicenseException[] }).exceptions
  : [];

const violations = checkLicenses(pkgs, exceptions);
const markdown = renderLicensesMarkdown(pkgs);
const target = 'docs/LICENSES.md';

if (process.argv.includes('--write')) {
  writeFileSync(target, markdown);
  console.log(`Wrote ${target} (${pkgs.length} packages).`);
}

let failed = false;
if (violations.length > 0) {
  failed = true;
  console.error(`License check failed: ${violations.length} package(s) outside the policy:`);
  for (const v of violations) console.error(`  - ${v.pkg.name}@${v.pkg.version}: ${v.reason}`);
  console.error(`Remove the dependency, or record a written approval in ${exceptionsFile}.`);
}
if (!process.argv.includes('--write') && (!existsSync(target) || readFileSync(target, 'utf8') !== markdown)) {
  failed = true;
  console.error(`${target} is out of date: run "pnpm licenses:write".`);
}
if (failed) process.exit(1);
console.log(`License check passed: ${pkgs.length} packages, all within policy (${exceptions.length} approved exception(s)).`);
