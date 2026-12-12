import { describe, expect, it } from 'vitest';
import { extensionOf, findForbiddenMedia, isIgnoredDir } from './media-policy.ts';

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
});
