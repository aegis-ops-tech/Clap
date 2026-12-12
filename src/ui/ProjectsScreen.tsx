import { useId, useRef, useState, type ReactElement } from 'react';
import { fileName, formatDate } from '../app/format.ts';
import type { ProjectsApi } from '../app/useProjects.ts';
import { NAME_MAX, type ProjectSummary } from '../storage/project.ts';
import { ARCHIVE_EXTENSION } from '../storage/repository.ts';

function download(bytes: Uint8Array<ArrayBuffer>, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Errors are shown by the projects hook; here they are only swallowed. */
function run(fn: () => Promise<unknown>): void {
  fn().catch(() => undefined);
}

function ProjectRow({ p, api, isOpen, onOpened }: { p: ProjectSummary; api: ProjectsApi; isOpen: boolean; onOpened: () => void }): ReactElement {
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [name, setName] = useState(p.name);
  const inputId = useId();
  return (
    <li className={isOpen ? 'project-row open' : 'project-row'} aria-label={p.name}>
      {renaming ? (
        <form
          className="rename-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api.rename(p.id, name);
              setRenaming(false);
            });
          }}
        >
          <label htmlFor={inputId} className="visually-hidden">
            Nouveau nom
          </label>
          <input id={inputId} value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} autoFocus />
          <button type="submit" className="button primary">
            Valider
          </button>
          <button type="button" className="button" onClick={() => setRenaming(false)}>
            Annuler
          </button>
        </form>
      ) : (
        <div className="project-head">
          <h3>{p.name}</h3>
          {isOpen && <span className="badge">Ouvert</span>}
        </div>
      )}
      <p className="muted small">
        Modifié le {formatDate(p.updatedAt)} · {p.fileCount === 0 ? 'aucun fichier importé' : p.fileCount === 1 ? '1 fichier' : `${p.fileCount} fichiers`}
      </p>
      {confirmDelete ? (
        <div className="actions" role="group" aria-label="Confirmer la suppression">
          <span>Supprimer « {p.name} » ?</span>
          <button type="button" className="button danger" onClick={() => run(() => api.remove(p.id))}>
            Supprimer définitivement
          </button>
          <button type="button" className="button" onClick={() => setConfirmDelete(false)}>
            Garder
          </button>
        </div>
      ) : (
        <div className="actions">
          {!isOpen && (
            <button type="button" className="button primary" onClick={() => run(async () => { await api.open(p.id); onOpened(); })}>
              Ouvrir
            </button>
          )}
          <button type="button" className="button" onClick={() => { setName(p.name); setRenaming(true); }}>
            Renommer
          </button>
          <button type="button" className="button" onClick={() => run(() => api.duplicate(p.id))}>
            Dupliquer
          </button>
          <button type="button" className="button" onClick={() => run(async () => download(await api.exportArchive(p.id), fileName(p.name, ARCHIVE_EXTENSION)))}>
            Exporter
          </button>
          <button type="button" className="button" onClick={() => setConfirmDelete(true)}>
            Supprimer
          </button>
        </div>
      )}
    </li>
  );
}

export function ProjectsScreen({ api, onOpened }: { api: ProjectsApi; onOpened: () => void }): ReactElement {
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const importId = useId();
  return (
    <section className="screen" aria-labelledby="projects-title">
      <h1 id="projects-title">Projets</h1>
      {api.error && (
        <p role="alert" className="error-box">
          {api.error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice-box">
          {notice}
        </p>
      )}
      <form
        className="card new-project"
        onSubmit={(e) => {
          e.preventDefault();
          api
            .create(name)
            .then(() => {
              setName('');
              onOpened();
              return undefined;
            })
            .catch(() => undefined);
        }}
      >
        <label htmlFor={nameId}>Nouveau projet</label>
        <div className="inline">
          <input id={nameId} value={name} maxLength={NAME_MAX} placeholder="Nom du projet" onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="button primary">
            Créer
          </button>
        </div>
      </form>
      <div className="card">
        <h2 className="label-like">Importer un projet</h2>
        <label htmlFor={importId} className="button file-button">
          Choisir un fichier {ARCHIVE_EXTENSION}
        </label>
        <input
          id={importId}
          className="visually-hidden"
          ref={fileInput}
          type="file"
          accept={`${ARCHIVE_EXTENSION},application/zip`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setNotice(null);
            file
              .arrayBuffer()
              .then((buf) => api.importArchive(new Uint8Array(buf)))
              .then((p) => {
                setNotice(`Projet « ${p.name} » importé.`);
                return undefined;
              })
              .catch(() => undefined)
              .finally(() => {
                if (fileInput.current) fileInput.current.value = '';
              });
          }}
        />
        <p className="help">Un fichier {ARCHIVE_EXTENSION} contient le projet et vos fichiers importés. Les calculs sont refaits à l’ouverture.</p>
      </div>
      <ul className="project-list" aria-label="Mes projets">
        {api.projects.map((p) => (
          <ProjectRow key={p.id} p={p} api={api} isOpen={api.current?.id === p.id} onOpened={onOpened} />
        ))}
      </ul>
    </section>
  );
}
