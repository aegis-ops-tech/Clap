import { describe, expect, it } from 'vitest';
import { chooseFallbacks, isSoftwareRenderer, type Capabilities } from './capabilities.ts';

const full: Capabilities = {
  webgpu: true,
  webgl2: true,
  softwareGpu: false,
  offscreenCanvasInWorker: true,
  video: { vp9: true, av1: true, avc: true, uhd: true },
  audio: { opus: true, aac: true },
  opfs: true,
  cores: 8,
  memoryGiB: 8,
  phone: false,
  apple: false,
};

const withCaps = (patch: Partial<Capabilities>): Capabilities => ({ ...full, ...patch });

describe('chooseFallbacks', () => {
  it('uses low quality when 3D is drawn by the processor', () => {
    const f = chooseFallbacks(withCaps({ softwareGpu: true }));
    expect(f.quality).toBe('low');
    expect(f.notes.join(' ')).toContain('processeur');
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)')).toBe(false);
    expect(isSoftwareRenderer('Apple GPU')).toBe(false);
  });

  it('uses everything on a capable desktop', () => {
    const f = chooseFallbacks(full);
    expect(f.renderer).toBe('webgpu');
    expect(f.exports[0]).toEqual({ container: 'webm', video: 'vp9', audio: 'opus' });
    expect(f.exports.at(-1)?.container).toBe('zip');
    expect(f.resolution).toBe('1080p');
    expect(f.resolutions).toContain('2160p');
    expect(f.quality).toBe('high');
    expect(f.notes).toEqual([]);
  });

  it('falls back to WebGL 2 without WebGPU, and reports no 3D at all', () => {
    expect(chooseFallbacks(withCaps({ webgpu: false })).renderer).toBe('webgl2');
    const none = chooseFallbacks(withCaps({ webgpu: false, webgl2: false }));
    expect(none.renderer).toBe('none');
    expect(none.notes.join(' ')).toContain('Aucun rendu 3D');
  });

  it('exports PNG + WAV in a zip without any video encoder', () => {
    const f = chooseFallbacks(withCaps({ video: { vp9: false, av1: false, avc: false, uhd: false }, audio: { opus: false, aac: false } }));
    expect(f.exports).toEqual([{ container: 'zip', video: 'png', audio: 'wav' }]);
    expect(f.resolutions).not.toContain('2160p');
    expect(f.notes.join(' ')).toContain('.zip');
  });

  it('takes the next codec in the preference list', () => {
    expect(chooseFallbacks(withCaps({ video: { vp9: false, av1: true, avc: false, uhd: false } })).exports[0]?.video).toBe('av1');
  });

  it('offers MP4 first on Apple devices', () => {
    const f = chooseFallbacks(withCaps({ apple: true, video: { vp9: false, av1: false, avc: true, uhd: false }, audio: { opus: false, aac: true } }));
    expect(f.exports[0]).toEqual({ container: 'mp4', video: 'avc', audio: 'aac' });
  });

  it('uses 720p and medium quality on a phone, low on a weak device', () => {
    const phone = chooseFallbacks(withCaps({ phone: true }));
    expect(phone.resolution).toBe('720p');
    expect(phone.quality).toBe('medium');
    const weak = chooseFallbacks(withCaps({ phone: true, cores: 2, memoryGiB: 2 }));
    expect(weak.quality).toBe('low');
    expect(weak.resolutions).not.toContain('2160p');
  });

  it('stores everything in IndexedDB without OPFS', () => {
    const f = chooseFallbacks(withCaps({ opfs: false }));
    expect(f.storage).toBe('indexeddb');
    expect(f.notes.join(' ')).toContain('IndexedDB');
  });
});
