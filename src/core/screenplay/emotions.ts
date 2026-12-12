/**
 * French dictionary of emotions and intentions, written for Clap.
 * Indications like "(très en colère, menaçant)" are split into parts;
 * each part is matched after removing accents, case and an intensity word.
 */

export interface EmotionDef {
  id: string;
  label: string;
  kind: 'emotion' | 'intention';
  /** Words and phrases (masculine and feminine forms). */
  words: readonly string[];
}

export const EMOTIONS: readonly EmotionDef[] = [
  { id: 'joy', label: 'Joie', kind: 'emotion', words: ['joie', 'joyeux', 'joyeuse', 'heureux', 'heureuse', 'content', 'contente', 'ravi', 'ravie', 'gai', 'gaie'] },
  { id: 'sadness', label: 'Tristesse', kind: 'emotion', words: ['tristesse', 'triste', 'abattu', 'abattue', 'malheureux', 'malheureuse', 'en larmes'] },
  { id: 'anger', label: 'Colère', kind: 'emotion', words: ['colere', 'en colere', 'furieux', 'furieuse', 'fache', 'fachee', 'enerve', 'enervee', 'irrite', 'irritee', 'agace', 'agacee'] },
  { id: 'fear', label: 'Peur', kind: 'emotion', words: ['peur', 'effraye', 'effrayee', 'apeure', 'apeuree', 'terrifie', 'terrifiee', 'peureux', 'peureuse', 'terrorise', 'terrorisee'] },
  { id: 'worry', label: 'Inquiétude', kind: 'emotion', words: ['inquietude', 'inquiet', 'inquiete', 'anxieux', 'anxieuse', 'soucieux', 'soucieuse', 'preoccupe', 'preoccupee'] },
  { id: 'surprise', label: 'Surprise', kind: 'emotion', words: ['surprise', 'surpris', 'etonne', 'etonnee', 'stupefait', 'stupefaite', 'sidere', 'sideree'] },
  { id: 'disgust', label: 'Dégoût', kind: 'emotion', words: ['degout', 'degoute', 'degoutee', 'ecoeure', 'ecoeuree', 'repugne', 'repugnee'] },
  { id: 'calm', label: 'Calme', kind: 'emotion', words: ['calme', 'serein', 'sereine', 'apaise', 'apaisee', 'paisible', 'tranquille', 'pose', 'posee'] },
  { id: 'shyness', label: 'Timidité', kind: 'emotion', words: ['timidite', 'timide', 'gene', 'genee', 'intimide', 'intimidee', 'reserve', 'reservee'] },
  { id: 'nervousness', label: 'Nervosité', kind: 'emotion', words: ['nervosite', 'nerveux', 'nerveuse', 'agite', 'agitee', 'tendu', 'tendue', 'fébrile', 'febrile'] },
  { id: 'pride', label: 'Fierté', kind: 'emotion', words: ['fierte', 'fier', 'fiere', 'orgueilleux', 'orgueilleuse'] },
  { id: 'shame', label: 'Honte', kind: 'emotion', words: ['honte', 'honteux', 'honteuse', 'confus', 'confuse'] },
  { id: 'love', label: 'Tendresse', kind: 'emotion', words: ['tendresse', 'tendre', 'amoureux', 'amoureuse', 'attendri', 'attendrie', 'affectueux', 'affectueuse'] },
  { id: 'curiosity', label: 'Curiosité', kind: 'emotion', words: ['curiosite', 'curieux', 'curieuse', 'intrigue', 'intriguee'] },
  { id: 'boredom', label: 'Ennui', kind: 'emotion', words: ['ennui', 'ennuye', 'ennuyee', 'las', 'lasse', 'blase', 'blasee'] },
  { id: 'tiredness', label: 'Fatigue', kind: 'emotion', words: ['fatigue', 'fatiguee', 'epuise', 'epuisee', 'somnolent', 'somnolente'] },
  { id: 'excitement', label: 'Enthousiasme', kind: 'emotion', words: ['enthousiasme', 'enthousiaste', 'excite', 'excitee', 'impatient', 'impatiente'] },
  { id: 'confidence', label: 'Assurance', kind: 'emotion', words: ['assurance', 'confiant', 'confiante', 'assure', 'assuree', 'sur de lui', 'sure d elle'] },
  { id: 'distrust', label: 'Méfiance', kind: 'emotion', words: ['mefiance', 'mefiant', 'mefiante', 'soupconneux', 'soupconneuse', 'sceptique'] },
  { id: 'jealousy', label: 'Jalousie', kind: 'emotion', words: ['jalousie', 'jaloux', 'jalouse', 'envieux', 'envieuse'] },
  { id: 'relief', label: 'Soulagement', kind: 'emotion', words: ['soulagement', 'soulage', 'soulagee'] },
  { id: 'disappointment', label: 'Déception', kind: 'emotion', words: ['deception', 'decu', 'decue'] },
  { id: 'nostalgia', label: 'Nostalgie', kind: 'emotion', words: ['nostalgie', 'nostalgique', 'reveur', 'reveuse'] },
  { id: 'pain', label: 'Douleur', kind: 'emotion', words: ['douleur', 'souffrant', 'souffrante', 'blesse', 'blessee', 'endolori', 'endolorie'] },
  { id: 'amusement', label: 'Amusement', kind: 'emotion', words: ['amusement', 'amuse', 'amusee', 'rieur', 'rieuse', 'hilare', 'en riant'] },
  { id: 'determination', label: 'Détermination', kind: 'emotion', words: ['determination', 'determine', 'determinee', 'resolu', 'resolue', 'decide', 'decidee'] },
  { id: 'threaten', label: 'Menacer', kind: 'intention', words: ['menacer', 'menacant', 'menacante', 'menace'] },
  { id: 'plead', label: 'Supplier', kind: 'intention', words: ['supplier', 'suppliant', 'suppliante', 'implorant', 'implorante'] },
  { id: 'charm', label: 'Séduire', kind: 'intention', words: ['seduire', 'seducteur', 'seductrice', 'charmeur', 'charmeuse', 'charmant', 'charmante'] },
  { id: 'reassure', label: 'Rassurer', kind: 'intention', words: ['rassurer', 'rassurant', 'rassurante', 'consolant', 'consolante'] },
  { id: 'convince', label: 'Convaincre', kind: 'intention', words: ['convaincre', 'convaincant', 'convaincante', 'persuasif', 'persuasive'] },
  { id: 'command', label: 'Ordonner', kind: 'intention', words: ['ordonner', 'autoritaire', 'imperieux', 'imperieuse', 'severe', 'sec', 'seche'] },
  { id: 'mock', label: 'Se moquer', kind: 'intention', words: ['se moquer', 'moqueur', 'moqueuse', 'ironique', 'sarcastique', 'narquois', 'narquoise'] },
  { id: 'hesitate', label: 'Hésiter', kind: 'intention', words: ['hesiter', 'hesitant', 'hesitante', 'incertain', 'incertaine'] },
  { id: 'defy', label: 'Défier', kind: 'intention', words: ['defier', 'provocant', 'provocante', 'defiant', 'defiante', 'insolent', 'insolente'] },
  { id: 'hide', label: 'Cacher', kind: 'intention', words: ['cacher', 'evasif', 'evasive', 'secret', 'secrete', 'mysterieux', 'mysterieuse'] },
  { id: 'whisper', label: 'Chuchoter', kind: 'intention', words: ['chuchoter', 'chuchotant', 'en chuchotant', 'murmurant', 'en murmurant', 'a voix basse', 'tout bas'] },
  { id: 'shout', label: 'Crier', kind: 'intention', words: ['crier', 'criant', 'en criant', 'hurlant', 'en hurlant', 'a pleine voix'] },
  { id: 'flee', label: 'Fuir', kind: 'intention', words: ['fuir', 'fuyant', 'fuyante', 'pret a fuir'] },
  { id: 'approach', label: 'Aborder', kind: 'intention', words: ['aborder', 'avenant', 'avenante', 'accueillant', 'accueillante', 'chaleureux', 'chaleureuse'] },
];

const INTENSITY: readonly [string, number][] = [
  ['extremement', 1],
  ['terriblement', 1],
  ['tres', 0.85],
  ['vraiment', 0.75],
  ['assez', 0.55],
  ['plutot', 0.5],
  ['un peu', 0.35],
  ['legerement', 0.3],
  ['a peine', 0.2],
];

export const DEFAULT_INTENSITY = 0.6;

/** Lower case, no accents, apostrophes and dashes as spaces, single spaces. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’'`\-_.!?…:"«»]/g, ' ')
    .replace(/œ/g, 'oe')
    .replace(/\s+/g, ' ')
    .trim();
}

const LOOKUP = new Map<string, EmotionDef>();
for (const def of EMOTIONS) for (const w of def.words) LOOKUP.set(fold(w), def);

export interface Indication {
  /** Text of this part, as written. */
  text: string;
  /** Recognised emotion or intention, or null if unknown. */
  emotion: string | null;
  kind: EmotionDef['kind'] | null;
  intensity: number;
}

/** Splits an indication into parts and recognises each part. */
export function readIndication(text: string): Indication[] {
  const parts = text
    .split(/[,;/]|\bet\b/u)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  return parts.map((part) => {
    let f = fold(part);
    let intensity = DEFAULT_INTENSITY;
    for (const [word, value] of INTENSITY) {
      if (f.startsWith(`${word} `)) {
        intensity = value;
        f = f.slice(word.length + 1);
        break;
      }
    }
    const def = LOOKUP.get(f) ?? null;
    return { text: part, emotion: def?.id ?? null, kind: def?.kind ?? null, intensity };
  });
}

export function emotionLabel(id: string): string {
  return EMOTIONS.find((e) => e.id === id)?.label ?? id;
}
