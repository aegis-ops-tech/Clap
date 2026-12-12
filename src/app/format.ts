/** Small formatting helpers for the interface (French). */

/** Seed shown as 8 upper-case hex digits. */
export function formatSeed(seed: number): string {
  return (seed >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

/** Parses 1 to 8 hex digits; returns null when invalid. */
export function parseSeed(text: string): number | null {
  const t = text.trim();
  if (!/^[0-9a-fA-F]{1,8}$/.test(t)) return null;
  return Number.parseInt(t, 16) >>> 0;
}

export function formatBytes(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return 'inconnu';
  const units = ['octets', 'Ko', 'Mo', 'Go', 'To'];
  let v = n;
  let u = 0;
  while (v >= 1000 && u < units.length - 1) {
    v /= 1000;
    u++;
  }
  const digits = u === 0 || v >= 100 ? 0 : 1;
  return `${v.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: 0 })} ${units[u]}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Safe file name for downloads, keeping accents. */
export function fileName(name: string, extension: string): string {
  const base = name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'projet';
  return `${base}${extension}`;
}
