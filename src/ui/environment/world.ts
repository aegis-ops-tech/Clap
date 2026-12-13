/**
 * 3D view of an environment (SPEC § 5.3) with Three.js: ground shaded from
 * four texture layers chosen per biome, objects drawn as instances with
 * three levels of detail, a sky with sun, moon, stars and clouds, fog,
 * animated water, rain and snow as particles. WebGPURenderer uses WebGPU
 * when present and falls back to WebGL 2 by itself; `create` returns null
 * when neither works. Light and weather change live (uniforms only).
 *
 * Natural rendering (block 3c, see render.ts for what each quality draws):
 * shadows that follow the view, ground textures without visible repetition
 * (hex-tiling after Mikkelsen, "Practical Real-Time Hex-Tiling", JCGT 2022,
 * written here from the article) and without stretching on cliffs
 * (triplanar), fine relief from the layers' normal maps, light and
 * reflections from the sky itself, air tinted towards the sun, grass blades
 * and trees moving in the wind, ambient occlusion in high quality.
 */
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import {
  abs,
  attribute,
  builtinAOContext,
  cameraPosition,
  clamp,
  cos,
  densityFogFactor,
  dot,
  float,
  floor,
  fog,
  fract,
  hash,
  ivec2,
  max,
  min,
  mix,
  mrt,
  mx_fractal_noise_float,
  normalize,
  normalMap,
  normalView,
  pass,
  positionGeometry,
  positionLocal,
  positionWorld,
  pow,
  screenUV,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  transformNormalToView,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  NeutralToneMapping,
  NoToneMapping,
  BackSide,
  CubeCamera,
  CubeRenderTarget,
  HalfFloatType,
  RenderTarget as ColorTarget,
  BufferAttribute,
  ClampToEdgeWrapping,
  BufferGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  FloatType,
  Frustum,
  Group,
  HemisphereLight,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  NearestFilter,
  NoColorSpace,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RenderPipeline,
  RepeatWrapping,
  RGBAFormat,
  RedFormat,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGPURenderer,
  type Material,
  type Node,
  type RenderTarget,
} from 'three/webgpu';
import type { Resource } from '../../core/engine/contract.ts';
import type { Atmosphere } from '../../core/gen/env/atmosphere.ts';
import { SLOTS, type Slot } from '../../core/gen/env/mesh.ts';
import { heightAt, type Quality } from '../../core/gen/env/terrain.ts';
import type { Layer } from '../../app/environments.ts';
import { INSTANCE_STRIDE } from '../../modules/environment/scene.ts';
import { assignLods, type LodTargets, type Plane, type ProtoView } from './lod.ts';
import { cameraPose, keyMove, slide, startOrbit, turn, zoom, type Orbit, type OrbitLimits } from './orbit.ts';
import { RENDER, shadowCentre, shadowRangeFor, type RenderFeatures } from './render.ts';
import { photoJitter, SUN_SPREAD, type PhotoMethod } from './photo.ts';
import { abortable, createDeveloper, type Developer } from './photoDeveloper.ts';

export interface PhotoRequest {
  width: number;
  height: number;
  /** Samples per pixel (path tracer) or frames averaged (fallback), by method. */
  passes: Record<PhotoMethod, number>;
  seed: number;
  /** 'auto': the path tracer when WebGPU draws, else the fallback. */
  method: 'auto' | 'accumulation';
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, method: PhotoMethod) => void;
}

export interface Photo {
  png: Uint8Array;
  width: number;
  height: number;
  method: PhotoMethod;
  passes: number;
  ms: number;
  /** Why the path tracer was not used, when the fallback made the photo. */
  fallbackReason: string | null;
}

const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

export type Backend = 'webgpu' | 'webgl2';

/** Object layers that can be hidden (desktop: "réglage de chaque couche"). */
export const OBJECT_KINDS = ['plant', 'rock', 'building', 'furniture', 'structure'] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

export interface Visibility {
  plant: boolean;
  rock: boolean;
  building: boolean;
  water: boolean;
  weather: boolean;
}

export interface FrameStats {
  fps: number;
  /** Mean time our code and Three.js spend on the interface thread per frame (ms). */
  cpuMs: number;
  /** Time the last scene took to build on the interface thread (ms). */
  buildMs: number;
  drawCalls: number;
  triangles: number;
}

interface LodMeta {
  vertexStart: number;
  vertexCount: number;
  indexStart: number;
  indexCount: number;
  groups: { slot: Slot; start: number; count: number }[];
}

interface ProtoMeta extends ProtoView {
  name: string;
  lods: LodMeta[];
}

interface Batch {
  proto: ProtoView;
  meshes: [InstancedMesh, InstancedMesh, InstancedMesh];
  out: LodTargets;
}

/** Device pixels per CSS pixel for each quality (at most what the screen has). */
const PIXEL_RATIO: Record<Quality, number> = { low: 1, medium: 1.5, high: 2 };
/** Rain or snow particles for each quality. */
const PARTICLES: Record<Quality, number> = { low: 700, medium: 1800, high: 4000 };
/** Metres per repeat of a ground texture outdoors and indoors. */
const TILE_OUTDOOR = 4;
const TILE_INDOOR = 1.6;
const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** Texture layer that gives the grain of each object slot (others: plain colour). */
const SLOT_LAYER: Partial<Record<Slot, Layer>> = { bark: 'bark', rock: 'rock', wood: 'wood', floor: 'paved', wall: 'rock' };

/** sRGB byte to linear byte, for the vertex colours. */
const TO_LINEAR = Uint8Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return Math.round((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 255);
});

function dataTexture(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Mean linear luminance of an sRGB albedo map. */
function meanLuminance(albedo: Uint8Array): number {
  let s = 0;
  const n = albedo.length / 4;
  const stride = Math.max(1, Math.floor(n / 16384));
  let count = 0;
  for (let i = 0; i < n; i += stride) {
    const o = i * 4;
    s += (0.2126 * (TO_LINEAR[albedo[o] as number] as number) + 0.7152 * (TO_LINEAR[albedo[o + 1] as number] as number) + 0.0722 * (TO_LINEAR[albedo[o + 2] as number] as number)) / 255;
    count++;
  }
  return Math.max(0.02, s / count);
}

const floatUniform = (v: number) => uniform(v);
type FloatU = ReturnType<typeof floatUniform>;
const texNode = (t: DataTexture) => texture<'vec4'>(t);
type TexNode = ReturnType<typeof texNode>;

const lit = (c: readonly [number, number, number]): Color => new Color(c[0], c[1], c[2]);

const white = (): DataTexture => dataTexture(new Uint8Array([255, 255, 255, 255]), 1, true);
const flatNormal = (): DataTexture => dataTexture(new Uint8Array([128, 128, 255, 255]), 1, false);

type Vec2Node = Node<'vec2'>;
type Vec3Node = Node<'vec3'>;

/** Hexagons per texture repeat: large enough to keep the grain, small enough to break the pattern. */
const HEX_SCALE = 1.4;

/**
 * Hex-tiling: the plane is cut into a triangle grid; each corner draws the
 * texture with its own random offset (and turn), and the three draws are
 * blended by the position in the triangle, sharpened and weighted towards
 * the brighter draw so the grain keeps its contrast. No period remains.
 */
function hexTiled(tex: TexNode, at: Vec2Node, rotate: boolean, normals?: TexNode): { color: Vec3Node; normal: Vec2Node | null } {
  const g = at.mul(HEX_SCALE);
  const skew = vec2(g.x.sub(g.y.mul(0.57735027)), g.y.mul(1.15470054));
  const base = floor(skew);
  const f = fract(skew);
  const z = float(1).sub(f.x).sub(f.y);
  const s = step(float(0), z.negate());
  const s2 = s.mul(2).sub(1);
  const weights = [z.negate().mul(s2), s.sub(f.y.mul(s2)), s.sub(f.x.mul(s2))];
  const corners = [base.add(vec2(s, s)), base.add(vec2(s, float(1).sub(s))), base.add(vec2(float(1).sub(s), s))];
  let color: Vec3Node = vec3(0, 0, 0);
  let normal: Vec2Node = vec2(0, 0);
  let sum: Node<'float'> = float(1e-5);
  corners.forEach((v, i) => {
    const seed = v.x.add(v.y.mul(997)).add(1_000_000).toUint();
    const offset = vec2(hash(seed), hash(seed.add(1)));
    const a = rotate ? hash(seed.add(2)).mul(Math.PI * 2) : float(0);
    const c = cos(a);
    const sn = sin(a);
    const p = (rotate ? vec2(at.x.mul(c).sub(at.y.mul(sn)), at.x.mul(sn).add(at.y.mul(c))) : at).add(offset);
    const col = tex.sample(p).rgb;
    const k = pow(weights[i] as Node<'float'>, 4).mul(dot(col, LUMA).add(0.35));
    color = color.add(col.mul(k));
    if (normals) {
      // The texture was turned by a: its relief turns back the other way.
      const t = normals.sample(p).xy.mul(2).sub(1);
      const back = rotate ? vec2(t.x.mul(c).add(t.y.mul(sn)), t.y.mul(c).sub(t.x.mul(sn))) : t;
      normal = normal.add(back.mul(k));
    }
    sum = sum.add(k);
  });
  return { color: color.div(sum), normal: normals ? normal.div(sum) : null };
}

/** Triplanar: the texture projected along the three axes, blended by the slope, so cliffs are not stretched. */
function triplanar(tex: TexNode, p: Vec3Node, n: Vec3Node, normals?: TexNode): { color: Vec3Node; normal: Vec3Node | null } {
  const b = pow(abs(n), vec3(4, 4, 4));
  const bn = b.div(max(b.x.add(b.y).add(b.z), 1e-5));
  const color = tex.sample(p.zy).rgb.mul(bn.x).add(tex.sample(p.xz).rgb.mul(bn.y)).add(tex.sample(p.xy).rgb.mul(bn.z));
  if (!normals) return { color, normal: null };
  // Each projection's relief, laid back on its own plane.
  const t = (q: Vec2Node): Vec2Node => normals.sample(q).xy.mul(2).sub(1);
  const nx = t(p.zy);
  const ny = t(p.xz);
  const nz = t(p.xy);
  const normal = vec3(0, nx.y, nx.x).mul(bn.x).add(vec3(ny.x, 0, ny.y).mul(bn.y)).add(vec3(nz.x, nz.y, 0).mul(bn.z));
  return { color, normal };
}

/** Float texture read texel by texel (no filtering needed, works on every GPU). */
function floatTexture(data: Float32Array<ArrayBuffer>, n: number): DataTexture {
  const t = new DataTexture(data, n, n, RedFormat, FloatType);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

function tintTexture(data: Uint8Array, n: number, format: typeof RGBAFormat | typeof RedFormat = RGBAFormat): DataTexture {
  const t = new DataTexture(new Uint8Array(data), n, n, format, UnsignedByteType);
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export class WorldViewer {
  readonly backend: Backend;
  /** Called about once a second with the frame rate and draw counts. */
  onStats: ((s: FrameStats) => void) | null = null;
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(55, 1, 0.3, 4000);
  private readonly sun = new DirectionalLight(0xffffff, 2);
  private readonly hemi = new HemisphereLight(0xbcd0ff, 0x4a4030, 0.8);
  private readonly objects = new Map<ObjectKind, Group>();
  private batches: Batch[] = [];
  private ground: Mesh | null = null;
  private water: Mesh | null = null;
  private readonly sky: Mesh;
  private readonly weather: Mesh;
  private readonly slotMaterials: Material[];
  private groundMaterial: MeshStandardNodeMaterial;
  private waterMaterial: MeshStandardNodeMaterial;
  private features: RenderFeatures;
  // Textures of the layers (albedo; normals) and their mean luminance.
  private readonly layerTex = new Map<Layer, TexNode>();
  private readonly layerNormal = new Map<Layer, TexNode>();
  private readonly layerMean = new Map<Layer, FloatU>();
  private readonly ownTextures = new Map<string, DataTexture>();
  // Sky and weather uniforms.
  private readonly u = {
    top: uniform(new Color()),
    horizon: uniform(new Color()),
    sunDir: uniform(new Vector3(0, 1, 0)),
    sunColor: uniform(new Color()),
    moonDir: uniform(new Vector3(0, -1, 0)),
    stars: uniform(0),
    clouds: uniform(0),
    light: uniform(1),
    time: uniform(0),
    tile: uniform(TILE_OUTDOOR),
    waterShift: uniform(new Vector2()),
    fall: uniform(9),
    flake: uniform(0),
    wind: uniform(0.6),
    // The sun's disc in the sky; off while path tracing (the light already is the sun).
    sunDisc: uniform(1),
    fogColor: uniform(new Color()),
    fogDensity: uniform(0.001),
    // Grass: centre of the patch (snapped to its grid), field and tint of the ground.
    grassCentre: uniform(new Vector2()),
    grassSpacing: uniform(0.3),
    grassRadius: uniform(20),
    terrainHalf: uniform(256),
    terrainCell: uniform(1),
    terrainN: uniform(257),
  };
  private readonly heightNode = texture<'vec4'>(floatTexture(new Float32Array(1), 1));
  private readonly densityNode = texture<'vec4'>(tintTexture(new Uint8Array(1), 1, RedFormat));
  private readonly tintNode = texture<'vec4'>(tintTexture(new Uint8Array(4), 1));
  private grass: Mesh | null = null;
  /** Grass of the current world, computed with the scene in its worker. */
  private grassInput: { height: Float32Array; density: Uint8Array; tint: Uint8Array; n: number } | null = null;
  // Light from the sky: the sky alone, turned into a prefiltered environment map.
  private readonly envScene = new Scene();
  private pmrem: PMREMGenerator | null = null;
  private envTarget: RenderTarget | null = null;
  private envDirty = true;
  private envAt = -1e9;
  private pipeline: RenderPipeline | null = null;
  /** The passes behind the pipeline: freed with it (the pipeline frees only its own quad). */
  private pipelineParts: { dispose(): void }[] = [];
  private target: [number, number, number] = [0, 0, 0];
  private terrain: { height: Float32Array; n: number; size: number; interior: boolean } | null = null;
  private lodDistances: [number, number] = [40, 120];
  private orbit: Orbit = startOrbit(false, 512);
  private limits: OrbitLimits = { half: 256, minDistance: 3, maxDistance: 700, ground: () => 0, clearance: 1.7 };
  private visibility: Visibility = { plant: true, rock: true, building: true, water: true, weather: true };
  private precipitation: Atmosphere['precipitation'] = 'none';
  private quality: Quality;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly motion: boolean;
  private viewDirty = true;
  private dirty = true;
  private visible = true;
  private disposed = false;
  private frames = 0;
  private statsAt = 0;
  private lastStats: FrameStats = { fps: 0, cpuMs: 0, buildMs: 0, drawCalls: 0, triangles: 0 };
  private buildMs = 0;
  private cpuTotal = 0;

  private constructor(renderer: WebGPURenderer, backend: Backend, quality: Quality) {
    this.renderer = renderer;
    this.backend = backend;
    this.quality = quality;
    this.features = RENDER[quality];
    this.motion = !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    for (const k of OBJECT_KINDS) {
      const g = new Group();
      this.objects.set(k, g);
      this.scene.add(g);
    }
    for (const layer of ['ground', 'sand', 'rock', 'paved', 'water', 'bark', 'wood'] as Layer[]) {
      this.layerTex.set(layer, texNode(layer === 'water' ? flatNormal() : white()));
      this.layerNormal.set(layer, texNode(flatNormal()));
      this.layerMean.set(layer, floatUniform(1));
    }
    this.slotMaterials = SLOTS.map((slot) => this.slotMaterial(slot));
    this.groundMaterial = this.makeGroundMaterial(this.features);
    this.waterMaterial = this.makeWaterMaterial(this.features);
    this.sky = this.makeSky();
    this.weather = this.makeWeather(PARTICLES[quality]);
    this.scene.add(this.sky, this.weather);
    this.envScene.add(new Mesh(this.sky.geometry, this.sky.material));
    // Air between the camera and what it sees takes the fog's colour, warmer towards the sun.
    this.scene.fog = null;
    const view = normalize(positionWorld.sub(cameraPosition));
    const towardSun = pow(max(dot(view, this.u.sunDir), 0), 8).mul(smoothstep(-0.1, 0.12, this.u.sunDir.y)) as unknown as Node<'float'>;
    this.scene.fogNode = fog(
      // The typings take a float here; the node is a colour.
      mix(this.u.fogColor, this.u.sunColor, towardSun.mul(0.3)) as unknown as Node,
      densityFogFactor(this.u.fogDensity),
    );
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.bias = -0.0004;
  }

  /** Null when neither WebGPU nor WebGL 2 can draw on this device. */
  static async create(canvas: HTMLCanvasElement, quality: Quality): Promise<WorldViewer | null> {
    try {
      const renderer = new WebGPURenderer({ canvas, antialias: quality !== 'low', alpha: false });
      await renderer.init();
      const backend: Backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
      // Neutral: keeps the colours of the textures (AgX, tried, washed them out).
      renderer.toneMapping = NeutralToneMapping;
      renderer.toneMappingExposure = 1;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      const viewer = new WorldViewer(renderer, backend, quality);
      // WebGPU reports shader and pass errors later, not as exceptions: with
      // occlusion on, such an error turns it off and drawing goes on without it.
      const device = (renderer.backend as { device?: EventTarget }).device;
      device?.addEventListener('uncapturederror', (e) => {
        if (!viewer.pipeline || viewer.photographing) return;
        console.warn('GPU error with ambient occlusion, drawing without it:', (e as Event & { error?: { message?: string } }).error?.message);
        viewer.aoFailed = true;
        viewer.disposePipeline();
        viewer.dirty = true;
      });
      viewer.setQuality(quality);
      viewer.bind(canvas);
      return viewer;
    } catch (e) {
      console.warn('3D view unavailable:', e);
      return null;
    }
  }

  /* ---------- materials ---------- */

  private slotMaterial(slot: Slot): Material {
    const m = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
    const layer = SLOT_LAYER[slot];
    if (layer) {
      const tex = this.layerTex.get(layer) as TexNode;
      const mean = this.layerMean.get(layer) as FloatU;
      // Grain only: the texture's luminance around 1, times the vertex colour.
      const grain = dot(tex.sample(uv()).rgb, LUMA).div(mean);
      m.colorNode = vec3(mix(float(1), grain, 0.85));
    }
    if (slot === 'leaf' || slot === 'plant') m.side = DoubleSide;
    if (slot === 'leaf') {
      // Foliage: the solid clusters are cut by noise into leafy edges and
      // gaps, with light and dark leaves.
      // From the model's own vertices: the gaps stay on the leaves when the wind moves them.
      const p = positionGeometry.mul(2.6);
      const n = mx_fractal_noise_float(p, 2, 2, 0.5, 1);
      m.opacityNode = n.mul(0.5).add(0.62);
      m.alphaTest = 0.5;
      m.colorNode = vec3(n.mul(0.35).add(1));
    }
    if (slot === 'bark' || slot === 'leaf' || slot === 'plant') m.positionNode = this.windNode(slot !== 'bark');
    if (slot === 'window') {
      m.roughness = 0.12;
      m.metalness = 0.4;
    }
    if (slot === 'metal') {
      m.roughness = 0.4;
      m.metalness = 0.8;
    }
    return m;
  }

  /**
   * Trees and plants bend in the wind: the whole plant sways, more at the
   * top (height squared), each at its own phase; leaves also flutter.
   * Instancing is applied first, so `positionLocal` is already in the scene.
   */
  private windNode(flutter: boolean): Vec3Node {
    const y = max(positionGeometry.y, 0);
    const t = this.u.time;
    const phase = positionLocal.x.mul(0.07).add(positionLocal.z.mul(0.05));
    const gust = sin(t.mul(0.31).add(phase.mul(0.5))).mul(0.35).add(1);
    const sway = vec3(sin(t.mul(1.1).add(phase)), 0, cos(t.mul(0.83).add(phase.mul(1.3)))).mul(this.u.wind.mul(gust).mul(y.mul(y).mul(0.0022)));
    if (!flutter) return positionLocal.add(sway);
    const p = positionLocal;
    const leaf = vec3(sin(t.mul(5.3).add(p.x.mul(2.1)).add(p.y.mul(1.7))), sin(t.mul(4.1).add(p.z.mul(2.3))).mul(0.5), cos(t.mul(4.7).add(p.z.mul(1.9)))).mul(this.u.wind.mul(min(y, 6).mul(0.004)));
    return positionLocal.add(sway).add(leaf);
  }

  private makeGroundMaterial(f: RenderFeatures): MeshStandardNodeMaterial {
    const m = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
    const at = positionWorld.xz.div(this.u.tile);
    const tex = (l: Layer): TexNode => this.layerTex.get(l) as TexNode;
    const normals = (l: Layer): TexNode | undefined => (f.tiledNormals ? (this.layerNormal.get(l) as TexNode) : undefined);
    const tiled = (l: Layer, rotate: boolean): { color: Vec3Node; normal: Vec2Node | null } => (f.naturalTiling ? hexTiled(tex(l), at, rotate, normals(l)) : { color: tex(l).sample(at).rgb, normal: null });
    const w = attribute('weights', 'vec4');
    const wn = w.div(max(w.x.add(w.y).add(w.z).add(w.w), 0.001));
    const tint = attribute('tint', 'vec4');
    const n0 = attribute('normal', 'vec3');
    const groundT = tiled('ground', true);
    const sandT = tiled('sand', false);
    const pavedT = tiled('paved', false);
    const g = groundT.color;
    // Grass, forest, dry land and snow take the biome's colour with the soil's grain.
    // The grain is softened (square root, clamped) so pebbles do not glow in the biome's colour.
    const grain = sqrt(clamp(dot(g, LUMA).div(this.layerMean.get('ground') as FloatU), 0.45, 1.6));
    const tinted = tint.rgb.mul(grain);
    const ground = mix(g, tinted, tint.a);
    const rockT = f.naturalTiling ? triplanar(tex('rock'), positionWorld.div(this.u.tile), n0, normals('rock')) : { color: tex('rock').sample(at).rgb, normal: null };
    m.colorNode = ground.mul(wn.x).add(sandT.color.mul(wn.y)).add(rockT.color.mul(wn.z)).add(pavedT.color.mul(wn.w));
    if (f.detailNormals) {
      // The layers' normal maps tilt the ground's normal (x along x, y along z).
      // Medium quality: read once with plain tiling; high: with the same
      // hex-tiling and triplanar draws as the colour (no repetition, no stretching).
      const nt = (l: Layer, own: Vec2Node | null): Vec2Node => own ?? (this.layerNormal.get(l) as TexNode).sample(at).xy.mul(2).sub(1);
      const flat = (v: Vec2Node): Vec3Node => vec3(v.x, 0, v.y);
      const rockN = rockT.normal ?? flat(nt('rock', null));
      const sum = flat(nt('ground', groundT.normal)).mul(wn.x.mul(float(1).sub(tint.a.mul(0.5))))
        .add(flat(nt('sand', sandT.normal)).mul(wn.y))
        .add(rockN.mul(wn.z))
        .add(flat(nt('paved', pavedT.normal)).mul(wn.w));
      m.normalNode = transformNormalToView(normalize(n0.add(sum.mul(0.7))));
    }
    return m;
  }

  private makeWaterMaterial(f: RenderFeatures): MeshStandardNodeMaterial {
    const m = new MeshStandardNodeMaterial({ roughness: 0.05, metalness: 0, transparent: true, opacity: 0.86 });
    m.color = new Color(0.02, 0.085, 0.11);
    // With light from the sky, the water reflects the sky itself (plus a
    // little of the horizon scattered in the water); otherwise the horizon
    // colour stands in for the reflection.
    m.emissiveNode = this.u.horizon.mul(f.skyLight ? 0.1 : 0.22);
    const ripples = this.layerTex.get('water') as TexNode;
    const p = positionWorld.xz.div(9);
    // Two layers of ripples drifting apart.
    const a = ripples.sample(p.add(this.u.waterShift)).rgb;
    const b = ripples.sample(p.mul(0.63).sub(this.u.waterShift.mul(0.7)).add(0.37)).rgb;
    m.normalNode = normalMap(a.add(b).mul(0.5), vec2(0.55, 0.55));
    return m;
  }

  private makeSky(): Mesh {
    const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
    m.fog = false;
    const dir = normalize(positionLocal);
    const up = max(dir.y, 0);
    const base = mix(this.u.horizon, this.u.top, pow(up, 0.5));
    const toSun = max(dot(dir, this.u.sunDir), 0);
    const glow = pow(toSun, 900).mul(30).mul(this.u.sunDisc).add(pow(toSun, 10).mul(0.35)).mul(smoothstep(-0.12, 0.02, this.u.sunDir.y));
    const moon = smoothstep(0.99955, 0.9998, dot(dir, this.u.moonDir)).mul(0.9);
    // Stars: a few cells of a fine grid on the sphere light up.
    const cell = dir.mul(260).floor().add(300);
    const seed = cell.x.add(cell.y.mul(613)).add(cell.z.mul(377_411));
    const star = step(0.9975, hash(seed)).mul(this.u.stars).mul(smoothstep(0, 0.1, dir.y));
    // Clouds: fractal noise on a plane over the scene, drifting slowly.
    const plane = dir.xz.div(dir.y.add(0.12)).mul(0.7).add(vec2(this.u.time.mul(0.004), 0));
    const n = mx_fractal_noise_float(vec3(plane, 0), 3, 2, 0.5, 1).mul(0.5).add(0.5);
    const cover = smoothstep(float(1).sub(this.u.clouds.mul(0.8)), float(1.15).sub(this.u.clouds.mul(0.75)), n).mul(smoothstep(0, 0.12, dir.y));
    const cloudColor = mix(this.u.horizon.mul(0.9), vec3(1, 1, 1), this.u.light.mul(0.75)).add(this.u.sunColor.mul(0.06));
    const clear = base.add(this.u.sunColor.mul(glow)).add(vec3(0.85, 0.87, 0.9).mul(moon)).add(vec3(star));
    m.colorNode = mix(clear, cloudColor, cover.mul(this.u.clouds.mul(0.4).add(0.6)));
    const sky = new Mesh(new SphereGeometry(1, 48, 24), m);
    sky.frustumCulled = false;
    sky.renderOrder = -1;
    return sky;
  }

  /** Rain or snow: quads that fall in a box following the camera, all moved on the GPU. */
  private makeWeather(count: number): Mesh {
    const corner = new Float32Array(count * 4 * 2);
    const seed = new Float32Array(count * 4);
    const index = new Uint32Array(count * 6);
    const C = [-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 1];
    for (let i = 0; i < count; i++) {
      corner.set(C, i * 8);
      seed.fill(i, i * 4, i * 4 + 4);
      index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const g = new BufferGeometry();
    g.setAttribute('corner', new BufferAttribute(corner, 2));
    g.setAttribute('seed', new BufferAttribute(seed, 1));
    // Three.js needs a position attribute; the shader computes the real one.
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 12), 3));
    g.setIndex(new BufferAttribute(index, 1));
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const box = float(36);
    const i = attribute('seed', 'float').toUint();
    const base = vec3(hash(i), hash(i.add(7919)), hash(i.add(104_729))).mul(box);
    const sway = this.u.flake.mul(this.u.time.mul(0.7).add(attribute('seed', 'float')).sin()).mul(0.6);
    const moved = base.sub(vec3(sway, this.u.time.mul(this.u.fall), 0)).sub(cameraPosition);
    const centre = fract(moved.div(box)).sub(0.5).mul(box).add(cameraPosition);
    const k = attribute('corner', 'vec2');
    const look = cameraPosition.sub(centre);
    const right = normalize(vec3(look.z, 0, look.x.negate()));
    // Rain: long thin streaks; snow: small square flakes.
    const width = mix(float(0.018), float(0.07), this.u.flake);
    const height = mix(float(0.55), float(0.07), this.u.flake);
    m.positionNode = centre.add(right.mul(k.x.mul(width))).add(vec3(0, k.y.mul(height), 0));
    const round = float(1).sub(smoothstep(0.2, 0.5, vec2(k.x, k.y.sub(0.5)).length())).max(float(1).sub(this.u.flake));
    m.colorNode = vec4(mix(vec3(0.72, 0.78, 0.88), vec3(1, 1, 1), this.u.flake), mix(float(0.32), float(0.9), this.u.flake).mul(round));
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.visible = false;
    return mesh;
  }

  /**
   * Grass: blades on a square grid that follows the view, each cell jittered
   * and kept or not by the grass density under it; the height comes from
   * the terrain. All placed on the GPU: nothing to compute when the camera
   * moves. Blades fade out towards the edge and when seen from afar.
   */
  private makeGrass(count: number): Mesh {
    const side = Math.max(2, Math.floor(Math.sqrt(count)));
    const blades = side * side;
    const SHAPE = [-1, 0, 1, 0, -0.7, 0.45, 0.7, 0.45, 0, 1];
    const shape = new Float32Array(blades * 10);
    const blade = new Float32Array(blades * 5);
    const index = new Uint32Array(blades * 9);
    for (let i = 0; i < blades; i++) {
      shape.set(SHAPE, i * 10);
      blade.fill(i, i * 5, i * 5 + 5);
      const v = i * 5;
      index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2, v + 2, v + 3, v + 4], i * 9);
    }
    const g = new BufferGeometry();
    g.setAttribute('shape', new BufferAttribute(shape, 2));
    g.setAttribute('blade', new BufferAttribute(blade, 1));
    g.setAttribute('position', new BufferAttribute(new Float32Array(blades * 15), 3));
    g.setIndex(new BufferAttribute(index, 1));

    const u = this.u;
    const id = attribute('blade', 'float');
    const cell = vec2(id.mod(side), floor(id.div(side))).sub(Math.floor(side / 2)).add(u.grassCentre);
    const seed = cell.x.add(cell.y.mul(2003)).add(8_388_608).toUint();
    const pos = cell.add(vec2(hash(seed), hash(seed.add(1)))).mul(u.grassSpacing);
    // Height: four texels of the terrain, blended; density: filtered by the GPU.
    const gp = pos.add(u.terrainHalf).div(u.terrainCell);
    const i0 = floor(gp);
    const fr = fract(gp);
    const last = u.terrainN.sub(1);
    const at = (dx: number, dy: number): Node<'float'> => this.heightNode.load(ivec2(clamp(i0.x.add(dx), 0, last).toInt(), clamp(i0.y.add(dy), 0, last).toInt())).x;
    const ground = mix(mix(at(0, 0), at(1, 0), fr.x), mix(at(0, 1), at(1, 1), fr.x), fr.y);
    const texel = gp.add(0.5).div(u.terrainN);
    const field = vec2(ground, this.densityNode.sample(texel).x);
    const centre = u.grassCentre.mul(u.grassSpacing);
    const fade = float(1).sub(smoothstep(u.grassRadius.mul(0.6), u.grassRadius, pos.sub(centre).length()));
    const inside = step(abs(pos.x), u.terrainHalf).mul(step(abs(pos.y), u.terrainHalf));
    const present = step(hash(seed.add(2)), field.y).mul(inside).mul(fade).mul(this.grassFade);
    const tall = hash(seed.add(3)).mul(0.3).add(0.16).mul(field.y.mul(0.45).add(0.55)).mul(present);
    const width = hash(seed.add(4)).mul(0.05).add(0.045).mul(present);
    const angle = hash(seed.add(5)).mul(Math.PI * 2);
    const dir = vec2(cos(angle), sin(angle));
    const across = vec2(dir.y.negate(), dir.x);
    const k = attribute('shape', 'vec2');
    const t = k.y;
    const gust = sin(u.time.mul(1.9).add(pos.x.mul(0.35)).add(pos.y.mul(0.22))).mul(0.5).add(0.6);
    const bend = vec2(0.8, 0.6).mul(gust.mul(u.wind).mul(0.45)).add(dir.mul(0.25)).mul(tall).mul(t.mul(t));
    const o = k.x.mul(width).mul(float(1).sub(t.mul(0.85)));
    const m = new MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0, side: DoubleSide });
    m.positionNode = vec3(pos.x.add(across.x.mul(o)).add(bend.x), field.x.add(t.mul(tall)), pos.y.add(across.y.mul(o)).add(bend.y));
    // Colour of the biome under the blade, darker at the root, lighter and warmer at the tip.
    const tint = this.tintNode.sample(texel).rgb;
    // Root as dark as the ground under it, tip lighter: the blades merge into the soil.
    const shade = t.mul(0.45).add(0.8).mul(hash(seed.add(6)).mul(0.25).add(0.88));
    m.colorNode = varying(mix(tint, tint.mul(vec3(1.25, 1.15, 0.7)), t.mul(0.35)).mul(shade));
    // Mostly upward normals: blades take the light like the ground they cover.
    m.normalNode = transformNormalToView(normalize(varying(vec3(dir.x.mul(0.3), 1, dir.y.mul(0.3)))));
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  private readonly grassFade = uniform(1);

  /** Grass for the current world and quality (none indoors, in low quality, or without green soil). */
  private buildGrass(): void {
    if (this.grass) {
      this.grass.removeFromParent();
      this.grass.geometry.dispose();
      (this.grass.material as Material).dispose();
      this.grass = null;
    }
    const f = this.features;
    const gi = this.grassInput;
    if (!gi || !this.terrain || f.grassBlades === 0) return;
    this.setOwn('grass-height', floatTexture(new Float32Array(gi.height), gi.n), this.heightNode);
    this.setOwn('grass-density', tintTexture(gi.density, gi.n, RedFormat), this.densityNode);
    this.setOwn('grass-tint', tintTexture(gi.tint, gi.n), this.tintNode);
    const { size, n } = this.terrain;
    this.u.terrainHalf.value = size / 2;
    this.u.terrainCell.value = size / (n - 1);
    this.u.terrainN.value = n;
    const side = Math.max(2, Math.floor(Math.sqrt(f.grassBlades)));
    this.u.grassRadius.value = f.grassRadius;
    this.u.grassSpacing.value = (2 * f.grassRadius) / side;
    this.grass = this.makeGrass(f.grassBlades);
    (this.objects.get('plant') as Group).add(this.grass);
    this.viewDirty = true;
  }

  /** Puts a texture of ours in a node, freeing the one it replaces. */
  private setOwn(key: string, tex: DataTexture, node: TexNode): void {
    node.value = tex;
    this.ownTextures.get(key)?.dispose();
    this.ownTextures.set(key, tex);
  }

  /* ---------- content ---------- */

  setQuality(q: Quality): void {
    if (this.defer('quality', () => this.setQuality(q))) return;
    this.applyQuality(q);
  }

  private applyQuality(q: Quality): void {
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(PIXEL_RATIO[q], globalThis.devicePixelRatio || 1));
    const f = RENDER[q];
    if (f !== this.features) {
      this.features = f;
      const ground = this.makeGroundMaterial(f);
      const water = this.makeWaterMaterial(f);
      this.groundMaterial.dispose();
      this.waterMaterial.dispose();
      this.groundMaterial = ground;
      this.waterMaterial = water;
      if (this.ground) {
        this.ground.material = ground;
        this.ground.castShadow = f.groundShadows;
      }
      if (this.water) this.water.material = water;
      this.buildGrass();
    }
    if (f.ambientOcclusion !== (this.pipeline !== null)) this.setupPipeline();
    this.applyLight();
    this.dirty = true;
  }

  /** Light from the sky outdoors only: indoors, the room hides the sky. */
  private skyLit(): boolean {
    return this.features.skyLight && this.terrain?.interior !== true;
  }

  /** Shadows, sky light and ambient light for the current quality and scene. */
  private applyLight(): void {
    const f = this.features;
    this.sun.castShadow = f.shadowMap > 0;
    const shadow = this.sun.shadow;
    if (f.shadowMap > 0 && shadow.mapSize.x !== f.shadowMap) {
      // Three resizes its shadow map by itself at the next frame.
      shadow.mapSize.set(f.shadowMap, f.shadowMap);
    }
    this.framedRange = 0;
    this.frameShadow();
    if (!this.skyLit()) {
      this.scene.environment = null;
      this.envTarget?.dispose();
      this.envTarget = null;
    } else {
      this.envDirty = true;
    }
    this.hemi.intensity = this.ambient * 1.6 * (this.skyLit() ? 0.3 : 1);
    this.viewDirty = true;
  }

  private ambient = 0.5;

  private shadowRange(): number {
    const r = shadowRangeFor(this.orbit.distance, this.features.shadowRange);
    return this.terrain?.interior ? Math.min(r, this.terrain.size * 0.75) : r;
  }

  private framedRange = 0;

  /** Fits the shadow camera to the current range (only when it changes). */
  private frameShadow(): void {
    const f = this.features;
    if (f.shadowMap === 0) return;
    const r = this.shadowRange();
    if (r === this.framedRange) return;
    this.framedRange = r;
    const shadow = this.sun.shadow;
    const cam = shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.far = r * 6 + 600;
    cam.updateProjectionMatrix();
    shadow.normalBias = ((2 * r) / f.shadowMap) * 1.5;
  }

  /** High quality: ambient occlusion, with a pass for depth and normals first. */
  private disposePipeline(): void {
    this.pipeline?.dispose();
    for (const part of this.pipelineParts) part.dispose();
    this.pipeline = null;
    this.pipelineParts = [];
  }

  /** Set when the GPU reported an error with ambient occlusion on: it stays off. */
  private aoFailed = false;

  private setupPipeline(): void {
    this.disposePipeline();
    if (!this.features.ambientOcclusion || this.aoFailed) return;
    try {
      const pre = pass(this.scene, this.camera);
      pre.setMRT(mrt({ output: normalView }));
      const occlusion = ao(pre.getTextureNode('depth'), pre.getTextureNode(), this.camera);
      occlusion.resolutionScale = 0.5;
      const beauty = pass(this.scene, this.camera);
      beauty.contextNode = builtinAOContext(occlusion.getTextureNode().sample(screenUV).r);
      const pipeline = new RenderPipeline(this.renderer);
      pipeline.outputNode = beauty;
      this.pipeline = pipeline;
      this.pipelineParts = [pre, occlusion, beauty];
    } catch (e) {
      console.warn('Ambient occlusion unavailable:', e);
    }
  }

  /** The sky alone, prefiltered: the light and reflections it gives the scene. */
  private updateSkyLight(time: number): void {
    this.envDirty = false;
    this.envAt = time;
    this.pmrem ??= new PMREMGenerator(this.renderer);
    const target = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 100);
    this.envTarget?.dispose();
    this.envTarget = target;
    this.scene.environment = target.texture;
    this.scene.environmentIntensity = 0.6;
    this.dirty = true;
  }

  /** Replaces the texture of a layer (albedo; normals for the water). */
  setLayer(layer: Layer, r: Resource): void {
    if (this.defer(`layer-${layer}`, () => this.setLayer(layer, r))) return;
    const size = Number(r.meta['width']);
    const src = (layer === 'water' ? r.data['normal'] : r.data['albedo']) as Uint8Array | undefined;
    if (!src || !(size > 0)) return;
    const data = new Uint8Array(src);
    const tex = dataTexture(data, size, layer !== 'water');
    const node = this.layerTex.get(layer);
    if (!node) return;
    this.setOwn(layer, tex, node);
    if (layer !== 'water') {
      (this.layerMean.get(layer) as FloatU).value = meanLuminance(data);
      const normal = r.data['normal'] as Uint8Array | undefined;
      if (normal) this.setOwn(`${layer}-normal`, dataTexture(new Uint8Array(normal), size, false), this.layerNormal.get(layer) as TexNode);
    }
    this.dirty = true;
  }

  /** Builds the ground and the objects of a computed environment. */
  setWorld(terrain: Resource, env: Resource): void {
    if (this.defer('world', () => this.setWorld(terrain, env))) return;
    const started = performance.now();
    this.clearWorld();
    const n = Number(terrain.meta['n']);
    const size = Number(terrain.meta['size']);
    const height = terrain.data['height'] as Float32Array;
    const interior = terrain.meta['template'] === 'interior';
    this.terrain = { height, n, size, interior };
    this.u.tile.value = interior ? TILE_INDOOR : TILE_OUTDOOR;
    this.lodDistances = (env.meta['lodDistances'] as [number, number] | undefined) ?? [40, 120];

    // Ground: a grid of n × n vertices.
    const half = size / 2;
    const cell = size / (n - 1);
    const position = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = (j * n + i) * 3;
        position[k] = -half + i * cell;
        position[k + 1] = height[j * n + i] as number;
        position[k + 2] = -half + j * cell;
      }
    }
    const index = new Uint32Array((n - 1) * (n - 1) * 6);
    let o = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        index[o++] = a;
        index[o++] = a + n;
        index[o++] = a + 1;
        index[o++] = a + 1;
        index[o++] = a + n;
        index[o++] = a + n + 1;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(env.data['groundNormal'] as Float32Array, 3));
    g.setAttribute('tint', new BufferAttribute(env.data['groundTint'] as Uint8Array, 4, true));
    g.setAttribute('weights', new BufferAttribute(env.data['groundWeights'] as Uint8Array, 4, true));
    g.setIndex(new BufferAttribute(index, 1));
    g.computeBoundingSphere();
    this.ground = new Mesh(g, this.groundMaterial);
    this.ground.receiveShadow = true;
    this.ground.castShadow = this.features.groundShadows;
    this.scene.add(this.ground);

    // Water: a plane at the water level, to the horizon around an island.
    const level = terrain.meta['waterLevel'] as number | null;
    if (level !== null && level !== undefined) {
      const span = terrain.meta['template'] === 'island' ? size * 8 : size;
      const plane = new PlaneGeometry(span, span, 1, 1);
      plane.rotateX(-Math.PI / 2);
      this.water = new Mesh(plane, this.waterMaterial);
      this.water.position.y = level;
      this.water.visible = this.visibility.water;
      this.scene.add(this.water);
    }

    // Objects: per model and level of detail, one instanced mesh.
    const data = env.data;
    const color = new Uint8Array((data['color'] as Uint8Array).length);
    (data['color'] as Uint8Array).forEach((v, i) => {
      color[i] = TO_LINEAR[v] as number;
    });
    const instances = data['instances'] as Float32Array;
    for (const p of env.meta['prototypes'] as unknown as ProtoMeta[]) {
      if (p.instanceCount === 0) continue;
      const meshes = p.lods.map((l) => {
        const geo = new BufferGeometry();
        const v0 = l.vertexStart;
        const v1 = v0 + l.vertexCount;
        geo.setAttribute('position', new BufferAttribute((data['position'] as Float32Array).slice(v0 * 3, v1 * 3), 3));
        geo.setAttribute('normal', new BufferAttribute((data['normal'] as Float32Array).slice(v0 * 3, v1 * 3), 3));
        geo.setAttribute('uv', new BufferAttribute((data['uv'] as Float32Array).slice(v0 * 2, v1 * 2), 2));
        geo.setAttribute('color', new BufferAttribute(color.slice(v0 * 3, v1 * 3), 3, true));
        geo.setIndex(new BufferAttribute((data['index'] as Uint32Array).slice(l.indexStart, l.indexStart + l.indexCount), 1));
        for (const grp of l.groups) geo.addGroup(grp.start, grp.count, SLOTS.indexOf(grp.slot));
        const mesh = new InstancedMesh(geo, this.slotMaterials, p.instanceCount);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.count = 0;
        return mesh;
      }) as [InstancedMesh, InstancedMesh, InstancedMesh];
      const group = this.objects.get(p.kind as ObjectKind);
      group?.add(...meshes);
      this.batches.push({
        proto: p,
        meshes,
        out: { matrices: [meshes[0].instanceMatrix.array as Float32Array, meshes[1].instanceMatrix.array as Float32Array, meshes[2].instanceMatrix.array as Float32Array], counts: [0, 0, 0] },
      });
    }
    this.instances = instances;
    const density = env.data['groundGrass'] as Uint8Array | undefined;
    this.grassInput = env.meta['grass'] === true && density ? { height, density, tint: env.data['groundTint'] as Uint8Array, n } : null;

    // Camera: around the centre, kept above the ground.
    const ground = (x: number, z: number): number => heightAt(height, n, size, x, z);
    this.limits = {
      half,
      minDistance: interior ? 1.5 : 4,
      maxDistance: interior ? size * 1.6 : size * 1.3,
      ground,
      clearance: interior ? 1.2 : 1.7,
    };
    const lo = Number(terrain.meta['minHeight'] ?? 0);
    const hi = Number(terrain.meta['maxHeight'] ?? 0);
    this.orbit = startOrbit(interior, size);
    if (!interior && hi - lo > 80) this.orbit = { ...this.orbit, distance: Math.min(size * 0.5, this.orbit.distance * 1.8), pitch: 0.38 };
    this.camera.near = interior ? 0.05 : 0.3;
    this.camera.far = interior ? 200 : Math.max(2500, size * 5);
    this.camera.updateProjectionMatrix();
    this.buildGrass();
    this.applyLight();
    this.applyWeather();
    this.applyVisibility();
    this.viewDirty = true;
    this.dirty = true;
    this.buildMs = Math.round((performance.now() - started) * 10) / 10;
  }

  private instances: Float32Array = new Float32Array(0);

  private clearWorld(): void {
    for (const b of this.batches) {
      for (const m of b.meshes) {
        m.removeFromParent();
        m.geometry.dispose();
        m.dispose();
      }
    }
    this.batches = [];
    if (this.ground) {
      this.ground.removeFromParent();
      this.ground.geometry.dispose();
      this.ground = null;
    }
    if (this.water) {
      this.water.removeFromParent();
      this.water.geometry.dispose();
      this.water = null;
    }
    this.grassInput = null;
    this.buildGrass();
  }

  setAtmosphere(a: Atmosphere): void {
    if (this.defer('atmosphere', () => this.setAtmosphere(a))) return;
    this.u.top.value.copy(lit(a.skyTop));
    this.u.horizon.value.copy(lit(a.skyHorizon));
    this.u.sunDir.value.set(...a.sun);
    this.u.moonDir.value.set(...a.moon);
    this.u.sunColor.value.copy(lit(a.sunColor));
    this.u.stars.value = a.stars;
    this.u.clouds.value = a.clouds;
    this.u.light.value = Math.min(1, a.sunIntensity / 2.5 + a.ambientIntensity * 0.3);
    // The light comes from the sun by day, from the moon by night.
    const byDay = a.sun[1] > -0.02;
    const d = byDay ? a.sun : a.moon;
    this.lightDir.set(d[0], Math.max(0.05, d[1]), d[2]);
    // Never exactly overhead: the shadow camera keeps a stable orientation.
    if (Math.hypot(this.lightDir.x, this.lightDir.z) < 0.12 * this.lightDir.length()) this.lightDir.x += 0.12 * this.lightDir.length();
    this.aimSun();
    this.sun.color.copy(byDay ? lit(a.sunColor) : new Color(0.55, 0.62, 0.8));
    this.sun.intensity = byDay ? a.sunIntensity : 0.12;
    this.hemi.color.copy(lit(a.ambient));
    this.hemi.groundColor.copy(lit(a.ambient).multiplyScalar(0.45));
    this.ambient = a.ambientIntensity;
    this.hemi.intensity = a.ambientIntensity * 1.6 * (this.skyLit() ? 0.3 : 1);
    this.u.fogColor.value.copy(lit(a.fogColor));
    this.atmosphere = a;
    this.applyWeather();
    this.envDirty = true;
    this.renderer.setClearColor(lit(a.skyHorizon));
    this.precipitation = a.precipitation;
    this.u.flake.value = a.precipitation === 'snow' ? 1 : 0;
    this.u.fall.value = a.precipitation === 'snow' ? 1.2 : 11;
    this.applyVisibility();
    this.dirty = true;
  }

  private atmosphere: Atmosphere | null = null;

  /** Wind and fog depend on the weather and on the scene (none indoors): set again when either changes. */
  private applyWeather(): void {
    const a = this.atmosphere;
    if (!a) return;
    const indoor = this.terrain?.interior === true;
    // Wind: stronger with clouds and rain, still in fog.
    this.u.wind.value = indoor ? 0 : a.precipitation === 'rain' ? 1.5 : 0.45 + a.clouds * 0.5 - (a.fogDensity > 0.01 ? 0.3 : 0);
    this.fogDensity = indoor ? 0 : a.fogDensity;
    this.applyFog();
  }

  setVisibility(v: Visibility): void {
    if (this.defer('visibility', () => this.setVisibility(v))) return;
    this.visibility = v;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const v = this.visibility;
    const indoor = this.terrain?.interior === true;
    (this.objects.get('plant') as Group).visible = v.plant;
    (this.objects.get('rock') as Group).visible = v.rock;
    (this.objects.get('building') as Group).visible = v.building;
    (this.objects.get('furniture') as Group).visible = v.building;
    if (this.water) this.water.visible = v.water;
    this.weather.visible = v.weather && !indoor && this.precipitation !== 'none';
    this.sky.visible = true;
    this.dirty = true;
  }

  /* ---------- view ---------- */

  private bind(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const pts = [...this.pointers.values()];
      if (this.pointers.size === 1) {
        // Right button or Shift: slide; otherwise turn.
        if (e.buttons === 2 || e.shiftKey) this.orbit = slide(this.orbit, e.clientX - prev.x, e.clientY - prev.y, this.limits, canvas.clientHeight);
        else this.orbit = turn(this.orbit, e.clientX - prev.x, e.clientY - prev.y);
      } else if (this.pointers.size === 2) {
        const other = pts.find((p) => p !== prev) as { x: number; y: number };
        const before = Math.hypot(prev.x - other.x, prev.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (before > 1 && after > 1) this.orbit = zoom(this.orbit, before / after, this.limits);
        this.orbit = slide(this.orbit, (e.clientX - prev.x) / 2, (e.clientY - prev.y) / 2, this.limits, canvas.clientHeight);
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.viewDirty = true;
    });
    const stop = (e: PointerEvent): void => {
      this.pointers.delete(e.pointerId);
    };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.orbit = zoom(this.orbit, Math.exp(e.deltaY * 0.0012), this.limits);
        this.viewDirty = true;
      },
      { passive: false },
    );
    canvas.addEventListener('keydown', (e) => {
      const next = keyMove(this.orbit, e.key.length === 1 ? e.key.toLowerCase() : e.key, this.limits, canvas.clientHeight);
      if (!next) return;
      e.preventDefault();
      this.orbit = next;
      this.viewDirty = true;
    });
    let last = 0;
    void this.renderer.setAnimationLoop((time) => {
      const dt = last ? Math.min(0.1, (time - last) / 1000) : 0;
      last = time;
      if (this.disposed || !this.visible || !this.terrain || this.photographing) return;
      if (this.motion) {
        this.u.time.value += dt;
        this.u.waterShift.value.set(this.u.time.value * 0.011, this.u.time.value * 0.007);
        this.dirty = true;
      }
      const t0 = performance.now();
      if (this.viewDirty) this.placeCamera();
      if (this.envDirty && this.skyLit() && time - this.envAt > 350) this.updateSkyLight(time);
      if (!this.dirty) return;
      this.dirty = false;
      if (this.pipeline) {
        try {
          this.pipeline.render();
        } catch (e) {
          console.warn('Ambient occlusion failed, drawing without it:', e);
          this.disposePipeline();
        }
      } else this.renderer.render(this.scene, this.camera);
      this.cpuTotal += performance.now() - t0;
      this.frames++;
      if (time - this.statsAt >= 1000) {
        const info = this.renderer.info.render;
        this.lastStats = {
          fps: Math.round((this.frames * 1000) / Math.max(1, time - this.statsAt)),
          cpuMs: Math.round((this.cpuTotal / Math.max(1, this.frames)) * 10) / 10,
          buildMs: this.buildMs,
          drawCalls: info.drawCalls,
          triangles: info.triangles,
        };
        this.frames = 0;
        this.cpuTotal = 0;
        this.statsAt = time;
        this.onStats?.(this.lastStats);
      }
    });
  }

  private readonly frustum = new Frustum();
  private readonly projView = new Matrix4();

  /** Moves the camera and chooses what is drawn at which level of detail. */
  private placeCamera(): void {
    this.viewDirty = false;
    const { eye, target } = cameraPose(this.orbit, this.limits);
    this.target = target;
    const spacing = this.u.grassSpacing.value;
    this.u.grassCentre.value.set(Math.round(target[0] / spacing), Math.round(target[2] / spacing));
    // Grass blades would only shimmer from afar.
    this.grassFade.value = 1 - Math.min(1, Math.max(0, (this.orbit.distance - 70) / 80));
    if (this.grass) this.grass.visible = this.grassFade.value > 0;
    this.camera.position.set(...eye);
    this.camera.lookAt(...target);
    this.camera.updateMatrixWorld();
    this.applyFog();
    this.sky.position.copy(this.camera.position);
    this.sky.scale.setScalar(this.camera.far * 0.9);
    this.aimSun();
    this.projView.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projView);
    const planes: Plane[] = this.frustum.planes.map((p) => [p.normal.x, p.normal.y, p.normal.z, p.constant]);
    this.assignAll(eye, planes);
    this.dirty = true;
  }

  private fogDensity = 0.001;
  /** Direction towards the light (sun by day, moon by night). */
  private readonly lightDir = new Vector3(0, 1, 0);

  /**
   * The light keeps its direction and follows the point looked at; its
   * shadow map moves by whole texels, so shadows do not shimmer.
   */
  private aimSun(): void {
    const f = this.features;
    this.frameShadow();
    const r = this.shadowRange();
    const c = f.shadowMap > 0 ? shadowCentre(this.target, [this.lightDir.x, this.lightDir.y, this.lightDir.z], r, f.shadowMap) : this.target;
    this.sun.target.position.set(...c);
    this.sun.target.updateMatrixWorld();
    this.sun.position.set(...c).addScaledVector(this.lightDir, r * 3 + 300);
  }

  /**
   * Fog thins when the camera stands far back (large mountains), so the
   * weather never hides the whole scene: at most down to 35 % of its density.
   */
  private applyFog(): void {
    this.u.fogDensity.value = this.fogDensity * Math.min(1, Math.max(0.35, 220 / Math.max(1, this.orbit.distance)));
  }

  /* ---------- final photo (SPEC § 5.3b) ---------- */

  private photographing = false;
  /** Changes asked for during a photo, applied once the preview is back. */
  private deferred = new Map<string, () => void>();

  /** True when the change must wait for the photo (it is then kept for later). */
  private defer(key: string, apply: () => void): boolean {
    if (!this.photographing) return false;
    this.deferred.set(key, apply);
    return true;
  }

  /** Level of detail of every instance, culled by these planes (none: all of them). */
  private assignAll(eye: [number, number, number], planes: Plane[]): void {
    for (const b of this.batches) {
      assignLods(b.proto, this.instances, INSTANCE_STRIDE, eye, planes, this.lodDistances, b.out);
      b.meshes.forEach((m, i) => {
        m.count = b.out.counts[i] as number;
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, m.count * 16);
        m.instanceMatrix.needsUpdate = true;
      });
    }
  }

  /**
   * Computes a photo of the current view. The preview stops meanwhile;
   * changes asked for in the meantime (hour, weather, quality, world) are
   * applied afterwards. Throws an AbortError when `signal` aborts.
   */
  async photo(req: PhotoRequest): Promise<Photo> {
    if (this.photographing) throw new Error('Une photo est déjà en cours.');
    if (!this.terrain) throw new Error('Aucun décor à photographier.');
    this.photographing = true;
    const t0 = performance.now();
    const toneMapping = this.renderer.toneMapping;
    const quality = this.quality;
    const developer = createDeveloper();
    // GPU errors during the photo (memory, shaders) fail it instead of giving a wrong picture.
    const device = (this.renderer.backend as { device?: EventTarget }).device;
    const onGpuError = (e: Event): void => {
      this.gpuFailure ??= new Error((e as Event & { error?: { message?: string } }).error?.message ?? 'erreur du GPU');
    };
    this.gpuFailure = null;
    device?.addEventListener('uncapturederror', onGpuError);
    let fallbackReason: string | null = this.backend === 'webgpu' ? null : 'WebGPU indisponible sur ce navigateur';
    try {
      // Slow by design: every effect of the high quality, whatever the preview's.
      if (quality !== 'high') this.applyQuality('high');
      if (this.skyLit()) this.updateSkyLight(performance.now());
      // The photo's frame decides what is drawn (levels of detail, culling).
      this.camera.aspect = req.width / req.height;
      this.camera.updateProjectionMatrix();
      this.placeCamera();
      this.renderer.toneMapping = NoToneMapping;
      developer.start(req.width, req.height);
      if (req.method === 'auto' && this.backend === 'webgpu') {
        try {
          await this.pathTrace(req, developer);
          return await this.finish(developer, req, 'pathtracer', req.passes.pathtracer, t0, null);
        } catch (e) {
          if ((e as Error).name === 'AbortError') throw e;
          console.warn('Path tracer failed, photo by accumulation:', e);
          fallbackReason = `le lancer de rayons a échoué (${(e as Error).message || String(e)})`;
          this.gpuFailure = null;
          // Back to the frame's culling: the path tracer kept every instance.
          this.placeCamera();
          developer.start(req.width, req.height);
        }
      }
      await this.accumulatePhoto(req, developer);
      return await this.finish(developer, req, 'accumulation', req.passes.accumulation, t0, fallbackReason);
    } finally {
      device?.removeEventListener('uncapturederror', onGpuError);
      developer.dispose();
      this.photographing = false;
      if (!this.disposed) {
        this.renderer.setRenderTarget(null);
        this.renderer.toneMapping = toneMapping;
        if (this.quality !== quality) this.applyQuality(quality);
        this.camera.clearViewOffset();
        const size = this.renderer.getSize(new Vector2());
        this.camera.aspect = size.x / Math.max(1, size.y);
        this.camera.updateProjectionMatrix();
        const later = [...this.deferred.values()];
        this.deferred.clear();
        this.envDirty = true;
        this.viewDirty = true;
        this.dirty = true;
        // Changes asked for meanwhile; one failing does not lose the photo or the others.
        for (const apply of later) {
          try {
            apply();
          } catch (e) {
            console.warn('Change made during the photo failed:', e);
          }
        }
      }
    }
  }

  private async finish(developer: Developer, req: PhotoRequest, method: PhotoMethod, passes: number, t0: number, fallbackReason: string | null): Promise<Photo> {
    // WebGL reads rows from the bottom; WebGPU from the top.
    const png = await abortable(developer.develop(method === 'pathtracer' ? 1 : passes, this.backend === 'webgl2'), req.signal);
    this.checkAbort(req.signal);
    return { png, width: req.width, height: req.height, method, passes, ms: Math.round(performance.now() - t0), fallbackReason };
  }

  private async readInto(rt: ColorTarget, developer: Developer): Promise<void> {
    const data = (await this.renderer.readRenderTargetPixelsAsync(rt, 0, 0, rt.width, rt.height)) as unknown as Float32Array | Uint16Array;
    // The developer takes the array over: a copy when it views a larger buffer.
    developer.add(data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data : data.slice());
  }

  private gpuFailure: Error | null = null;

  private checkAbort(signal?: AbortSignal): void {
    if (signal?.aborted || this.disposed) throw new DOMException('Photo stopped', 'AbortError');
    if (this.gpuFailure) throw this.gpuFailure;
  }

  /**
   * Fallback: frames of the preview shifted by a fraction of a pixel (smooth
   * edges) with the light moved across a small disc (soft shadows), summed in
   * the developer's worker.
   */
  private async accumulatePhoto(req: PhotoRequest, developer: Developer): Promise<void> {
    const { width, height } = req;
    const n = req.passes.accumulation;
    const rt = new ColorTarget(width, height, { type: HalfFloatType });
    const light = this.lightDir.clone();
    const u = new Vector3().crossVectors(light, Math.abs(light.y) < 0.95 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize();
    const v = new Vector3().crossVectors(light, u);
    try {
      for (const [i, j] of photoJitter(req.seed, n).entries()) {
        this.checkAbort(req.signal);
        this.camera.setViewOffset(width, height, j.dx, j.dy, width, height);
        this.lightDir.copy(light).addScaledVector(u, j.lx * SUN_SPREAD).addScaledVector(v, j.ly * SUN_SPREAD).normalize();
        this.aimSun();
        this.renderer.setRenderTarget(rt);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setRenderTarget(null);
        await this.readInto(rt, developer);
        req.onProgress?.(i + 1, n, 'accumulation');
        await nextFrame();
      }
    } finally {
      this.lightDir.copy(light);
      if (!this.disposed) this.aimSun();
      rt.dispose();
    }
  }

  /**
   * Path tracing with three-gpu-pathtracer (WebGPU): the sky becomes the
   * environment, the sun stays a light; the preview-only parts (sky dome,
   * particles, grass blades, ambient fill) are hidden meanwhile, and every
   * instance is kept, even out of frame (shadows, reflections).
   */
  private async pathTrace(req: PhotoRequest, developer: Developer): Promise<void> {
    const [{ WebGPUPathTracer }, { GenerateMeshBVHWorker }] = await Promise.all([import('three-gpu-pathtracer/webgpu'), import('three-mesh-bvh/worker')]);
    this.checkAbort(req.signal);
    const { width, height } = req;
    const hidden = [this.sky, this.weather, this.hemi, ...(this.grass ? [this.grass] : [])].filter((o) => o.visible);
    const env = { environment: this.scene.environment, background: this.scene.background, intensity: this.scene.environmentIntensity };
    const cube = new CubeRenderTarget(256, { type: HalfFloatType });
    const cubeCamera = new CubeCamera(0.05, 10, cube);
    const tracer = new WebGPUPathTracer(this.renderer);
    const rt = new ColorTarget(width, height, { type: HalfFloatType });
    try {
      const p = this.camera.position;
      this.assignAll([p.x, p.y, p.z], []);
      this.u.sunDisc.value = 0;
      cubeCamera.update(this.renderer, this.envScene);
      for (const o of hidden) o.visible = false;
      this.scene.environment = cube.texture;
      this.scene.background = cube.texture;
      this.scene.environmentIntensity = this.skyLit() ? 1 : 0.4;
      tracer.setBVHWorker(GenerateMeshBVHWorker);
      tracer.synchronizeRenderSize = false;
      tracer.setSize(width, height);
      tracer.renderToCanvas = false;
      tracer.dynamicLowRes = false;
      tracer.renderDelay = 0;
      tracer.maxSamples = req.passes.pathtracer;
      const state = { done: false };
      tracer.addEventListener('complete', () => {
        state.done = true;
      });
      tracer.addEventListener('progress', (e: { stage: string; samples?: { avg: number } }) => {
        if (e.stage === 'rendering' && e.samples) req.onProgress?.(Math.min(req.passes.pathtracer, Math.floor(e.samples.avg)), req.passes.pathtracer, 'pathtracer');
      });
      await abortable(tracer.setScene(this.scene, this.camera), req.signal);
      while (!state.done) {
        this.checkAbort(req.signal);
        tracer.renderSample();
        await nextFrame();
      }
      this.checkAbort(req.signal);
      tracer.renderTo(rt, { output: 'accumulated' });
      await this.readInto(rt, developer);
    } finally {
      tracer.dispose();
      rt.dispose();
      cube.dispose();
      this.u.sunDisc.value = 1;
      for (const o of hidden) o.visible = true;
      this.scene.environment = env.environment;
      this.scene.background = env.background;
      this.scene.environmentIntensity = env.intensity;
    }
  }

  stats(): FrameStats {
    return this.lastStats;
  }

  setSize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    this.renderer.setSize(width, height, false);
    // During a photo the camera keeps the photo's frame; it follows the view afterwards.
    if (this.photographing) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.viewDirty = true;
  }

  /** Pauses drawing when the view is off screen or the tab hidden. */
  setVisible(visible: boolean): void {
    if (visible && !this.visible) this.dirty = true;
    this.visible = visible;
  }

  dispose(): void {
    this.disposed = true;
    void this.renderer.setAnimationLoop(null);
    this.clearWorld();
    for (const t of this.ownTextures.values()) t.dispose();
    this.disposePipeline();
    this.envTarget?.dispose();
    this.pmrem?.dispose();
    for (const m of this.slotMaterials) m.dispose();
    this.groundMaterial.dispose();
    this.waterMaterial.dispose();
    this.sky.geometry.dispose();
    this.weather.geometry.dispose();
    void this.renderer.dispose();
  }
}
