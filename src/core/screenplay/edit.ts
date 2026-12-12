/**
 * Text edits on a screenplay that keep everything else byte for byte:
 * reordering scenes from the outline.
 */
import { parseScreenplay, type Line } from './parse.ts';

const joined = (lines: readonly Line[]): string => lines.map((l) => l.text + l.eol).join('');

/** Line ending used by the text ("\n" when it has none). */
export function dominantEol(text: string): '\n' | '\r\n' | '\r' {
  const m = /\r\n|\n|\r/.exec(text);
  return (m?.[0] as '\n' | '\r\n' | '\r' | undefined) ?? '\n';
}

/**
 * Line range [start, end] that moves with a scene: from its heading to its
 * last line, leaving behind section titles ("# Acte 2") that open the next
 * part, and the blank lines before them.
 */
function sceneBlocks(lines: readonly Line[], scenes: readonly { line: number; endLine: number }[]): [number, number][] {
  return scenes.map((s) => {
    let end = s.endLine;
    let cut = end;
    while (cut > s.line && (lines[cut]?.type === 'blank' || lines[cut]?.type === 'section' || lines[cut]?.type === 'synopsis')) cut--;
    // Keep trailing blank lines, unless a section follows them.
    const tail = lines.slice(cut + 1, end + 1);
    if (tail.some((l) => l.type !== 'blank')) end = cut;
    return [s.line, end];
  });
}

/** Ends a block with exactly one blank line. */
function closeBlock(block: string, eol: string): string {
  return `${block.replace(/(?:\r\n|\n|\r)+$/, '')}${eol}${eol}`;
}

/**
 * Moves scene `from` so that it becomes scene `to` (indices in the scene
 * list). The text between scenes (sections, notes before the first scene)
 * stays where it is. Returns the text unchanged if a move is not possible.
 */
export function moveScene(text: string, from: number, to: number): string {
  const play = parseScreenplay(text);
  const n = play.scenes.length;
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return text;
  const blocks = sceneBlocks(play.lines, play.scenes);
  const eol = dominantEol(text);
  const order = [...blocks.keys()];
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved as number);
  let out = '';
  let cursor = 0;
  blocks.forEach(([start, end], slot) => {
    out += joined(play.lines.slice(cursor, start));
    const [s, e] = blocks[order[slot] as number] as [number, number];
    out += closeBlock(joined(play.lines.slice(s, e + 1)), eol);
    cursor = end + 1;
  });
  out += joined(play.lines.slice(cursor));
  return out;
}
