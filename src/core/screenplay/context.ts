/** Context sheets (SPEC § 5.8.1): universe, characters, places. */
import type { JsonValue } from '../settings/schema.ts';

export const TEMPERAMENTS = ['calme', 'nerveux', 'joyeux', 'timide', 'confiant', 'peureux', 'colérique', 'curieux', 'mélancolique', 'espiègle', 'fier', 'doux'] as const;
export const MOVEMENTS = ['lourd', 'léger', 'rapide', 'lent', 'souple', 'raide', 'bondissant', 'hésitant'] as const;
export const RELATIONS = ['ami', 'rival', 'famille', 'amoureux', 'mentor', 'élève', 'inconnu'] as const;
export const TIMES = ['aube', 'matin', 'midi', 'après-midi', 'soir', 'nuit'] as const;
export const WEATHERS = ['clair', 'nuageux', 'pluie', 'orage', 'neige', 'brouillard', 'vent'] as const;
export const VOICES = ['creature', 'recorded', 'none'] as const;
export const VOICE_LABELS: Record<(typeof VOICES)[number], string> = {
  creature: 'Cri de la créature',
  recorded: 'Ma voix enregistrée',
  none: 'Muet',
};

export interface Relation {
  to: string;
  kind: (typeof RELATIONS)[number];
  note: string;
}

export interface CharacterSheet {
  id: string;
  name: string;
  aliases: string[];
  appearance: string;
  /** Link to a character or genome of the project library (block 5). */
  link: string | null;
  temperament: string[];
  goals: string;
  movement: string;
  voice: (typeof VOICES)[number];
  relations: Relation[];
  notes: string;
}

export interface PlaceSheet {
  id: string;
  name: string;
  aliases: string[];
  /** Link to an environment (block 3). */
  link: string | null;
  time: string;
  weather: string;
  ambience: string;
  notes: string;
}

export interface UniverseSheet {
  epoch: string;
  mood: string;
  rules: string;
  palette: string[];
  music: string;
  notes: string;
}

export interface StoryContext {
  universe: UniverseSheet;
  characters: CharacterSheet[];
  places: PlaceSheet[];
}

export interface Story {
  format: 1;
  screenplay: { text: string; selection: { anchor: number; head: number } };
  context: StoryContext;
}

export const emptyUniverse = (): UniverseSheet => ({ epoch: '', mood: '', rules: '', palette: [], music: '', notes: '' });

export const emptyStory = (): Story => ({
  format: 1,
  screenplay: { text: '', selection: { anchor: 0, head: 0 } },
  context: { universe: emptyUniverse(), characters: [], places: [] },
});

export function newCharacter(id: string, name: string): CharacterSheet {
  return { id, name, aliases: [], appearance: '', link: null, temperament: [], goals: '', movement: '', voice: 'creature', relations: [], notes: '' };
}

export function newPlace(id: string, name: string): PlaceSheet {
  return { id, name, aliases: [], link: null, time: '', weather: '', ambience: '', notes: '' };
}

/* ---------- reading untrusted data (imported projects) ---------- */

const str = (v: unknown, max = 20_000): string => (typeof v === 'string' ? v.slice(0, max) : '');
const strList = (v: unknown, max = 50): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max).map((x) => x.slice(0, 200)) : []);
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const MAX_TEXT = 5_000_000;

/** Turns any value into a valid Story, keeping what can be kept. */
export function readStory(raw: unknown): Story {
  const r = obj(raw);
  const sp = obj(r['screenplay']);
  const text = str(sp['text'], MAX_TEXT);
  const sel = obj(sp['selection']);
  const clamp = (n: unknown): number => (typeof n === 'number' && Number.isInteger(n) ? Math.min(text.length, Math.max(0, n)) : 0);
  const ctx = obj(r['context']);
  const u = obj(ctx['universe']);
  const ids = new Set<string>();
  const uniqueId = (v: unknown, fallback: string): string => {
    let id = typeof v === 'string' && v !== '' ? v.slice(0, 64) : fallback;
    while (ids.has(id)) id = `${id}-b`;
    ids.add(id);
    return id;
  };
  const characters = (Array.isArray(ctx['characters']) ? ctx['characters'] : []).slice(0, 500).map((c, i): CharacterSheet => {
    const o = obj(c);
    return {
      id: uniqueId(o['id'], `c${i}`),
      name: str(o['name'], 120),
      aliases: strList(o['aliases']),
      appearance: str(o['appearance']),
      link: typeof o['link'] === 'string' ? o['link'] : null,
      temperament: strList(o['temperament']),
      goals: str(o['goals']),
      movement: str(o['movement'], 60),
      voice: oneOf(o['voice'], VOICES, 'creature'),
      relations: (Array.isArray(o['relations']) ? o['relations'] : []).slice(0, 100).map((x) => {
        const rel = obj(x);
        return { to: str(rel['to'], 64), kind: oneOf(rel['kind'], RELATIONS, 'inconnu'), note: str(rel['note'], 500) };
      }),
      notes: str(o['notes']),
    };
  });
  const places = (Array.isArray(ctx['places']) ? ctx['places'] : []).slice(0, 500).map((p, i): PlaceSheet => {
    const o = obj(p);
    return {
      id: uniqueId(o['id'], `p${i}`),
      name: str(o['name'], 120),
      aliases: strList(o['aliases']),
      link: typeof o['link'] === 'string' ? o['link'] : null,
      time: str(o['time'], 60),
      weather: str(o['weather'], 60),
      ambience: str(o['ambience']),
      notes: str(o['notes']),
    };
  });
  return {
    format: 1,
    screenplay: { text, selection: { anchor: clamp(sel['anchor']), head: clamp(sel['head']) } },
    context: {
      universe: {
        epoch: str(u['epoch'], 500),
        mood: str(u['mood'], 2000),
        rules: str(u['rules']),
        palette: strList(u['palette'], 16).filter((c) => /^#[0-9a-f]{6}$/i.test(c)),
        music: str(u['music'], 2000),
        notes: str(u['notes']),
      },
      characters,
      places,
    },
  };
}

export const asJson = (v: unknown): JsonValue => v as JsonValue;
