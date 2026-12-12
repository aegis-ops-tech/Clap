/**
 * CLAUDE.md: no third-party media in the repository. Every image, sound or 3D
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
