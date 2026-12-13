/**
 * 3D view of an environment (SPEC § 5.3) with Three.js: ground shaded from
 * four texture layers chosen per biome, objects drawn as instances with
 * three levels of detail, a sky with sun, moon, stars and clouds, fog,
 * animated water, rain and snow as particles. WebGPURenderer uses WebGPU
 * when present and falls back to WebGL 2 by itself; `create` returns null
 * when neither works. Light and weather change live (uniforms only).
 */
import {
  attribute,
  cameraPosition,
  dot,
  float,
  fract,
  hash,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalMap,
  positionLocal,
  positionWorld,
  pow,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  FogExp2,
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
  NeutralToneMapping,
  NoColorSpace,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGPURenderer,
  type Material,
} from 'three/webgpu';
import type { Resource } from '../../core/engine/contract.ts';
import type { Atmosphere } from '../../core/gen/env/atmosphere.ts';
import { SLOTS, type Slot } from '../../core/gen/env/mesh.ts';
import { heightAt, type Quality } from '../../core/gen/env/terrain.ts';
import type { Layer } from '../../app/environments.ts';
import { INSTANCE_STRIDE } from '../../modules/environment/scene.ts';
import { assignLods, type LodTargets, type Plane, type ProtoView } from './lod.ts';
import { cameraPose, keyMove, slide, startOrbit, turn, zoom, type Orbit, type OrbitLimits } from './orbit.ts';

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

export class WorldViewer {
  readonly backend: Backend;
  /** Called about once a second with the frame rate and draw counts. */
  onStats: ((s: FrameStats) => void) | null = null;
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(55, 1, 0.3, 4000);
  private readonly sun = new DirectionalLight(0xffffff, 2);
  private readonly hemi = new HemisphereLight(0xbcd0ff, 0x4a4030, 0.8);
  private readonly fog = new FogExp2(0xcfd8e0, 0.001);
  private readonly objects = new Map<ObjectKind, Group>();
  private batches: Batch[] = [];
  private ground: Mesh | null = null;
  private water: Mesh | null = null;
  private readonly sky: Mesh;
  private readonly weather: Mesh;
  private readonly slotMaterials: Material[];
  private readonly groundMaterial: MeshStandardNodeMaterial;
  private readonly waterMaterial: MeshStandardNodeMaterial;
  // Textures of the layers and their mean luminance.
  private readonly layerTex = new Map<Layer, TexNode>();
  private readonly layerMean = new Map<Layer, FloatU>();
  private readonly ownTextures = new Map<Layer, DataTexture>();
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
  };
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
    this.motion = !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.scene.fog = this.fog;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    for (const k of OBJECT_KINDS) {
      const g = new Group();
      this.objects.set(k, g);
      this.scene.add(g);
    }
    for (const layer of ['ground', 'sand', 'rock', 'paved', 'water', 'bark', 'wood'] as Layer[]) {
      this.layerTex.set(layer, texNode(layer === 'water' ? flatNormal() : white()));
      this.layerMean.set(layer, floatUniform(1));
    }
    this.slotMaterials = SLOTS.map((slot) => this.slotMaterial(slot));
    this.groundMaterial = this.makeGroundMaterial();
    this.waterMaterial = this.makeWaterMaterial();
    this.sky = this.makeSky();
    this.weather = this.makeWeather(PARTICLES[quality]);
    this.scene.add(this.sky, this.weather);
  }

  /** Null when neither WebGPU nor WebGL 2 can draw on this device. */
  static async create(canvas: HTMLCanvasElement, quality: Quality): Promise<WorldViewer | null> {
    try {
      const renderer = new WebGPURenderer({ canvas, antialias: quality !== 'low', alpha: false });
      await renderer.init();
      const backend: Backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
      renderer.toneMapping = NeutralToneMapping;
      const viewer = new WorldViewer(renderer, backend, quality);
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

  private makeGroundMaterial(): MeshStandardNodeMaterial {
    const m = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
    const at = positionWorld.xz.div(this.u.tile);
    const t = (l: Layer): TexNode => (this.layerTex.get(l) as TexNode).sample(at);
    const w = attribute('weights', 'vec4');
    const wn = w.div(max(w.x.add(w.y).add(w.z).add(w.w), 0.001));
    const tint = attribute('tint', 'vec4');
    const g = t('ground').rgb;
    // Grass, forest, dry land and snow take the biome's colour with the soil's grain.
    const tinted = tint.rgb.mul(dot(g, LUMA).div(this.layerMean.get('ground') as FloatU));
    const ground = mix(g, tinted, tint.a);
    m.colorNode = ground.mul(wn.x).add(t('sand').rgb.mul(wn.y)).add(t('rock').rgb.mul(wn.z)).add(t('paved').rgb.mul(wn.w));
    return m;
  }

  private makeWaterMaterial(): MeshStandardNodeMaterial {
    const m = new MeshStandardNodeMaterial({ roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.82 });
    m.color = new Color(0.02, 0.12, 0.16);
    // Without a reflection map, the sky's horizon colour stands in for the reflection.
    m.emissiveNode = this.u.horizon.mul(0.22);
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
    const glow = pow(toSun, 900).mul(30).add(pow(toSun, 10).mul(0.35)).mul(smoothstep(-0.12, 0.02, this.u.sunDir.y));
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

  /* ---------- content ---------- */

  setQuality(q: Quality): void {
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(PIXEL_RATIO[q], globalThis.devicePixelRatio || 1));
    this.dirty = true;
  }

  /** Replaces the texture of a layer (albedo; normals for the water). */
  setLayer(layer: Layer, r: Resource): void {
    const size = Number(r.meta['width']);
    const src = (layer === 'water' ? r.data['normal'] : r.data['albedo']) as Uint8Array | undefined;
    if (!src || !(size > 0)) return;
    const data = new Uint8Array(src);
    const tex = dataTexture(data, size, layer !== 'water');
    const node = this.layerTex.get(layer);
    if (!node) return;
    node.value = tex;
    if (layer !== 'water') (this.layerMean.get(layer) as FloatU).value = meanLuminance(data);
    this.ownTextures.get(layer)?.dispose();
    this.ownTextures.set(layer, tex);
    this.dirty = true;
  }

  /** Builds the ground and the objects of a computed environment. */
  setWorld(terrain: Resource, env: Resource): void {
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
  }

  setAtmosphere(a: Atmosphere): void {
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
    this.aimSun();
    this.sun.color.copy(byDay ? lit(a.sunColor) : new Color(0.55, 0.62, 0.8));
    this.sun.intensity = byDay ? a.sunIntensity : 0.12;
    this.hemi.color.copy(lit(a.ambient));
    this.hemi.groundColor.copy(lit(a.ambient).multiplyScalar(0.45));
    this.hemi.intensity = a.ambientIntensity * 1.6;
    this.fog.color.copy(lit(a.fogColor));
    this.fogDensity = this.terrain?.interior ? 0 : a.fogDensity;
    this.applyFog();
    this.renderer.setClearColor(lit(a.skyHorizon));
    this.precipitation = a.precipitation;
    this.u.flake.value = a.precipitation === 'snow' ? 1 : 0;
    this.u.fall.value = a.precipitation === 'snow' ? 1.2 : 11;
    this.applyVisibility();
    this.dirty = true;
  }

  setVisibility(v: Visibility): void {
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
      if (this.disposed || !this.visible || !this.terrain) return;
      if (this.motion) {
        this.u.time.value += dt;
        this.u.waterShift.value.set(this.u.time.value * 0.011, this.u.time.value * 0.007);
        this.dirty = true;
      }
      const t0 = performance.now();
      if (this.viewDirty) this.placeCamera();
      if (!this.dirty) return;
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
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
    for (const b of this.batches) {
      assignLods(b.proto, this.instances, INSTANCE_STRIDE, eye, planes, this.lodDistances, b.out);
      b.meshes.forEach((m, i) => {
        m.count = b.out.counts[i] as number;
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, m.count * 16);
        m.instanceMatrix.needsUpdate = true;
      });
    }
    this.dirty = true;
  }

  private fogDensity = 0.001;
  /** Direction towards the light (sun by day, moon by night). */
  private readonly lightDir = new Vector3(0, 1, 0);

  /** The light keeps its direction and follows the camera (its shadows stay sharp near it). */
  private aimSun(): void {
    this.sun.target.position.copy(this.camera.position);
    this.sun.position.copy(this.camera.position).addScaledVector(this.lightDir, 100);
  }

  /**
   * Fog thins when the camera stands far back (large mountains), so the
   * weather never hides the whole scene: at most down to 35 % of its density.
   */
  private applyFog(): void {
    this.fog.density = this.fogDensity * Math.min(1, Math.max(0.35, 220 / Math.max(1, this.orbit.distance)));
  }

  stats(): FrameStats {
    return this.lastStats;
  }

  setSize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    this.renderer.setSize(width, height, false);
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
    for (const m of this.slotMaterials) m.dispose();
    this.groundMaterial.dispose();
    this.waterMaterial.dispose();
    this.sky.geometry.dispose();
    this.weather.geometry.dispose();
    void this.renderer.dispose();
  }
}
