/**
 * Projects: list, create, open, save, rename, duplicate, delete, and
 * export/import as a single .clap file (ZIP: clap.json, project.json,
 * files/<sha256>). Computed resources are not exported (they can be
 * recomputed from seeds and settings).
 */
import { sha256 } from '../core/hash/sha256.ts';
import { canonicalJson, type JsonValue } from '../core/settings/schema.ts';
import { cleanName, parseProject, PROJECT_FORMAT, summarize, type Project, type ProjectFile, type ProjectSummary } from './project.ts';
import type { BlobStore, RecordStore } from './stores.ts';
import { readZip, writeZip, type ZipEntry } from './zip.ts';

export const ARCHIVE_EXTENSION = '.clap';
const MANIFEST = { app: 'clap', kind: 'project', format: PROJECT_FORMAT };

export interface RepositoryDeps {
  projects: RecordStore<Project>;
  blobs: BlobStore;
  /** Current time in ms (Date.now in the app, a counter in tests). */
  now: () => number;
  newId: () => string;
  newSeed: () => number;
}

const fileBlobId = (hash: string): string => `files/${hash}`;

export class ProjectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectError';
  }
}

export class ProjectRepository {
  private readonly deps: RepositoryDeps;
  constructor(deps: RepositoryDeps) {
    this.deps = deps;
  }

  get blobKind(): string {
    return this.deps.blobs.kind;
  }

  async list(): Promise<ProjectSummary[]> {
    const ids = await this.deps.projects.keys();
    const all = await Promise.all(ids.map((id) => this.deps.projects.get(id)));
    return all
      .filter((p): p is Project => p !== undefined)
      .map(summarize)
      .toSorted((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name, 'fr'));
  }

  async create(name: string): Promise<Project> {
    const t = this.deps.now();
    const project: Project = {
      format: PROJECT_FORMAT,
      id: this.deps.newId(),
      name: cleanName(name),
      createdAt: t,
      updatedAt: t,
      seed: this.deps.newSeed() >>> 0,
      graph: { nodes: {} },
      files: {},
    };
    await this.deps.projects.put(project.id, project);
    return project;
  }

  get(id: string): Promise<Project | undefined> {
    return this.deps.projects.get(id);
  }

  async require(id: string): Promise<Project> {
    const p = await this.get(id);
    if (!p) throw new ProjectError('Ce projet n’existe plus.');
    return p;
  }

  /** Saves a project and stamps its modification time. */
  async save(project: Project): Promise<Project> {
    const saved = { ...project, name: cleanName(project.name), updatedAt: this.deps.now() };
    await this.deps.projects.put(saved.id, saved);
    return saved;
  }

  async rename(id: string, name: string): Promise<Project> {
    return this.save({ ...(await this.require(id)), name });
  }

  async duplicate(id: string): Promise<Project> {
    const source = await this.require(id);
    const t = this.deps.now();
    const copy: Project = {
      ...structuredClone(source),
      id: this.deps.newId(),
      name: cleanName(`${source.name} (copie)`),
      createdAt: t,
      updatedAt: t,
    };
    await this.deps.projects.put(copy.id, copy);
    return copy;
  }

  async delete(id: string): Promise<void> {
    await this.deps.projects.delete(id);
    await this.collectGarbage();
  }

  /** Stores one of the user's files; identical files are stored once. */
  async addFile(id: string, name: string, type: string, bytes: Uint8Array): Promise<{ project: Project; file: ProjectFile }> {
    const project = await this.require(id);
    const hash = await sha256(bytes);
    await this.deps.blobs.put(fileBlobId(hash), bytes);
    const file: ProjectFile = { name, type, size: bytes.length, sha256: hash };
    const saved = await this.save({ ...project, files: { ...project.files, [hash]: file } });
    return { project: saved, file };
  }

  readFile(hash: string): Promise<Uint8Array | undefined> {
    return this.deps.blobs.get(fileBlobId(hash));
  }

  /** Deletes stored files that no project refers to any more. */
  async collectGarbage(): Promise<number> {
    const used = new Set<string>();
    for (const id of await this.deps.projects.keys()) {
      const p = await this.deps.projects.get(id);
      for (const hash of Object.keys(p?.files ?? {})) used.add(fileBlobId(hash));
    }
    let removed = 0;
    for (const key of await this.deps.blobs.keys()) {
      if (key.startsWith('files/') && !used.has(key)) {
        await this.deps.blobs.delete(key);
        removed++;
      }
    }
    return removed;
  }

  async exportArchive(id: string): Promise<Uint8Array<ArrayBuffer>> {
    const project = await this.require(id);
    const enc = new TextEncoder();
    const entries: ZipEntry[] = [
      { name: 'clap.json', data: enc.encode(canonicalJson(MANIFEST)) },
      { name: 'project.json', data: enc.encode(canonicalJson(project as unknown as JsonValue)) },
    ];
    for (const hash of Object.keys(project.files).toSorted()) {
      const data = await this.readFile(hash);
      if (!data) throw new ProjectError(`Le fichier « ${project.files[hash]?.name ?? hash} » est introuvable sur cet appareil.`);
      entries.push({ name: fileBlobId(hash), data });
    }
    return writeZip(entries);
  }

  /**
   * Imports a .clap file. Keeps the original id when free (so export →
   * delete → import gives the same project), otherwise assigns a new one.
   */
  async importArchive(bytes: Uint8Array): Promise<Project> {
    let entries: ZipEntry[];
    try {
      entries = readZip(bytes);
    } catch (e) {
      throw new ProjectError(e instanceof Error ? e.message : 'Fichier illisible.');
    }
    const byName = new Map(entries.map((e) => [e.name, e.data]));
    const dec = new TextDecoder();
    const json = (name: string): unknown => {
      const data = byName.get(name);
      if (!data) throw new ProjectError(`Ce fichier n’est pas un projet Clap (« ${name} » manque).`);
      try {
        return JSON.parse(dec.decode(data));
      } catch {
        throw new ProjectError(`Ce fichier n’est pas un projet Clap (« ${name} » illisible).`);
      }
    };
    const manifest = json('clap.json') as Partial<typeof MANIFEST>;
    if (manifest.app !== 'clap' || manifest.kind !== 'project') throw new ProjectError('Ce fichier n’est pas un projet Clap.');
    let project: Project;
    try {
      project = parseProject(json('project.json'));
    } catch (e) {
      throw new ProjectError(e instanceof Error ? e.message : 'Projet invalide.');
    }
    const files: [string, Uint8Array][] = [];
    for (const hash of Object.keys(project.files)) {
      const data = byName.get(fileBlobId(hash));
      if (!data) throw new ProjectError(`Le fichier « ${project.files[hash]?.name ?? hash} » manque dans l’archive.`);
      if ((await sha256(data)) !== hash) throw new ProjectError(`Le fichier « ${project.files[hash]?.name ?? hash} » est abîmé.`);
      files.push([hash, data]);
    }
    for (const [hash, data] of files) await this.deps.blobs.put(fileBlobId(hash), data);
    if (await this.deps.projects.get(project.id)) {
      project = { ...project, id: this.deps.newId() };
    }
    await this.deps.projects.put(project.id, project);
    return project;
  }
}
