/** The project document stored in IndexedDB and exported in .clap files. */
import type { ProjectGraph } from '../core/graph/graph.ts';
import { sha256 } from '../core/hash/sha256.ts';
import { readStory, type Story } from '../core/screenplay/context.ts';
import { canonicalJson, type JsonValue } from '../core/settings/schema.ts';

export const PROJECT_FORMAT = 1;

/** A file imported by the user, stored as a blob under `files/<sha256>`. */
export interface ProjectFile {
  name: string;
  type: string;
  size: number;
  sha256: string;
}

export interface Project {
  format: number;
  id: string;
  name: string;
  /** Milliseconds since 1970 (interface data, not used by generators). */
  createdAt: number;
  updatedAt: number;
  /** Project seed; nodes derive theirs from it. */
  seed: number;
  graph: ProjectGraph;
  files: Record<string, ProjectFile>;
  /** Screenplay and context sheets (block 1b); absent in older projects. */
  story?: Story;
}

export interface ProjectSummary {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  fileCount: number;
}

export function summarize(p: Project): ProjectSummary {
  return { id: p.id, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt, fileCount: Object.keys(p.files).length };
}

export const NAME_MAX = 80;

export function cleanName(name: string): string {
  const n = [...name.normalize('NFC').replace(/\s+/g, ' ').trim()].slice(0, NAME_MAX).join('');
  return n === '' ? 'Sans titre' : n;
}

/** Hash of the whole document: same project, same fingerprint. */
export function projectFingerprint(p: Project): Promise<string> {
  return sha256(canonicalJson(p as unknown as JsonValue));
}

function fail(why: string): never {
  throw new Error(`Projet invalide : ${why}.`);
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function checkNode(key: string, n: unknown): void {
  if (!isPlainObject(n)) fail(`nœud « ${key} » mal décrit`);
  const node = n as Record<string, unknown>;
  if (node['id'] !== key) fail(`nœud « ${key} » : identifiant incohérent`);
  if (typeof node['module'] !== 'string') fail(`nœud « ${key} » : module manquant`);
  if (typeof node['seed'] !== 'number' || !Number.isInteger(node['seed']) || (node['seed'] as number) < 0 || (node['seed'] as number) > 0xffffffff) {
    fail(`nœud « ${key} » : graine incorrecte`);
  }
  if (!isPlainObject(node['settings'])) fail(`nœud « ${key} » : réglages incorrects`);
  const inputs = node['inputs'];
  if (!isPlainObject(inputs) || Object.values(inputs).some((v) => typeof v !== 'string')) fail(`nœud « ${key} » : entrées incorrectes`);
  if (node['label'] !== undefined && (typeof node['label'] !== 'string' || [...node['label']].length > NAME_MAX)) fail(`nœud « ${key} » : nom incorrect`);
}

const ID_RE = /^[0-9a-z-]{8,64}$/;

/** Checks an untrusted object (from an imported file) and returns a project. */
export function parseProject(raw: unknown): Project {
  if (typeof raw !== 'object' || raw === null) fail('ce n’est pas un objet');
  const p = raw as Record<string, unknown>;
  if (typeof p['format'] !== 'number') fail('format manquant');
  if ((p['format'] as number) > PROJECT_FORMAT) fail('ce projet vient d’une version plus récente de Clap');
  if (typeof p['id'] !== 'string' || !ID_RE.test(p['id'])) fail('identifiant incorrect');
  if (typeof p['name'] !== 'string') fail('nom manquant');
  for (const k of ['createdAt', 'updatedAt', 'seed'] as const) {
    if (typeof p[k] !== 'number' || !Number.isFinite(p[k])) fail(`champ « ${k} » incorrect`);
  }
  const graph = p['graph'] as { nodes?: unknown } | undefined;
  if (typeof graph !== 'object' || graph === null || typeof graph.nodes !== 'object' || graph.nodes === null) fail('graphe manquant');
  for (const [key, n] of Object.entries(graph.nodes as Record<string, unknown>)) checkNode(key, n);
  const files = p['files'];
  if (typeof files !== 'object' || files === null) fail('liste de fichiers manquante');
  for (const [key, f] of Object.entries(files as Record<string, unknown>)) {
    const file = f as Partial<ProjectFile>;
    if (typeof file.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(file.sha256) || typeof file.name !== 'string' || typeof file.size !== 'number' || typeof file.type !== 'string') {
      fail(`fichier « ${key} » mal décrit`);
    }
  }
  return {
    format: p['format'] as number,
    id: p['id'] as string,
    name: cleanName(p['name'] as string),
    createdAt: p['createdAt'] as number,
    updatedAt: p['updatedAt'] as number,
    seed: (p['seed'] as number) >>> 0,
    graph: graph as ProjectGraph,
    files: files as Record<string, ProjectFile>,
    ...(p['story'] === undefined ? {} : { story: readStory(p['story']) }),
  };
}
