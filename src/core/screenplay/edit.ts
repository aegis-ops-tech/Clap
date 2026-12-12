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
    const after = lines.slice(cut + 1, end + 1);
    if (after.some((l) => l.type !== 'blank')) end = cut;
    return [s.line, end];
  });
}

/**
 * Where the block's trailing line breaks start (with the spaces or tabs of
 * the blank lines between them). A scan from the end: a regular expression
 * here backtracks exponentially on runs of "\r\n".
 */
export function trailingEolStart(block: string): number {
  let start = block.length;
  let i = block.length;
  for (;;) {
    while (i > 0 && (block[i - 1] === ' ' || block[i - 1] === '\t')) i--;
    if (i > 0 && (block[i - 1] === '\n' || block[i - 1] === '\r')) {
      i--;
      start = i;
    } else {
      return start;
    }
  }
}

/** A block's text without its line breaks at the end. */
const body = (block: string): string => block.slice(0, trailingEolStart(block));

/** Line breaks ending a block ("\n\n", "\n" or none at the very end). */
const tail = (block: string): string => block.slice(trailingEolStart(block));

/**
 * Moves scene `from` so that it becomes scene `to` (indices in the scene
 * list). The text between scenes (sections, notes before the first scene)
 * and the line breaks at the end of each place stay where they are, so
 * moving a scene back gives the original text exactly. Returns the text
 * unchanged if a move is not possible.
 */
export function moveScene(text: string, from: number, to: number): string {
  const play = parseScreenplay(text);
  const n = play.scenes.length;
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return text;
  const blocks = sceneBlocks(play.lines, play.scenes);
  const order = [...blocks.keys()];
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved as number);
  let out = '';
  let cursor = 0;
  const eol = dominantEol(text);
  blocks.forEach(([start, end], slot) => {
    out += joined(play.lines.slice(cursor, start));
    const [s, e] = blocks[order[slot] as number] as [number, number];
    // Each place keeps its own line breaks, so moving back restores the text.
    const ending = tail(joined(play.lines.slice(start, end + 1)));
    // A block moved away from the end of the text needs at least one break.
    out += body(joined(play.lines.slice(s, e + 1))) + (ending === '' && slot < blocks.length - 1 ? eol : ending);
    cursor = end + 1;
  });
  out += joined(play.lines.slice(cursor));
  return out;
}
