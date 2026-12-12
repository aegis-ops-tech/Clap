/** Example screenplays: shown in the app and used by the tests. */
import { Rng } from '../rng/rng.ts';

export const EXAMPLE_SCREENPLAY = `Titre: Le renard bleu
Auteur: Clap

# Acte 1

EXT. FORÊT — SOIR
[[émotion : inquiet]]

Le renard bleu s'approche du lac, inquiet. La pluie commence à tomber.

RENARD
(à voix basse)
Il y a quelqu'un ?

HIBOU
(moqueur)
Seulement moi, comme chaque soir.

RENARD
(soulagé)
Tu m'as fait peur.

COUPE FRANCHE

INT. TERRIER — NUIT

Le renard se roule en boule près du feu. [[émotion : calme]]

FONDU AU NOIR
`;

const NAMES = ['RENARD', 'HIBOU', 'LOUVE', 'ÉCUREUIL', 'MARIE', 'PAUL', 'CERF', 'CHOUETTE', 'ZOÉ'];
const PLACES = ['FORÊT', 'LAC', 'TERRIER', 'CLAIRIÈRE', 'GROTTE', 'VILLAGE', 'MONTAGNE', 'RIVIÈRE'];
const TIMES = ['JOUR', 'NUIT', 'SOIR', 'AUBE', 'MATIN'];
const ACTIONS = [
  "Le vent se lève sur la plaine.",
  "Elle s'approche lentement, la tête basse.",
  "Un bruit sec. Tout le monde se fige.",
  "Il court jusqu'à la rivière et saute.",
  "La lune éclaire le sentier de pierres.",
  "Les feuilles tombent, rousses et légères.",
];
const LINES = ['Viens, suis-moi.', "Je n'ai pas peur.", 'Qui est là ?', 'Regarde, là-bas !', 'On rentre avant la nuit.', "C'est ici que tout a commencé."];
const INDICATIONS = ['en colère', 'très inquiète', 'joyeux', 'menaçant', 'en chuchotant', 'se tournant vers elle', 'un peu triste'];
const TRANSITIONS = ['COUPE FRANCHE', 'FONDU AU NOIR', 'FONDU ENCHAÎNÉ', 'CUT TO:', '> SMASH CUT'];

/**
 * A screenplay of `scenes` scenes drawn from a seed, with varied endings
 * (\n, \r\n), spaces, notes and forced elements, for tests and demos.
 */
export function generateScreenplay(seed: number, scenes: number, options: { mixedEol?: boolean } = {}): string {
  const rng = new Rng(seed);
  const eols = options.mixedEol ? ['\n', '\r\n', '\n', '\r\n', '\r'] : ['\n'];
  const out: string[] = [];
  const line = (t: string): void => {
    out.push(t + rng.pick(eols));
  };
  if (rng.bool(0.5)) {
    line(`Titre: Essai ${seed}`);
    line('Auteur: Clap');
    line('');
  }
  for (let s = 0; s < scenes; s++) {
    if (s % 5 === 0 && rng.bool(0.6)) {
      line(`# Séquence ${s / 5 + 1}`);
      line('');
    }
    const prefix = rng.pick(['EXT.', 'INT.', 'INT./EXT.', '.EXT', 'ext.', 'INTÉRIEUR']);
    line(`${prefix} ${rng.pick(PLACES)} — ${rng.pick(TIMES)}${rng.bool(0.15) ? ` #${s + 1}#` : ''}`);
    if (rng.bool(0.3)) line(`[[émotion : ${rng.pick(INDICATIONS)}]]`);
    line('');
    const blocks = 1 + rng.int(5);
    for (let b = 0; b < blocks; b++) {
      if (rng.bool(0.45)) {
        line(`${rng.pick(ACTIONS)}${rng.bool(0.2) ? '  ' : ''}${rng.bool(0.15) ? ` [[émotion : ${rng.pick(INDICATIONS)}]]` : ''}`);
      } else {
        const name = rng.pick(NAMES);
        line(`${rng.bool(0.1) ? '@' : ''}${name}${rng.bool(0.15) ? ' (V.O.)' : ''}`);
        if (rng.bool(0.5)) line(`(${rng.pick(INDICATIONS)})`);
        line(rng.pick(LINES));
        if (rng.bool(0.3)) line(rng.pick(LINES));
      }
      line(rng.bool(0.1) ? '\t' : '');
    }
    if (rng.bool(0.4)) {
      line(rng.pick(TRANSITIONS));
      line('');
    }
    if (rng.bool(0.05)) {
      line('/* passage mis de côté');
      line('EXT. NULLE PART — JOUR */');
      line('');
    }
  }
  let text = out.join('');
  if (rng.bool(0.3)) text = text.replace(/\s+$/, '');
  return text;
}
