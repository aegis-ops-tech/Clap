/**
 * 3D preview of a texture on a sphere or a cube (SPEC § 5.2), with
 * Three.js. WebGPURenderer uses WebGPU when the device has it and falls back
 * to WebGL 2 by itself; if neither works, `create` returns null and the
 * screen shows the flat maps instead. Loaded only with the workshop.
 */
import {
  BackSide,
  BoxGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  LinearMipmapLinearFilter,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  NoColorSpace,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  UnsignedByteType,
  WebGPURenderer,
} from 'three/webgpu';
import type { Resource } from '../../core/engine/contract.ts';

export type Shape = 'sphere' | 'cube';
export type Backend = 'webgpu' | 'webgl2';

/** Largest texture side sent to the GPU for the preview. */
const PREVIEW_MAX = 1024;

/** Source texels read per step (one step per frame keeps 30 fps on a phone). */
const STEP_TEXELS = 1 << 17;

/**
 * Prepares a map for the GPU: halves it (box filter) until it fits the
 * preview, and flips the rows (image rows go down, texture v goes up).
 * Works a band of rows per step; the result is the generator's value.
 */
export function* previewSteps(src: Uint8Array, size: number): Generator<void, { data: Uint8Array<ArrayBuffer>; size: number }> {
  let data = src;
  let n = size;
  while (n > PREVIEW_MAX) {
    const h = n / 2;
    const half = new Uint8Array(h * h * 4);
    const band = Math.max(1, Math.floor(STEP_TEXELS / (4 * h)));
    for (let y = 0; y < h; y++) {
      if (y > 0 && y % band === 0) yield;
      for (let x = 0; x < h; x++) {
        const a = (2 * y * n + 2 * x) * 4;
        const b = a + n * 4;
        const o = (y * h + x) * 4;
        for (let c = 0; c < 4; c++) half[o + c] = ((data[a + c] as number) + (data[a + 4 + c] as number) + (data[b + c] as number) + (data[b + 4 + c] as number) + 2) >> 2;
      }
    }
    data = half;
    n = h;
    yield;
  }
  const out = new Uint8Array(data.length);
  const stride = n * 4;
  for (let y = 0; y < n; y++) out.set(data.subarray(y * stride, (y + 1) * stride), (n - 1 - y) * stride);
  return { data: out, size: n };
}

function makeTexture(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  // Twice around the sphere keeps the texels square.
  t.needsUpdate = true;
  return t;
}

type Slot = 'albedo' | 'normal' | 'orm';

/** A soft studio written for Clap: a grey room with three light panels. */
function studio(): Scene {
  const room = new Scene();
  const walls = new Mesh(new BoxGeometry(10, 10, 10), new MeshStandardMaterial({ color: 0x7a7a80, side: BackSide, roughness: 1 }));
  room.add(walls);
  const panel = (w: number, h: number, intensity: number, x: number, y: number, z: number): void => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(intensity, intensity, intensity * 0.97) }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  panel(4, 2, 18, 0, 4.8, 1);
  panel(2, 3, 9, -4.8, 1, 2);
  panel(2, 3, 5, 4.8, 0, -1);
  return room;
}

export class MaterialViewer {
  readonly backend: Backend;
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(35, 1, 0.1, 50);
  private readonly material = new MeshStandardMaterial({ roughness: 1, metalness: 1 });
  private readonly sphere: Mesh;
  private readonly cube: Mesh;
  private textures: Partial<Record<Slot, DataTexture>> = {};
  /** Maps being prepared for the GPU, one step per frame. */
  private uploads: { slot: Slot; steps: Generator<void, { data: Uint8Array<ArrayBuffer>; size: number }> }[] = [];
  /** Maps ready for the GPU, applied together when the last one is. */
  private ready: { slot: Slot; data: Uint8Array<ArrayBuffer>; size: number }[] = [];
  private angle = 0.6;
  private tilt = 0.35;
  private dragging: { x: number; y: number } | null = null;
  private autoSpin: boolean;
  /** Draw on the next frame (texture, shape, size or angle changed). */
  private dirty = true;
  private visible = true;
  private disposed = false;

  private constructor(renderer: WebGPURenderer, backend: Backend) {
    this.renderer = renderer;
    this.backend = backend;
    // The sphere's u runs once around its equator (twice its height): the
    // texture repeats twice around so texels stay square. The cube's faces
    // keep one tile each.
    const ball = new SphereGeometry(1, 96, 64);
    const uv = ball.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 2);
    this.sphere = new Mesh(ball, this.material);
    this.cube = new Mesh(new BoxGeometry(1.45, 1.45, 1.45), this.material);
    this.cube.visible = false;
    this.scene.add(this.sphere, this.cube);
    const sun = new DirectionalLight(0xffffff, 1.2);
    sun.position.set(3, 4, 5);
    this.scene.add(sun);
    this.camera.position.set(0, 0, 4.2);
    // Turns slowly by itself, unless the person asked for less motion.
    this.autoSpin = !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  /** Null when neither WebGPU nor WebGL 2 can draw on this device. */
  static async create(canvas: HTMLCanvasElement): Promise<MaterialViewer | null> {
    try {
      const renderer = new WebGPURenderer({ canvas, antialias: true, alpha: true });
      await renderer.init();
      const backend: Backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
      renderer.toneMapping = NeutralToneMapping;
      renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
      const viewer = new MaterialViewer(renderer, backend);
      const pmrem = new PMREMGenerator(renderer);
      viewer.scene.environment = pmrem.fromScene(studio(), 0.04).texture;
      pmrem.dispose();
      viewer.bind(canvas);
      return viewer;
    } catch (e) {
      console.warn('3D preview unavailable:', e);
      return null;
    }
  }

  private bind(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = { x: e.clientX, y: e.clientY };
      this.autoSpin = false;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.angle += (e.clientX - this.dragging.x) * 0.01;
      this.tilt = Math.max(-1.2, Math.min(1.2, this.tilt + (e.clientY - this.dragging.y) * 0.01));
      this.dragging = { x: e.clientX, y: e.clientY };
      this.dirty = true;
    });
    const stop = (): void => {
      this.dragging = null;
    };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    let last = 0;
    void this.renderer.setAnimationLoop((time) => {
      const dt = last ? Math.min(0.1, (time - last) / 1000) : 0;
      last = time;
      if (this.disposed || !this.visible) return;
      if (this.autoSpin) {
        this.angle += dt * 0.35;
        this.dirty = true;
      }
      if (this.uploads.length > 0) this.uploadNext();
      // Nothing moved: no frame is drawn (saves battery).
      if (!this.dirty) return;
      this.dirty = false;
      for (const m of [this.sphere, this.cube]) m.rotation.set(this.tilt, this.angle, 0);
      this.renderer.render(this.scene, this.camera);
    });
  }

  setSize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  setShape(shape: Shape): void {
    this.sphere.visible = shape === 'sphere';
    this.cube.visible = shape === 'cube';
    this.dirty = true;
  }

  /** Pauses drawing when the preview is off screen or the tab hidden. */
  setVisible(visible: boolean): void {
    if (visible && !this.visible) this.dirty = true;
    this.visible = visible;
  }

  setTexture(r: Resource): void {
    const size = Number(r.meta['width']);
    const maps: [Slot, Uint8Array][] = [
      ['albedo', r.data['albedo'] as Uint8Array],
      ['normal', r.data['normal'] as Uint8Array],
      ['orm', r.data['orm'] as Uint8Array],
    ];
    this.uploads = maps.map(([slot, data]) => ({ slot, steps: previewSteps(data, size) }));
    this.ready = [];
    this.dirty = true;
  }

  /**
   * One step of preparing the waiting maps; spread over frames to stay
   * smooth. The maps are applied together once all are ready, so colour,
   * normals and roughness always belong to the same texture (and the first
   * time, the shader is built once for all of them).
   */
  private uploadNext(): void {
    const job = this.uploads[0];
    if (!job) return;
    const s = job.steps.next();
    if (!s.done) return;
    this.uploads.shift();
    this.ready.push({ slot: job.slot, ...s.value });
    if (this.uploads.length > 0) return;
    for (const m of this.ready) this.apply(m);
    this.ready = [];
  }

  private apply({ slot, data, size }: { slot: Slot; data: Uint8Array<ArrayBuffer>; size: number }): void {
    const old = this.textures[slot];
    if (old && old.image.width === size) {
      old.image.data = data;
      old.needsUpdate = true;
    } else {
      const t = makeTexture(data, size, slot === 'albedo');
      this.textures[slot] = t;
      if (slot === 'albedo') this.material.map = t;
      else if (slot === 'normal') this.material.normalMap = t;
      else {
        // glTF layout: occlusion in R, roughness in G, metalness in B.
        this.material.aoMap = t;
        this.material.roughnessMap = t;
        this.material.metalnessMap = t;
      }
      // The shader changes only when the maps first appear; later
      // textures reuse it (recompiling would stall the interface).
      if (!old) this.material.needsUpdate = true;
      old?.dispose();
    }
    this.dirty = true;
  }

  dispose(): void {
    this.disposed = true;
    void this.renderer.setAnimationLoop(null);
    for (const t of Object.values(this.textures)) t.dispose();
    this.material.dispose();
    this.sphere.geometry.dispose();
    this.cube.geometry.dispose();
    void this.renderer.dispose();
  }
}
