/**
 * License policy of CLAUDE.md: MIT, Apache-2.0, BSD (incl. 0BSD), ISC or
 * MPL-2.0 for code; fonts may also be OFL. Anything else needs a written approval recorded in
 * docs/license-exceptions.json.
 */
export const ALLOWED_LICENSES: ReadonlySet<string> = new Set([
  'MIT',
  'Apache-2.0',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'MPL-2.0',
]);

/** OFL is accepted for font packages only (fonts may also use any license above). */
export const FONT_LICENSES: ReadonlySet<string> = new Set(['OFL-1.1']);

export interface PackageLicense {
  name: string;
  version: string;
  license: string;
  /** True when the package ships inside the app (production dependency). */
  shipped: boolean;
  /** Installed only on some systems (declares `os` or `cpu`): checked, not listed. */
  platformSpecific?: boolean;
}

export interface LicenseException {
  name: string;
  version: string;
  license: string;
  approvedOn: string;
  reason: string;
}

export interface Violation {
  pkg: PackageLicense;
  reason: string;
}

/** One group entry of `pnpm licenses list --json` (grouped by license). */
export interface PnpmLicenseEntry {
  name: string;
  versions: string[];
  license?: string;
  paths?: string[];
}
export type PnpmLicenseJson = Record<string, PnpmLicenseEntry[]>;

/**
 * Flattens pnpm's output into one row per (name, version, license).
 * The same package can appear in several license groups (different versions
 * under different licenses): every occurrence is kept.
 * `isPlatformSpecific(path)` tells whether an installed package declares
 * `os` or `cpu` (installed only on some machines).
 */
export function collectPackages(
  all: PnpmLicenseJson,
  prod: PnpmLicenseJson,
  isPlatformSpecific: (path: string) => boolean = () => false,
): PackageLicense[] {
  const shipped = new Set<string>();
  for (const entries of Object.values(prod)) {
    for (const e of entries) for (const v of e.versions) shipped.add(`${e.name}@${v}`);
  }
  const rows = new Map<string, PackageLicense>();
  for (const [group, entries] of Object.entries(all)) {
    for (const e of entries) {
      const license = e.license || group;
      const platform = (e.paths ?? []).some(isPlatformSpecific);
      for (const version of e.versions) {
        const key = `${e.name}@${version}|${license}`;
        rows.set(key, { name: e.name, version, license, shipped: shipped.has(`${e.name}@${version}`), ...(platform ? { platformSpecific: true } : {}) });
      }
    }
  }
  return [...rows.values()];
}

type Expr = { kind: 'id'; id: string } | { kind: 'and' | 'or'; left: Expr; right: Expr };

/** Parses an SPDX license expression (AND / OR / WITH / parentheses). */
export function parseSpdx(text: string): Expr {
  const tokens = text.replace(/[()]/g, ' $& ').trim().split(/\s+/).filter(Boolean);
  let i = 0;
  const peek = (): string | undefined => tokens[i];
  const next = (): string => {
    const t = tokens[i++];
    if (t === undefined) throw new Error(`Unexpected end of license expression "${text}"`);
    return t;
  };
  const primary = (): Expr => {
    const t = next();
    if (t === '(') {
      const e = orExpr();
      if (next() !== ')') throw new Error(`Missing ")" in "${text}"`);
      return e;
    }
    if (/^(AND|OR|WITH|\))$/i.test(t)) throw new Error(`Unexpected "${t}" in "${text}"`);
    let id = t;
    if (peek()?.toUpperCase() === 'WITH') {
      next();
      id = `${id} WITH ${next()}`;
    }
    return { kind: 'id', id };
  };
  const andExpr = (): Expr => {
    let left = primary();
    while (peek()?.toUpperCase() === 'AND') {
      next();
      left = { kind: 'and', left, right: primary() };
    }
    return left;
  };
  const orExpr = (): Expr => {
    let left = andExpr();
    while (peek()?.toUpperCase() === 'OR') {
      next();
      left = { kind: 'or', left, right: andExpr() };
    }
    return left;
  };
  const e = orExpr();
  if (i !== tokens.length) throw new Error(`Trailing tokens in "${text}"`);
  return e;
}

function satisfies(e: Expr, allowed: ReadonlySet<string>): boolean {
  if (e.kind === 'id') return allowed.has(e.id.replace(/\+$/, ''));
  if (e.kind === 'and') return satisfies(e.left, allowed) && satisfies(e.right, allowed);
  return satisfies(e.left, allowed) || satisfies(e.right, allowed);
}

export function isFontPackage(name: string): boolean {
  return name.startsWith('@fontsource/') || name.startsWith('@fontsource-variable/');
}

export function checkLicenses(pkgs: readonly PackageLicense[], exceptions: readonly LicenseException[] = []): Violation[] {
  const violations: Violation[] = [];
  for (const pkg of pkgs) {
    const excepted = exceptions.some((x) => x.name === pkg.name && x.version === pkg.version && x.license === pkg.license);
    if (excepted) continue;
    const allowed = isFontPackage(pkg.name) ? new Set([...ALLOWED_LICENSES, ...FONT_LICENSES]) : ALLOWED_LICENSES;
    let ok = false;
    try {
      ok = satisfies(parseSpdx(pkg.license), allowed);
    } catch {
      ok = false;
    }
    if (!ok) violations.push({ pkg, reason: `license "${pkg.license}" is not in the allowed list` });
  }
  return violations;
}

/** Platform-specific native binaries differ per machine: kept out of the generated list. */
export function isPlatformBinary(name: string): boolean {
  return /-(linux|darwin|win32|android|freebsd|openharmony|sunos|aix|wasm32)(-|$)/.test(name);
}

export function renderLicensesMarkdown(pkgs: readonly PackageLicense[]): string {
  const rows = pkgs
    .filter((p) => !p.platformSpecific && !isPlatformBinary(p.name))
    .toSorted((a, b) => (a.name === b.name ? a.version.localeCompare(b.version) : a.name < b.name ? -1 : 1));
  const lines = [
    '# Licences des dépendances',
    '',
    'Fichier généré par `pnpm licenses:write` ; contrôlé par `pnpm check`.',
    'Licences autorisées : MIT, Apache-2.0, 0BSD, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0 ; polices : OFL-1.1 en plus.',
    'Les paquets propres à un système (binaires natifs `*-linux-*`, `*-darwin-*`, `fsevents`…) sont contrôlés mais pas listés.',
    '',
    '| Paquet | Version | Licence | Usage |',
    '| --- | --- | --- | --- |',
    ...rows.map((p) => `| ${p.name} | ${p.version} | ${p.license} | ${p.shipped ? 'application' : 'outil de développement'} |`),
    '',
  ];
  return lines.join('\n');
}
