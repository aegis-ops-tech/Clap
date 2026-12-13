/**
 * Runtime capability detection (SPEC § 2.1) and the pure choice of
 * fallbacks. `chooseFallbacks` is tested on simulated capabilities.
 */

export interface Capabilities {
  webgpu: boolean;
  webgl2: boolean;
  /** 3D drawn by the processor (no graphics card, or one the browser refuses). */
  softwareGpu: boolean;
  offscreenCanvasInWorker: boolean;
  /** Video encoders accepted by VideoEncoder.isConfigSupported at 1080p. */
  video: { vp9: boolean; av1: boolean; avc: boolean; uhd: boolean };
  audio: { opus: boolean; aac: boolean };
  opfs: boolean;
  cores: number;
  /** GiB, when the browser tells (Chrome only). */
  memoryGiB: number | null;
  /** Phone-sized screen with touch. */
  phone: boolean;
  /** iPhone, iPad or Mac: MP4 is offered there. */
  apple: boolean;
}

export type Renderer = 'webgpu' | 'webgl2' | 'none';
export type Resolution = '720p' | '1080p' | '2160p';

export interface VideoChoice {
  container: 'webm' | 'mp4' | 'zip';
  video: 'vp9' | 'av1' | 'avc' | 'png';
  audio: 'opus' | 'aac' | 'wav';
}

export interface Fallbacks {
  renderer: Renderer;
  renderInWorker: boolean;
  /** Formats offered at export, default first. */
  exports: VideoChoice[];
  storage: 'opfs' | 'indexeddb';
  quality: 'low' | 'medium' | 'high';
  resolution: Resolution;
  resolutions: Resolution[];
  /** French notes for the Device screen. */
  notes: string[];
}

export function chooseFallbacks(c: Capabilities): Fallbacks {
  const notes: string[] = [];
  const renderer: Renderer = c.webgpu ? 'webgpu' : c.webgl2 ? 'webgl2' : 'none';
  if (renderer === 'webgl2') notes.push('WebGPU absent : rendu avec WebGL 2.');
  if (renderer === 'none') notes.push('Aucun rendu 3D possible sur ce navigateur : les aperçus 3D seront indisponibles.');
  if (renderer !== 'none' && c.softwareGpu) notes.push('Pas de carte graphique utilisable : 3D dessinée par le processeur, qualité basse.');
  if (!c.offscreenCanvasInWorker) notes.push('Rendu sur le fil principal, qualité abaissée.');

  const webmAudio = c.audio.opus ? 'opus' : null;
  const exports: VideoChoice[] = [];
  const webmVideo = c.video.vp9 ? 'vp9' : c.video.av1 ? 'av1' : null;
  const mp4: VideoChoice | null = c.video.avc ? { container: 'mp4', video: 'avc', audio: c.audio.aac ? 'aac' : 'wav' } : null;
  if (webmVideo && webmAudio) exports.push({ container: 'webm', video: webmVideo, audio: webmAudio });
  if (mp4) {
    if (c.apple) exports.unshift(mp4);
    else exports.push(mp4);
  }
  if (webmVideo && !webmAudio && !mp4) exports.push({ container: 'webm', video: webmVideo, audio: 'wav' });
  exports.push({ container: 'zip', video: 'png', audio: 'wav' });
  if (exports.length === 1) notes.push('Aucun encodeur vidéo : export en images PNG et son WAV dans un fichier .zip.');
  else if (mp4 && !c.audio.aac) notes.push('Encodeur AAC absent : son du MP4 fourni à part en WAV.');

  const storage = c.opfs ? 'opfs' : 'indexeddb';
  if (!c.opfs) notes.push('Système de fichiers privé (OPFS) absent : tout est rangé dans IndexedDB.');

  const weak = c.cores <= 2 || (c.memoryGiB !== null && c.memoryGiB < 3);
  const quality = weak || c.softwareGpu ? 'low' : c.phone ? 'medium' : 'high';
  const anyEncoder = exports.length > 1;
  const resolutions: Resolution[] = ['720p', '1080p'];
  if (anyEncoder && c.video.uhd && !weak) resolutions.push('2160p');
  const resolution: Resolution = c.phone || weak ? '720p' : '1080p';
  return { renderer, renderInWorker: c.offscreenCanvasInWorker, exports, storage, quality, resolution, resolutions, notes };
}

/* ---------- detection (browser only) ---------- */

async function videoSupported(codec: string, width: number, height: number): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  try {
    const r = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate: 8_000_000, framerate: 30 });
    return r.supported === true;
  } catch {
    return false;
  }
}

async function audioSupported(codec: string): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    const r = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48_000, numberOfChannels: 2, bitrate: 128_000 });
    return r.supported === true;
  } catch {
    return false;
  }
}

async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return (await gpu.requestAdapter()) !== null;
  } catch {
    return false;
  }
}

/** Names browsers give to their processor-only 3D drivers. */
export const isSoftwareRenderer = (name: string): boolean => /swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(name);

function webGl2(): { webgl2: boolean; softwareGpu: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return { webgl2: false, softwareGpu: false };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { webgl2: true, softwareGpu: isSoftwareRenderer(name) };
  } catch {
    return { webgl2: false, softwareGpu: false };
  }
}

export const VIDEO_CODECS = { vp9: 'vp09.00.40.08', av1: 'av01.0.08M.08', avc: 'avc1.640028', avcUhd: 'avc1.640033', vp9Uhd: 'vp09.00.51.08' } as const;

export async function detectCapabilities(): Promise<Capabilities> {
  const ua = navigator.userAgent;
  const apple = /iPhone|iPad|iPod|Macintosh/.test(ua);
  const phone = matchMedia('(max-width: 767px) and (pointer: coarse)').matches;
  const [webgpu, vp9, av1, avc, uhdVp9, uhdAvc, opus, aac] = await Promise.all([
    hasWebGpu(),
    videoSupported(VIDEO_CODECS.vp9, 1920, 1080),
    videoSupported(VIDEO_CODECS.av1, 1920, 1080),
    videoSupported(VIDEO_CODECS.avc, 1920, 1080),
    videoSupported(VIDEO_CODECS.vp9Uhd, 3840, 2160),
    videoSupported(VIDEO_CODECS.avcUhd, 3840, 2160),
    audioSupported('opus'),
    audioSupported('mp4a.40.2'),
  ]);
  let opfs = false;
  try {
    opfs = typeof navigator.storage?.getDirectory === 'function' && 'createWritable' in FileSystemFileHandle.prototype;
  } catch {
    opfs = false;
  }
  const gl = webGl2();
  return {
    webgpu,
    webgl2: gl.webgl2,
    softwareGpu: gl.softwareGpu,
    offscreenCanvasInWorker: typeof OffscreenCanvas !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype,
    video: { vp9, av1, avc, uhd: uhdVp9 || uhdAvc },
    audio: { opus, aac },
    opfs,
    cores: navigator.hardwareConcurrency || 2,
    memoryGiB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    phone,
    apple,
  };
}

export interface StorageState {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

export async function storageState(): Promise<StorageState> {
  const s = navigator.storage;
  if (!s) return { usage: null, quota: null, persisted: null };
  const [estimate, persisted] = await Promise.all([
    s.estimate ? s.estimate().catch(() => null) : null,
    s.persisted ? s.persisted().catch(() => null) : null,
  ]);
  return { usage: estimate?.usage ?? null, quota: estimate?.quota ?? null, persisted };
}

/** Asks the browser not to evict Clap's data. Must follow a user gesture. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
