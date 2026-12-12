export type SectionId = 'create' | 'characters' | 'story' | 'sound' | 'edit';

export interface Section {
  id: SectionId;
  label: string;
  summary: string;
  /** Build blocks that will fill this section (see docs/SPEC.md § 7). */
  blocks: readonly number[];
}

export const SECTIONS: readonly Section[] = [
  { id: 'create', label: 'Créer', summary: 'Textures, décors et caméra.', blocks: [2, 3, 4] },
  { id: 'characters', label: 'Personnages', summary: 'Génome, évolution et animation.', blocks: [5, 6, 7] },
  { id: 'story', label: 'Scénario', summary: 'Écrire le scénario, les fiches de contexte, puis mettre en scène.', blocks: [1, 8] },
  { id: 'sound', label: 'Son', summary: 'Ambiances, bruitages, musique et voix transformées.', blocks: [9] },
  { id: 'edit', label: 'Montage', summary: 'Timeline, titres et mappage.', blocks: [10] },
];

export function sectionById(id: string): Section {
  return SECTIONS.find((s) => s.id === id) ?? (SECTIONS[0] as Section);
}

/** "au bloc 8" or "aux blocs 2, 3 et 4". */
export function blocksLabel(blocks: readonly number[]): string {
  if (blocks.length === 1) return `au bloc ${blocks[0]}`;
  return `aux blocs ${blocks.slice(0, -1).join(', ')} et ${blocks[blocks.length - 1]}`;
}
