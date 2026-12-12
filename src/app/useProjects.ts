/**
 * Project state for the interface: the list, the open project, and edits
 * that are saved automatically 500 ms after the last change.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Autosaver } from '../storage/autosave.ts';
import type { Project, ProjectSummary } from '../storage/project.ts';
import { getServices, type Services } from '../storage/services.ts';

const LAST_KEY = 'clap.lastProject';
const FIRST_NAME = 'Mon premier projet';

export type SaveState = 'saved' | 'pending' | 'error';

export interface ProjectsApi {
  ready: boolean;
  error: string | null;
  services: Services | null;
  projects: ProjectSummary[];
  current: Project | null;
  saveState: SaveState;
  open(id: string): Promise<void>;
  create(name: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  duplicate(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  exportArchive(id: string): Promise<Uint8Array<ArrayBuffer>>;
  importArchive(bytes: Uint8Array): Promise<Project>;
  /** Changes the open project; saved automatically. */
  update(change: (p: Project) => Project): void;
  /**
   * Registers a function that sends edits still waiting in a component
   * (the screenplay editor). It runs before every save that must not wait.
   */
  registerFlush(fn: () => void): () => void;
}

function readLast(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

function writeLast(id: string | null): void {
  try {
    if (id) localStorage.setItem(LAST_KEY, id);
    else localStorage.removeItem(LAST_KEY);
  } catch {
    // Private mode: the last project is simply not remembered.
  }
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const SAVE_FAILED = 'La sauvegarde a échoué';

/**
 * Creates the first project if there is none. Shared by every mount of the
 * hook and, through a Web Lock where available, by every open tab, so a
 * new device never gets two first projects.
 */
let bootstrap: Promise<ProjectSummary[]> | null = null;

function ensureFirstProject(s: Services): Promise<ProjectSummary[]> {
  const work = async (): Promise<ProjectSummary[]> => {
    if ((await s.repo.list()).length === 0) await s.repo.create(FIRST_NAME);
    return s.repo.list();
  };
  bootstrap ??= (navigator.locks?.request ? navigator.locks.request('clap-first-project', work) : work()).finally(() => {
    bootstrap = null;
  });
  return bootstrap;
}

export function useProjects(): ProjectsApi {
  const [services, setServices] = useState<Services | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [current, setCurrent] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const currentRef = useRef<Project | null>(null);

  // One autosaver for the lifetime of the component.
  const [autosaver] = useState(() => {
    const saver: Autosaver<Project> = new Autosaver<Project>(
      async (p) => {
        const s = await getServices();
        // A project deleted meanwhile must not be written back.
        if (!(await s.repo.get(p.id))) return;
        await s.repo.save(p);
        setProjects(await s.repo.list());
        if (!saver.dirty) {
          setSaveState('saved');
          setError((e) => (e?.startsWith(SAVE_FAILED) ? null : e));
        }
      },
      500,
      (e) => {
        setSaveState('error');
        setError(`${SAVE_FAILED} : ${message(e)}`);
      },
    );
    return saver;
  });

  const [flushers] = useState(() => new Set<() => void>());
  const registerFlush = useCallback(
    (fn: () => void) => {
      flushers.add(fn);
      return () => {
        flushers.delete(fn);
      };
    },
    [flushers],
  );
  /** Pending component edits first, then the project. */
  const flushAll = useCallback((): Promise<void> => {
    for (const f of flushers) f();
    return autosaver.flush();
  }, [flushers, autosaver]);

  const refresh = useCallback(async (s: Services) => setProjects(await s.repo.list()), []);

  const show = useCallback((p: Project | null) => {
    currentRef.current = p;
    setCurrent(p);
    writeLast(p?.id ?? null);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const s = await getServices();
        const list = await ensureFirstProject(s);
        const last = readLast();
        const id = list.some((p) => p.id === last) ? (last as string) : (list[0] as ProjectSummary).id;
        const p = await s.repo.get(id);
        if (!alive) return;
        setServices(s);
        setProjects(list);
        show(p ?? null);
      } catch (e) {
        if (alive) setError(`Impossible d’ouvrir le stockage : ${message(e)}`);
      }
    })();
    return () => {
      alive = false;
    };
  }, [show]);

  // Save right away when the page is hidden or closed.
  useEffect(() => {
    const flush = (): void => void flushAll();
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushAll]);

  const guard = useCallback(async <T,>(fn: (s: Services) => Promise<T>): Promise<T> => {
    const s = await getServices();
    try {
      setError(null);
      return await fn(s);
    } catch (e) {
      setError(message(e));
      throw e;
    }
  }, []);

  const api: ProjectsApi = {
    ready: services !== null && current !== null,
    error,
    services,
    projects,
    current,
    saveState,
    open: (id) =>
      guard(async (s) => {
        await flushAll();
        show(await s.repo.require(id));
      }),
    create: (name) =>
      guard(async (s) => {
        await flushAll();
        const p = await s.repo.create(name);
        await refresh(s);
        show(p);
      }),
    rename: (id, name) =>
      guard(async (s) => {
        await flushAll();
        const p = await s.repo.rename(id, name);
        if (currentRef.current?.id === id) show(p);
        await refresh(s);
      }),
    duplicate: (id) =>
      guard(async (s) => {
        await flushAll();
        await s.repo.duplicate(id);
        await refresh(s);
      }),
    remove: (id) =>
      guard(async (s) => {
        await flushAll();
        const wasOpen = currentRef.current?.id === id;
        if (wasOpen) {
          // Edits made from now on belong to a project being deleted.
          show(null);
          autosaver.discard();
        }
        await s.repo.delete(id);
        let list = await s.repo.list();
        if (wasOpen) {
          list = await ensureFirstProject(s);
          show((await s.repo.get((list[0] as ProjectSummary).id)) ?? null);
        }
        setProjects(list);
      }),
    exportArchive: (id) =>
      guard(async (s) => {
        await flushAll();
        return s.repo.exportArchive(id);
      }),
    importArchive: (bytes) =>
      guard(async (s) => {
        const p = await s.repo.importArchive(bytes);
        await refresh(s);
        return p;
      }),
    update: (change) => {
      const p = currentRef.current;
      if (!p) return;
      const next = change(p);
      if (next === p) return;
      currentRef.current = next;
      setCurrent(next);
      setSaveState('pending');
      autosaver.schedule(next);
    },
    registerFlush,
  };
  return api;
}
