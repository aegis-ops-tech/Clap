import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyStory, newCharacter } from '../core/screenplay/context.ts';
import { EXAMPLE_SCREENPLAY } from '../core/screenplay/samples.ts';
import { Autosaver } from './autosave.ts';
import { projectFingerprint, type Project } from './project.ts';
import { ProjectError, ProjectRepository } from './repository.ts';
import { LayeredBlobStore, MemoryBlobStore, MemoryRecordStore } from './stores.ts';
import { readZip, writeZip } from './zip.ts';

function makeRepo(): { repo: ProjectRepository; blobs: MemoryBlobStore } {
  let t = 1_700_000_000_000;
  let n = 0;
  const blobs = new MemoryBlobStore();
  const repo = new ProjectRepository({
    projects: new MemoryRecordStore<Project>(),
    blobs,
    now: () => (t += 1000),
    newId: () => `project-${String(++n).padStart(4, '0')}`,
    newSeed: () => 0xdeadbeef + n,
  });
  return { repo, blobs };
}

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

describe('ProjectRepository', () => {
  it('creates, lists (most recent first), renames and duplicates', async () => {
    const { repo } = makeRepo();
    const a = await repo.create('  Mon   film ');
    const b = await repo.create('');
    expect(a.name).toBe('Mon film');
    expect(b.name).toBe('Sans titre');
    expect((await repo.list()).map((p) => p.id)).toEqual([b.id, a.id]);
    await repo.rename(a.id, 'Court métrage');
    expect((await repo.list())[0]?.name).toBe('Court métrage');
    const c = await repo.duplicate(a.id);
    expect(c.id).not.toBe(a.id);
    expect(c.name).toBe('Court métrage (copie)');
    expect(c.seed).toBe(a.seed);
    await expect(repo.rename('nope-nope', 'x')).rejects.toBeInstanceOf(ProjectError);
  });

  it('stores identical files once and collects unused ones', async () => {
    const { repo, blobs } = makeRepo();
    const a = await repo.create('A');
    const b = await repo.create('B');
    const { file } = await repo.addFile(a.id, 'voix.wav', 'audio/wav', bytes('RIFF...'));
    await repo.addFile(b.id, 'copie.wav', 'audio/wav', bytes('RIFF...'));
    expect(await blobs.keys()).toEqual([`files/${file.sha256}`]);
    await repo.delete(a.id);
    expect(await blobs.keys()).toHaveLength(1);
    await repo.delete(b.id);
    expect(await blobs.keys()).toEqual([]);
  });

  it('export → delete → import gives the same project (same fingerprint)', async () => {
    const { repo } = makeRepo();
    const p = await repo.create('Aller-retour');
    await repo.addFile(p.id, 'photo.jpg', 'image/jpeg', bytes('\xff\xd8 fake jpeg'));
    const saved = await repo.save({
      ...(await repo.require(p.id)),
      graph: { nodes: { n1: { id: 'n1', module: 'test.noise', seed: 7, settings: { size: 128 }, inputs: {} } } },
    });
    const before = await projectFingerprint(saved);
    const archive = await repo.exportArchive(p.id);
    expect(await repo.exportArchive(p.id)).toEqual(archive);
    await repo.delete(p.id);
    expect(await repo.get(p.id)).toBeUndefined();
    const back = await repo.importArchive(archive);
    expect(back.id).toBe(p.id);
    expect(await projectFingerprint(back)).toBe(before);
    expect(await repo.readFile(Object.keys(back.files)[0] as string)).toEqual(bytes('\xff\xd8 fake jpeg'));
  });

  it('keeps the screenplay, cursor and sheets through export and import', async () => {
    const { repo } = makeRepo();
    const p = await repo.create('Histoire');
    const story = emptyStory();
    story.screenplay = { text: EXAMPLE_SCREENPLAY.replaceAll('\n', '\r\n'), selection: { anchor: 42, head: 50 } };
    story.context.characters.push(newCharacter('c1', 'Renard'));
    const saved = await repo.save({ ...(await repo.require(p.id)), story });
    const before = await projectFingerprint(saved);
    const archive = await repo.exportArchive(p.id);
    await repo.delete(p.id);
    const back = await repo.importArchive(archive);
    expect(back.story).toEqual(story);
    expect(await projectFingerprint(back)).toBe(before);
  });

  it('gives a new id when importing a project that already exists', async () => {
    const { repo } = makeRepo();
    const p = await repo.create('Deux fois');
    const again = await repo.importArchive(await repo.exportArchive(p.id));
    expect(again.id).not.toBe(p.id);
    expect(await repo.list()).toHaveLength(2);
  });

  it('refuses foreign, tampered or incomplete archives with French messages', async () => {
    const { repo } = makeRepo();
    const p = await repo.create('Test');
    await repo.addFile(p.id, 'a.txt', 'text/plain', bytes('abc'));
    const good = readZip(await repo.exportArchive(p.id));
    await expect(repo.importArchive(bytes('nope'))).rejects.toThrow(/archive ZIP/);
    await expect(repo.importArchive(writeZip(good.filter((e) => e.name !== 'clap.json')))).rejects.toThrow(/n’est pas un projet Clap/);
    await expect(repo.importArchive(writeZip(good.filter((e) => !e.name.startsWith('files/'))))).rejects.toThrow(/manque/);
    const tampered = good.map((e) => (e.name.startsWith('files/') ? { ...e, data: bytes('xyz') } : e));
    await expect(repo.importArchive(writeZip(tampered))).rejects.toThrow(/abîmé/);
    const future = good.map((e) =>
      e.name === 'project.json' ? { ...e, data: bytes(new TextDecoder().decode(e.data).replace('"format":1', '"format":99')) } : e,
    );
    await expect(repo.importArchive(writeZip(future))).rejects.toThrow(/plus récente/);
    expect(await repo.list()).toHaveLength(1);
  });

  it('refuses archives whose graph nodes are malformed', async () => {
    const { repo } = makeRepo();
    const p = await repo.create('Nœuds');
    const good = readZip(await repo.exportArchive(p.id));
    await repo.delete(p.id);
    const withNode = (node: unknown) =>
      writeZip(
        good.map((e) => {
          if (e.name !== 'project.json') return e;
          const json = JSON.parse(new TextDecoder().decode(e.data)) as { graph: { nodes: Record<string, unknown> } };
          json.graph.nodes['engine-test'] = node;
          return { ...e, data: bytes(JSON.stringify(json)) };
        }),
      );
    const valid = { id: 'engine-test', module: 'test.noise', seed: 5, settings: {}, inputs: {} };
    await expect(repo.importArchive(withNode({ ...valid, settings: null }))).rejects.toThrow(/réglages incorrects/);
    await expect(repo.importArchive(withNode({ ...valid, seed: -1 }))).rejects.toThrow(/graine incorrecte/);
    await expect(repo.importArchive(withNode({ ...valid, inputs: { a: 3 } }))).rejects.toThrow(/entrées incorrectes/);
    await expect(repo.importArchive(withNode('x'))).rejects.toThrow(/mal décrit/);
    expect((await repo.importArchive(withNode(valid))).graph.nodes['engine-test']).toEqual(valid);
  });
});

describe('Autosaver', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('saves once after a 500 ms pause, with the latest value', async () => {
    const saved: number[] = [];
    const a = new Autosaver<number>(async (v) => {
      saved.push(v);
    });
    a.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    a.schedule(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(saved).toEqual([]);
    expect(a.dirty).toBe(true);
    await vi.advanceTimersByTimeAsync(250);
    expect(saved).toEqual([2]);
    expect(a.dirty).toBe(false);
  });

  it('flushes immediately and keeps order', async () => {
    const saved: number[] = [];
    const a = new Autosaver<number>(async (v) => {
      await new Promise((r) => setTimeout(r, 10));
      saved.push(v);
    });
    a.schedule(1);
    const f1 = a.flush();
    a.schedule(2);
    const f2 = a.flush();
    await vi.advanceTimersByTimeAsync(50);
    await Promise.all([f1, f2]);
    expect(saved).toEqual([1, 2]);
  });

  it('rejects flush on failure and keeps the value for the next try', async () => {
    const errors: unknown[] = [];
    let fail = true;
    const saved: number[] = [];
    const a = new Autosaver<number>(
      async (v) => {
        if (fail) throw new Error('quota');
        saved.push(v);
      },
      500,
      (e) => errors.push(e),
    );
    a.schedule(7);
    await expect(a.flush()).rejects.toThrow('quota');
    expect(errors).toHaveLength(1);
    expect(a.dirty).toBe(true);
    fail = false;
    await a.flush();
    expect(saved).toEqual([7]);
    expect(a.dirty).toBe(false);
  });

  it('discards a pending value', async () => {
    const saved: number[] = [];
    const a = new Autosaver<number>(async (v) => {
      saved.push(v);
    });
    a.schedule(1);
    a.discard();
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved).toEqual([]);
  });
});

describe('LayeredBlobStore', () => {
  it('writes to the primary store and still reads, lists and deletes the other', async () => {
    const opfs = new MemoryBlobStore();
    const idb = new MemoryBlobStore();
    await idb.put('files/old', Uint8Array.of(1));
    const layered = new LayeredBlobStore(opfs, idb);
    await layered.put('files/new', Uint8Array.of(2));
    expect(await opfs.keys()).toEqual(['files/new']);
    expect(await layered.get('files/old')).toEqual(Uint8Array.of(1));
    expect(await layered.keys()).toEqual(['files/new', 'files/old']);
    await layered.delete('files/old');
    expect(await idb.keys()).toEqual([]);
  });
});
