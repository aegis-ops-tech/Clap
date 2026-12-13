import { describe, expect, it } from 'vitest';
import { checkCc0, extensionOf, findForbiddenMedia, isIgnoredDir } from './media-policy.ts';

describe('media policy', () => {
  it('flags images, sounds, videos, 3D models and fonts', () => {
    const files = ['src/a.ts', 'x/photo.JPG', 'sfx/step.wav', 'm/hero.glb', 'f/font.woff2', 'v/clip.mp4', 'icon.svg'];
    expect(findForbiddenMedia(files)).toEqual(['f/font.woff2', 'icon.svg', 'm/hero.glb', 'sfx/step.wav', 'v/clip.mp4', 'x/photo.JPG']);
  });

  it('accepts code and allow-listed files', () => {
    expect(findForbiddenMedia(['src/a.ts', 'README.md', 'fonts/Ofl.woff2'], ['fonts/Ofl.woff2'])).toEqual([]);
  });

  it('reads extensions safely', () => {
    expect(extensionOf('.gitignore')).toBe('');
    expect(extensionOf('a/b.c/d')).toBe('');
    expect(extensionOf('a/B.PNG')).toBe('png');
  });

  it('skips build folders only at the root, so nested "dist" folders are scanned', () => {
    expect(isIgnoredDir('dist', true)).toBe(true);
    expect(isIgnoredDir('dist', false)).toBe(false);
    expect(isIgnoredDir('node_modules', false)).toBe(true);
    expect(isIgnoredDir('src', true)).toBe(false);
  });

  it('accepts only our own test screenshots, nothing else that looks like them', () => {
    const ok = 'e2e/texture-flat.spec.ts-snapshots/pierre-graine-7-phone-390-linux.png';
    expect(findForbiddenMedia([ok])).toEqual([]);
    for (const bad of [
      'e2e/texture-flat.spec.ts-snapshots/photo.jpg',
      'e2e/texture-flat.spec.ts-snapshots/sub/a.png',
      'src/texture-flat.spec.ts-snapshots/a.png',
      'e2e/stock-snapshots/a.png',
      'e2e/../public/a.png',
    ]) {
      expect(findForbiddenMedia([bad]), bad).toEqual([bad]);
    }
  });

  it('accepts a CC0 file only with an https source, the CC0 licence and the right hash', () => {
    const good = { path: 'public/cc0/rock.jpg', source: 'https://polyhaven.com/a/rock', licence: 'CC0-1.0', sha256: 'AB12' };
    const hashes: Record<string, string> = { 'public/cc0/rock.jpg': 'ab12' };
    const hashOf = (p: string) => hashes[p] ?? null;
    expect(checkCc0([good], hashOf)).toEqual([]);
    expect(checkCc0([{ ...good, licence: 'CC-BY-4.0' }], hashOf)).toEqual(['public/cc0/rock.jpg: licence must be CC0-1.0, not CC-BY-4.0']);
    expect(checkCc0([{ ...good, source: 'polyhaven.com' }], hashOf)).toEqual(['public/cc0/rock.jpg: source must be an https address']);
    expect(checkCc0([{ ...good, sha256: 'ff' }], hashOf)).toEqual(['public/cc0/rock.jpg: SHA-256 differs from the one listed']);
    expect(checkCc0([{ ...good, path: 'gone.jpg' }], hashOf)).toEqual(['gone.jpg: file not found']);
    expect(checkCc0([{ path: 'a.jpg', source: 'https://x.org' } as never], hashOf)).toEqual(['a.jpg: licence, sha256 missing']);
    expect(checkCc0([{ ...good, path: 'sfx/rain.wav' }], () => 'ab12')).toEqual(['sfx/rain.wav: only materials, skies and base bodies may be CC0 (not .wav)']);
  });
});
