import { describe, expect, it } from 'vitest';
import { analyzeStory, findSheet, screenplayResource } from './analyze.ts';
import { emptyStory, newCharacter, newPlace, readStory, type StoryContext } from './context.ts';
import { EMOTIONS, fold, readIndication } from './emotions.ts';
import { exportFountain, importFountain } from './fountain.ts';
import { characterName, parseHeading, parseScreenplay, serialize, tokenize, type Screenplay } from './parse.ts';
import { EXAMPLE_SCREENPLAY, generateScreenplay } from './samples.ts';

const types = (text: string): string[] => tokenize(text).map((l) => l.type);

/** Everything but line texts and offsets, to compare two screenplays. */
function shape(p: Screenplay): unknown {
  const { lines: _l, ...rest } = p;
  return JSON.parse(JSON.stringify(rest, (k, v: unknown) => (k === 'text' && typeof v === 'string' ? v.trim().replace(/^!?[>@.!]?/, '') : v)));
}

const SAMPLES: string[] = [
  EXAMPLE_SCREENPLAY,
  '',
  '\n\n\n',
  'Une seule ligne sans fin de ligne',
  'EXT. PLAGE - JOUR\r\n\r\nLes vagues.\r\n',
  'Titre: A\n  suite du titre\nAuteur: B\n\nINT. SALON — NUIT\n\nPAUL\nBonjour.\n',
  '  \t \nACTION avec espaces   \n\n\nMARIE^\n(off)\nSalut\n  \nencore\n',
  '/* caché\nEXT. RIEN — JOUR\n*/\n\n> FIN <\n\n===\n\n~La la la\n\n= résumé\n',
  ...Array.from({ length: 22 }, (_, i) => generateScreenplay(1000 + i, 1 + (i % 9) * 3, { mixedEol: i % 2 === 0 })),
];

describe('screenplay parser', () => {
  it('has 30 sample screenplays', () => {
    expect(SAMPLES).toHaveLength(30);
  });

  it.each(SAMPLES.map((s, i) => [i, s] as const))('round-trips sample %i exactly (spaces and line endings included)', (_i, text) => {
    const lines = tokenize(text);
    expect(serialize(lines)).toBe(text);
    for (const l of lines) expect(text.slice(l.from, l.to)).toBe(l.text);
    expect(() => parseScreenplay(text)).not.toThrow();
  });

  it('recognises each kind of line', () => {
    expect(types('EXT. FORÊT — SOIR\n\nLe renard arrive.\n\nRENARD\n(inquiet)\nQui est là ?\n\nCOUPE FRANCHE\n\nFONDU AU NOIR')).toEqual([
      'heading', 'blank', 'action', 'blank', 'character', 'parenthetical', 'dialogue', 'blank', 'transition', 'blank', 'transition',
    ]);
    expect(types('Titre: X\n\n# Acte\n\n= synopsis\n\n[[note]]\n\n.FLASHBACK\n\n@McGregor\nHello\n\n> centré <\n\n===')).toEqual([
      'title', 'blank', 'section', 'blank', 'synopsis', 'blank', 'note', 'blank', 'heading', 'blank', 'character', 'dialogue', 'blank', 'centered', 'blank', 'pageBreak',
    ]);
    // Capitals alone before a blank line are action, not a character.
    expect(types('\nBOUM !\n\nSuite.')).toEqual(['blank', 'action', 'blank', 'action']);
    // "Est" starts French sentences: no heading without the dot.
    expect(types('Est-ce lui ?\n\nEst arrivé le soir.')).toEqual(['action', 'blank', 'action']);
    expect(types('INTÉRIEUR CUISINE — MATIN')).toEqual(['heading']);
  });

  it('builds scenes, dialogues and sequences', () => {
    const p = parseScreenplay(EXAMPLE_SCREENPLAY);
    expect(p.title).toEqual({ Titre: 'Le renard bleu', Auteur: 'Clap' });
    expect(p.sequences.map((s) => s.title)).toEqual(['Acte 1']);
    expect(p.scenes.map((s) => [s.prefix, s.location, s.time])).toEqual([
      ['EXT.', 'FORÊT', 'SOIR'],
      ['INT.', 'TERRIER', 'NUIT'],
    ]);
    expect(p.scenes[0]?.characters).toEqual(['RENARD', 'HIBOU']);
    expect(p.scenes[0]?.sequence).toBe('Acte 1');
    expect(p.scenes[0]?.duration).toBeGreaterThan(5);
    expect(parseHeading('INT./EXT. VOITURE - NUIT #12#')).toEqual({ prefix: 'INT./EXT.', location: 'VOITURE', time: 'NUIT', number: '12' });
    expect(characterName('@Marie (V.O.)^')).toBe('MARIE');
  });

  it('attaches recognised emotions to their scene, line and dialogue', () => {
    const p = parseScreenplay(EXAMPLE_SCREENPLAY);
    const [forest, burrow] = p.scenes;
    expect(forest?.indications.map((i) => i.emotion)).toEqual(['worry']);
    const dialogues = forest?.elements.filter((e) => e.type === 'dialogue') ?? [];
    const hibou = dialogues[1];
    expect(hibou?.type === 'dialogue' && hibou.parts[1]?.indications.map((i) => i.emotion)).toEqual(['mock']);
    const action = burrow?.elements.find((e) => e.type === 'action');
    expect(action?.type === 'action' && action.indications.map((i) => i.emotion)).toEqual(['calm']);
  });

  it('reads intensity and several parts; keeps unknown parts', () => {
    const r = readIndication('très en colère, menaçant et se tournant vers elle');
    expect(r.map((x) => [x.emotion, x.intensity])).toEqual([
      ['anger', 0.85],
      ['threaten', 0.6],
      [null, 0.6],
    ]);
    expect(r[2]?.text).toBe('se tournant vers elle');
    expect(readIndication('Inquiète')[0]?.emotion).toBe('worry');
    expect(EMOTIONS.length).toBeGreaterThanOrEqual(40);
    expect(fold("Sûre d'elle")).toBe('sure d elle');
  });
});

describe('Fountain', () => {
  it.each(SAMPLES.map((s, i) => [i, s] as const))('sample %i exported then imported gives the same screenplay', (_i, text) => {
    const exported = exportFountain(text);
    expect(shape(parseScreenplay(importFountain(exported)))).toEqual(shape(parseScreenplay(text)));
    expect(exportFountain(importFountain(exported))).toBe(exported);
  });

  it('puts the forced-action marker in the first column, even for an indented line', () => {
    const out = exportFountain('INT. A — JOUR\n\nZoé attend.\n\n   Est arrivé le soir.\n');
    expect(out.split('\n')).toContain('!   Est arrivé le soir.');
  });

  it('forces French elements with Fountain markers', () => {
    expect(exportFountain('Texte.\n\nFONDU AU NOIR\n\nINTÉRIEUR CUISINE — JOUR\n\nZOÉ\nSalut.\n')).toBe('Texte.\n\n>FONDU AU NOIR\n\n.INTÉRIEUR CUISINE — JOUR\n\n@ZOÉ\nSalut.\n');
    expect(exportFountain('CUT TO:\n')).toBe('CUT TO:\n');
  });

  it('marks as action the lines other Fountain apps would misread', () => {
    const text = 'INT. A — JOUR\n\nEst arrivé le soir.\n\nATTENTION :\nla porte grince.\n\nRien à signaler.\n\nZOÉ\nSalut.\n.Ext. lointain.\n';
    const out = exportFountain(text);
    expect(out).toBe('INT. A — JOUR\n\n!Est arrivé le soir.\n\n!ATTENTION :\nla porte grince.\n\nRien à signaler.\n\n@ZOÉ\nSalut.\n.Ext. lointain.\n');
    const back = parseScreenplay(importFountain(out));
    expect(back.lines.filter((l) => l.type === 'action').map((l) => l.text.replace(/^!/, ''))).toEqual(['Est arrivé le soir.', 'ATTENTION :', 'la porte grince.', 'Rien à signaler.']);
  });
});

function ctx(): StoryContext {
  return {
    universe: emptyStory().context.universe,
    characters: [{ ...newCharacter('c1', 'Renard'), aliases: ['Goupil'] }, newCharacter('c2', 'Sanglier')],
    places: [newPlace('p1', 'Forêt')],
  };
}

describe('story analysis', () => {
  it('reports characters without sheet, unused sheets, unknown places and indications', () => {
    const p = parseScreenplay(`${EXAMPLE_SCREENPLAY}\nRENARD\n(se grattant l'oreille)\nBon.\n`);
    const issues = analyzeStory(p, ctx());
    expect(issues.filter((i) => i.kind === 'missing-character').map((i) => i.name)).toEqual(['HIBOU']);
    expect(issues.filter((i) => i.kind === 'unused-character').map((i) => i.name)).toEqual(['Sanglier']);
    expect(issues.filter((i) => i.kind === 'missing-place').map((i) => i.name)).toEqual(['TERRIER']);
    expect(issues.filter((i) => i.kind === 'unknown-indication').map((i) => i.text)).toEqual(["se grattant l'oreille"]);
    expect(issues.find((i) => i.kind === 'missing-character')?.message).toContain('n’a pas de fiche');
  });

  it('matches names without case, accents and with aliases', () => {
    expect(findSheet(ctx().characters, 'GOUPIL')?.id).toBe('c1');
    expect(findSheet(ctx().places, 'FORET')?.id).toBe('p1');
  });

  it('never fails on any text (generated and random)', () => {
    for (let i = 0; i < 200; i++) {
      const text = generateScreenplay(i, 3, { mixedEol: true });
      expect(() => analyzeStory(parseScreenplay(text), ctx())).not.toThrow();
    }
    const chars = 'EXT. ()[]#=@>!~:\n\r\t aéÉ*/^';
    let x = 1;
    for (let i = 0; i < 500; i++) {
      let t = '';
      for (let j = 0; j < 80; j++) {
        x = (x * 1103515245 + 12345) >>> 0;
        t += chars[x % chars.length];
      }
      expect(serialize(tokenize(t))).toBe(t);
      expect(() => analyzeStory(parseScreenplay(t), ctx())).not.toThrow();
    }
  });

  it('builds the screenplay resource', () => {
    const r = screenplayResource(parseScreenplay(EXAMPLE_SCREENPLAY), EXAMPLE_SCREENPLAY);
    expect(r.kind).toBe('screenplay');
    expect(r.meta['source']).toBe(EXAMPLE_SCREENPLAY);
    expect(r.meta['lines']).toBeUndefined();
  });

  it('reads untrusted story data safely', () => {
    const s = readStory({ screenplay: { text: 'abc', selection: { anchor: 99, head: -3 } }, context: { characters: [{ id: 'a', name: 'X', voice: 'robot' }, { id: 'a' }], universe: { palette: ['#ff0000', 'red'] } } });
    expect(s.screenplay.selection).toEqual({ anchor: 3, head: 0 });
    expect(s.context.characters.map((c) => [c.id, c.voice])).toEqual([['a', 'creature'], ['a-b', 'creature']]);
    expect(s.context.universe.palette).toEqual(['#ff0000']);
    expect(readStory(undefined)).toEqual(emptyStory());
  });
});

describe('unknown emotions in notes', () => {
  it('are reported on a line of dialogue too', () => {
    const p = parseScreenplay('INT. A — JOUR\n\nZOÉ\nBonjour. [[émotion : xyz]]\n');
    const issues = analyzeStory(p, emptyStory().context);
    expect(issues.filter((i) => i.kind === 'unknown-indication').map((i) => [i.text, 'line' in i ? i.line : -1])).toEqual([['xyz', 3]]);
  });
});

describe('emotion words offered by the editor', () => {
  it('every label, as typed in an indication, is recognised', () => {
    for (const e of EMOTIONS) {
      const [part] = readIndication(e.label.toLocaleLowerCase('fr-FR'));
      expect(part?.emotion, e.label).toBe(e.id);
      const [strong] = readIndication(`très ${e.label.toLocaleLowerCase('fr-FR')}`);
      expect(strong?.intensity, e.label).toBe(0.85);
    }
  });
});
