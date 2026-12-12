/** App-wide storage services, opened once. */
import { IdbRecordStore } from './idb.ts';
import { openBlobStore } from './opfs.ts';
import type { Project } from './project.ts';
import { ProjectRepository } from './repository.ts';
import { BlobResourceCache } from './resourceCache.ts';

export interface Services {
  repo: ProjectRepository;
  cache: BlobResourceCache;
}

let services: Promise<Services> | null = null;

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}

export function getServices(): Promise<Services> {
  services ??= (async () => {
    const blobs = await openBlobStore();
    const repo = new ProjectRepository({
      projects: new IdbRecordStore<Project>('projects'),
      blobs,
      now: () => Date.now(),
      newId: () => crypto.randomUUID(),
      newSeed: randomSeed,
    });
    return { repo, cache: new BlobResourceCache(blobs) };
  })();
  return services;
}
