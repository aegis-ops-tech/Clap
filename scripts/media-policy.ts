/**
 * CLAUDE.md: no third-party media in the repository, except CC0 materials,
 * skies and base bodies listed in docs/media-cc0.json (written exception of
 * 2026-12-13). Every image, sound or 3D
 * model is computed by our code; only the user's own files are imported at
 * run time. Fonts must be OFL and listed in docs/media-allowlist.json.
 */
export const MEDIA_EXTENSIONS: ReadonlySet<string> = new Set([
  // images
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg', 'tif', 'tiff', 'heic', 'heif', 'psd', 'hdr', 'exr',
  'ktx', 'ktx2', 'basis', 'dds', 'tga',
  // audio
  'mp3', 'wav', 'ogg', 'oga', 'flac', 'aac', 'm4a', 'opus', 'mid', 'midi', 'aif', 'aiff',
  // video
  'mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi',
  // 3D
  'glb', 'gltf', 'obj', 'fbx', 'stl', 'dae', '3ds', 'blend', 'ply', 'usdz', 'vrm',
  // fonts
  'ttf', 'otf', 'woff', 'woff2', 'eot',
]);

/** Skipped only at the repository root (build output and tool folders). */
export const IGNORED_ROOT_DIRS: ReadonlySet<string> = new Set([
  'dist', '.git', 'test-results', 'playwright-report',
]);

/** Installed dependencies are skipped wherever they are. */
export function isIgnoredDir(name: string, atRoot: boolean): boolean {
  return name === 'node_modules' || (atRoot && IGNORED_ROOT_DIRS.has(name));
}

export function extensionOf(path: string): string {
  const base = path.split('/').pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? '' : base.slice(dot + 1).toLowerCase();
}

/**
 * Reference screenshots that our end-to-end tests take of our own app
 * (Playwright: e2e/<name>.spec.ts-snapshots/<image>.png). They are pictures
 * of what our code computed, not imported media.
 */
export function isOwnScreenshot(path: string): boolean {
  return /^e2e\/[\w-]+\.spec\.ts-snapshots\/[\w-]+\.png$/.test(path);
}

export function findForbiddenMedia(paths: readonly string[], allowlist: readonly string[] = []): string[] {
  const allowed = new Set(allowlist);
  return paths.filter((p) => MEDIA_EXTENSIONS.has(extensionOf(p)) && !allowed.has(p) && !isOwnScreenshot(p)).toSorted();
}

/** A CC0 file allowed by the written exception of 2026-12-13 (CLAUDE.md). */
export interface Cc0Entry {
  path: string;
  source: string;
  licence: string;
  sha256: string;
}

/** What the exception covers: images (materials), skies, 3D models (base bodies). */
export const CC0_EXTENSIONS: ReadonlySet<string> = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'hdr', 'exr', 'ktx2', 'glb', 'gltf', 'obj']);

/**
 * Problems with the CC0 list: each entry needs an https source, the CC0
 * licence and the SHA-256 of the file as it is in the repository.
 * `hashOf` returns null when the file is missing.
 */
export function checkCc0(entries: readonly Cc0Entry[], hashOf: (path: string) => string | null): string[] {
  const problems: string[] = [];
  for (const e of entries) {
    const missing = (['path', 'source', 'licence', 'sha256'] as const).filter((k) => typeof e[k] !== 'string');
    if (missing.length > 0) {
      problems.push(`${typeof e.path === 'string' ? e.path : '(no path)'}: ${missing.join(', ')} missing`);
      continue;
    }
    if (!CC0_EXTENSIONS.has(extensionOf(e.path))) problems.push(`${e.path}: only materials, skies and base bodies may be CC0 (not .${extensionOf(e.path)})`);
    if (!/^https:\/\/\S+$/.test(e.source)) problems.push(`${e.path}: source must be an https address`);
    if (e.licence !== 'CC0-1.0') problems.push(`${e.path}: licence must be CC0-1.0, not ${e.licence}`);
    const h = hashOf(e.path);
    if (h === null) problems.push(`${e.path}: file not found`);
    else if (h !== e.sha256.toLowerCase()) problems.push(`${e.path}: SHA-256 differs from the one listed`);
  }
  return problems;
}
