# Clap — Cahier des charges

Statut : **v0.5** (2026-12-12), aligné sur le document « Studio
vidéo autonome — prompts pour Claude Code ». Les passages marqués ❓
attendent une décision (voir § 8).

---

## 1. Objet

Clap est un studio vidéo personnel qui fonctionne **entièrement sur
l'appareil**, sans réseau, sur téléphone, portable et ordinateur de bureau.
Tout ce qui apparaît dans un film (textures, décors, personnages, mouvements,
sons, musique) est **calculé par le code de Clap** à partir d'une graine et de
réglages, ou provient de **fichiers de l'utilisateur** (vidéos, photos, sons,
voix enregistrée).

Le rendu est de l'**animation 3D stylisée**. Pas de vidéo photoréaliste, pas
de retouche par phrase, pas de voix de synthèse réaliste.

Chaîne de fabrication d'un film :

```
scénario + contexte (univers, personnages, lieux, émotions)
        │
        ▼
   mise en scène ──► plans (scripts de scène, avec émotions et intentions)
                                  │
 textures ──► environnement ──────┤
 génome ──► personnage ──► animation
   ▲                              │
 évolution                        ▼
                    caméra ──► rendu ──► montage ──► export / mappage
 son procédural ─────────────────────────┘
```

Hors fichiers importés, un projet se résume à des graines, des réglages et
des génomes : c'est un petit fichier.

### 1.1 Principes non négociables (rappel de CLAUDE.md)

| Principe | Conséquence vérifiable |
|---|---|
| Aucune requête vers un tiers | Règle de sécurité CSP `default-src 'self'` ; tout test e2e échoue dès que la page demande une adresse extérieure. |
| Hors ligne | Service worker ; test e2e qui recharge l'application réseau coupé. |
| Aucun média tiers, aucune IA | Le dépôt ne contient aucun fichier image, son ou modèle 3D (contrôle dans `pnpm check`), hors icônes générées par notre script, polices OFL listées et médias **CC0** listés avec leur source et leur empreinte dans `docs/media-cc0.json` (exception accordée le 2026-12-13). Aucun réseau de neurones, même pour débruiter. |
| Reproductible | Même graine et mêmes réglages donnent les mêmes données (§ 3.4). |
| Calculs lourds hors de l'interface | Les générateurs s'exécutent dans des Web Workers. |
| Licences contrôlées | `pnpm check` refuse toute dépendance hors liste ; une licence interdite ajoutée exprès fait échouer le contrôle. |
| 0 € à l'usage | Aucune clé d'API, aucune base de données distante, aucun paiement. |

### 1.2 Glossaire

- **Graine** : nombre entier qui fixe tous les tirages « au hasard » d'un
  générateur.
- **Réglages** : paramètres choisis par l'utilisateur (curseurs, listes,
  couleurs).
- **Module** : une partie de Clap qui transforme graine, réglages et
  ressources en nouvelles ressources. Chaque module est un paquet séparé,
  testé seul et sans réseau.
- **Ressource** : donnée produite par un module (texture, maillage, son…),
  utilisable par les autres modules.
- **Nœud** : une utilisation d'un module dans un projet (module, graine,
  réglages, ressources d'entrée).
- **Scénario** : le texte du film, écrit par l'utilisateur : scènes, actions,
  répliques, émotions.
- **Contexte** : ce qui donne vie au scénario : l'univers, les fiches des
  personnages (caractère, objectifs, relations), les fiches des lieux.
- **Plan** : une scène d'une durée donnée, filmée par une caméra.
- **Projet** : l'ensemble des nœuds, des plans, de la timeline et des
  fichiers importés.

---

## 2. Appareils et interface générale

### 2.1 Appareils visés

| Classe | Largeur de test | Navigateurs | Objectif |
|---|---|---|---|
| Téléphone Android | 390 px | **Chrome** (référence) | Aperçu à 30 images/s en qualité moyenne |
| iPhone | 390 px | Chrome et Safari (tous deux sur le moteur WebKit d'Apple) | Doit fonctionner, avec les replis ci-dessous si une fonction manque |
| Portable | 1366 px | **Microsoft Edge et Google Chrome** | Aperçu à 60 images/s en qualité moyenne |
| Bureau | 1920 px | **Microsoft Edge et Google Chrome** | Aperçu à 60 images/s en haute qualité |

Navigateurs de référence : Chrome et Edge (moteur Chromium). L'iPhone est
aussi visé : sur iPhone, tous les navigateurs, Chrome compris, utilisent le
moteur WebKit d'Apple, qui peut manquer certaines fonctions (encodeurs
vidéo ou audio, WebGPU selon la version d'iOS). Clap les détecte et applique
les replis du tableau ci-dessous. Firefox n'est pas visé en priorité.

Fonctions détectées à l'exécution, avec repli :

| Fonction | Si absente |
|---|---|
| WebGPU | WebGL 2 (Three.js choisit le moteur de rendu) |
| OffscreenCanvas dans un Worker | Rendu sur le fil principal, qualité abaissée |
| WebCodecs (encodeur vidéo) | Export en suite d'images PNG et son WAV (§ 5.4) |
| Codec précis (VP9, AV1, H.264, Opus, AAC) | Codec suivant dans la liste de préférence |
| OPFS | IndexedDB seule |

Un écran « Capacités de l'appareil » affiche ce qui a été détecté et le
repli choisi.

### 2.2 Disposition de l'écran

**Téléphone (< 768 px)** : une seule chose à la fois.
- En haut : l'aperçu, pleine largeur.
- En dessous : un tiroir de réglages qu'on fait glisser vers le haut.
- En bas : une barre de navigation (Créer, Personnages, Scénario, Son,
  Montage).
- Zones tactiles d'au moins 44 × 44 px ; pincer pour zoomer, deux doigts
  pour tourner la vue.

**Ordinateur (≥ 768 px)** : panneaux latéraux.
- À gauche : la liste des modules et des nœuds du projet.
- Au centre : l'aperçu.
- À droite : l'inspecteur (réglages du nœud choisi).
- En bas : la timeline (dans l'onglet Montage).
- Raccourcis clavier : espace (lecture), Ctrl+Z / Ctrl+Maj+Z, etc.

**Thème** clair et sombre, qui suit le réglage du système par défaut.

### 2.3 Éléments communs à tous les modules

- **Champ « Graine »** : 8 caractères hexadécimaux (ex. `3F9A21C0`) ; un
  bouton « dé » en tire une nouvelle (tirage fait par l'interface avec
  `crypto.getRandomValues`, jamais dans un générateur) ; un verrou empêche
  le changement.
- **Réglages générés automatiquement** depuis la description du module
  (§ 3.3) : curseur, liste, case, couleur.
- **Variantes** : bouton qui propose huit variantes par petite mutation des
  réglages (textures, décors, caméra…).
- **Préréglages et bibliothèque** : chaque module fournit des préréglages ;
  l'utilisateur enregistre les siens.
- **Annuler / rétablir** sur tout le projet.
- **Progression** et bouton « Annuler le calcul » pour tout calcul de plus
  de 300 ms.
- Langue de l'interface : français.

---

## 3. Interface commune des modules

C'est le contrat qui permet à chaque module d'utiliser le résultat d'un autre
**sans connaître son fonctionnement**.

### 3.1 La graine

- Entier non signé de 32 bits.
- **Sous-graines** : un module ne consomme jamais directement la graine de
  son parent. Il dérive des sous-graines nommées :
  `derive(graine, "tronc")`, `derive(graine, "feuilles")`. Ajouter un tirage
  dans un module ne décale donc pas les autres.
- Générateur de nombres : **PCG32**, écrit par nous à partir de la
  publication d'origine. Fonction de mélange : `fmix32` (finaliseur de
  MurmurHash3, domaine public).
- Les modules reçoivent un objet `Rng` ; ils n'ont accès ni à
  `Math.random`, ni à `Date.now`, ni à `performance.now`. Une règle de lint
  l'interdit dans le code des générateurs.

### 3.2 Les réglages

- Objet JSON simple (nombres, textes, booléens, listes, objets).
- Chaque module publie un **schéma** : type, bornes, pas, valeur par défaut,
  libellé français, aide.
- Avant le calcul, les réglages sont **normalisés** : clés triées, nombres
  ramenés sur leur pas, valeurs manquantes remplacées par les valeurs par
  défaut. C'est cette forme qui sert au calcul et à l'identifiant (§ 3.5).
- La finesse de calcul (taille de texture, finesse du maillage, niveau de
  qualité) est un **réglage explicite**. L'appareil propose seulement des
  valeurs par défaut adaptées (basse, moyenne, haute) ; il ne modifie jamais
  les données en silence.

### 3.3 La définition d'un module

Description en TypeScript (le nom exact des champs pourra évoluer, pas leur
sens) :

```ts
interface ModuleDef<S, In, Out extends Resource> {
  id: string;               // "texture.wood"
  version: number;          // à incrémenter dès que la sortie change
  label: string;            // "Bois"
  settings: Schema<S>;      // § 3.2
  presets: Record<string, Partial<S>>;
  inputs: PortSpec<In>;     // types de ressources attendues
  output: ResourceKind;     // type de ressource produite
  run(job: Job<S, In>, ctx: RunContext): Promise<Out>;
}

interface Job<S, In> {
  seed: number;             // graine du nœud
  settings: S;              // réglages normalisés
  inputs: In;               // ressources d'entrée, déjà chargées
}

interface RunContext {
  rng(label: string): Rng;  // sous-graine dérivée et générateur prêt
  progress(fraction: number): void;
  signal: AbortSignal;      // annulation
}
```

Règles :
1. `run` est **pure** : son résultat ne dépend que de `seed`, `settings` et
   `inputs`. Pas d'accès au DOM, au réseau, à l'heure ou au stockage.
2. `run` s'exécute dans un **Worker** (exception : le rendu sonore, § 5.9).
   Les ressources circulent sous forme d'objets simples et de tableaux typés
   transférés sans copie.
3. Un module n'importe que le noyau et les contrats, **jamais** le code d'un
   autre module (règle de lint). Il ne connaît des autres que les types de
   ressources.
4. Une entrée invalide donne une erreur typée `ModuleError` avec un message
   en français, jamais un plantage.

### 3.4 Ce que « mêmes données » veut dire

| Données | Garantie |
|---|---|
| Ressources calculées sur le processeur (maillages, textures, génomes, scripts) | **Identiques à l'octet près** sur le même appareil et le même navigateur. |
| Son | Mêmes échantillons sur le même appareil et le même navigateur. |
| Images rendues par la carte graphique | Proches à une tolérance près (écart moyen par pixel ≤ 1 %), pas identiques. |
| Fichier vidéo exporté | Pas identique à l'octet (les encodeurs diffèrent) ; les images avant encodage respectent la ligne ci-dessus. |

Entre navigateurs ou appareils différents, les résultats peuvent différer
très légèrement (les fonctions `Math.sin`, `Math.exp`… ne sont pas
garanties identiques). ❓ Q4.

### 3.5 Les ressources

```ts
interface Resource {
  kind: ResourceKind;       // "texture" | "mesh" | "character" | …
  format: number;           // version du format de ce type
  key: string;              // identifiant (ci-dessous)
  meta: Record<string, JsonValue>;
  data: Record<string, TypedArray>;
}
```

- **Identifiant** : `key = hash(id du module, version, graine, réglages
  normalisés, clés des ressources d'entrée)`. Deux nœuds identiques
  partagent la même ressource.
- **Empreinte du contenu** : `contentHash(resource)` sert aux tests « même
  entrée, mêmes octets ».
- Les ressources sont **immuables** et mises en cache dans OPFS.

Types de ressources prévus :

| Type | Contenu | Produit par |
|---|---|---|
| `texture` | Couleur, relief, normale, rugosité (+ métal, occlusion), taille, répétable | Textures |
| `heightfield` | Grille de hauteurs Float32, taille, échelle | Environnements |
| `environment` | Terrain, biomes, eau, ciel, nuages, soleil, météo, objets placés (instances), niveaux de détail | Environnements |
| `genome` | Deux copies de chaque gène, dominances, version du tableau des gènes | Génome, Évolution |
| `character` | Maillage, squelette avec limites d'articulation, poids de déformation, matériaux, points d'attache (yeux, pieds), tempérament | Personnages |
| `population` | Génomes de la génération, parents, gènes verrouillés, généalogie | Évolution |
| `animation` | Pistes par os à 60 Hz, événements (pied posé, saut…) | Animation |
| `screenplay` | Scénario structuré : séquences, scènes (lieu, moment), lignes d'action, répliques, indications d'émotion ; texte source conservé tel quel | Scénario |
| `story-context` | Fiche univers, fiches personnages (lien vers `genome`/`character`, caractère, objectifs, relations, façon de bouger), fiches lieux (lien vers `environment`, heure, météo) | Scénario |
| `scene-script` | Plans : décor, distribution, actions minutées avec **émotion et intention**, répliques minutées, lumière, caméra, sons, transitions ; rapport d'analyse | Mise en scène |
| `camera-path` | Positions, orientations, focale au cours du temps | Caméra |
| `audio` | PCM stéréo 48 kHz, marqueurs | Son |
| `frames` | Suite d'images rendues (stockées dans OPFS) | Caméra / rendu |
| `timeline` | Pistes, plans, transitions, titres, sous-titres, effets | Montage |
| `mapping` | Coins, points clés, surfaces de projection | Mappage |
| `video-file` | Fichier encodé (WebM / MP4) | Export |

### 3.6 Le graphe du projet

- Un projet est un **graphe sans cycle** de nœuds.
- Quand un réglage change, seuls les nœuds qui en dépendent sont recalculés.
- Sauvegarde automatique : IndexedDB pour la description, OPFS pour les
  données lourdes.
- Export / import d'un projet en **un seul fichier** (description + fichiers
  importés ; les ressources calculées ne sont pas incluses puisqu'on peut
  les recalculer).

---

## 4. Stratégie de test commune

| Niveau | Outil | Ce qui est vérifié |
|---|---|---|
| Unitaire | Vitest | Logique de chaque module ; **empreintes de référence** : pour une graine et des réglages fixés, l'empreinte du résultat est inscrite dans le test ; si elle change, le module doit changer de `version`. |
| Propriétés | Vitest | Sur de nombreuses graines tirées d'une graine fixe : pas de `NaN`, valeurs dans les bornes, invariants du module. |
| Worker | Vitest + navigateur | Le même calcul dans un Worker et sur le fil principal donne la même empreinte. |
| Bout en bout | Playwright, 390 / 1366 / 1920 px | Parcours utilisateur ; aucune requête extérieure ; fonctionnement hors ligne ; captures d'écran comparées avec tolérance. |
| Performance | Playwright | Temps de calcul et images/s mesurés et comparés aux budgets. |
| Sur votre téléphone | à la main | Liste fournie à chaque bloc (30 images/s, export, mode avion…). |

Limite connue : Chromium sans écran (utilisé par les tests) n'a en général
pas WebGPU. Les tests automatiques couvrent le chemin **WebGL 2** ; le chemin
WebGPU est vérifié à la main.

---

## 5. Les modules

Chaque module suit le même plan : rôle, écran, entrées, sorties, tests,
limites. Le numéro du bloc de construction est indiqué entre crochets.

### 5.0 Socle [bloc 0]

**Rôle.** Projet Vite + React + TypeScript strict, en PWA installable qui
s'ouvre hors ligne ; interface adaptative (navigation en bas sur téléphone,
panneaux latéraux sur ordinateur) ; thème clair et sombre ; garde-fous.

**Garde-fous.**
- `pnpm check` : types, lint, tests unitaires, contrôle des licences.
- `pnpm e2e` aux trois largeurs ; tout test échoue si la page demande une
  adresse extérieure.
- CSP qui bloque les connexions extérieures.
- Hook Stop de Claude Code qui lance `pnpm check`.
- Agent « reviewer » en lecture seule dans `.claude/agents/`, qui compare le
  code à ce document.

**Tests automatiques.** L'application s'ouvre réseau coupé ; une requête
extérieure ajoutée exprès fait échouer les tests ; une licence interdite
ajoutée exprès fait échouer `pnpm check`.

**Limites.** Écrans encore vides : le socle ne crée rien.

---

### 5.1 Noyau reproductible et projets [bloc 1]

**Rôle.** Fournit à tous les autres : graines et sous-graines, générateur
PCG32, **bibliothèque de bruits écrite par nous** (valeur, gradient,
simplex, Worley, somme fractale), normalisation des réglages, empreintes,
graphe du projet, cache, file de Workers avec progression et annulation,
stockage des projets, détection des capacités.

**À l'écran.**
- Téléphone et ordinateur : écran « Projets » (créer, ouvrir, dupliquer,
  supprimer, exporter / importer en un fichier) ; écran « Capacités de
  l'appareil » ; écran « Stockage » (espace utilisé, vider le cache,
  stockage persistant demandé et son état).

**Entrées.** Définitions de modules ; graphe du projet ; fichiers importés.

**Sorties.** Ressources mises en cache ; état des calculs (en file, en
cours, progression, erreur) ; rapport de capacités.

**Tests automatiques.**
- PCG32 et `fmix32` : valeurs de référence inscrites dans le test.
- Même graine, mêmes valeurs ; deux étiquettes différentes donnent des
  sous-graines différentes sur 100 000 essais.
- Bruits : valeurs de référence ; bornes respectées ; bruits répétables
  (raccord des bords) quand on le demande.
- Normalisation : l'ordre des clés est sans effet ; arrondi au pas ;
  valeurs par défaut.
- Graphe : changer un réglage ne recalcule que les descendants.
- Exporter, effacer puis réimporter un projet redonne le même projet
  (même empreinte).
- Un calcul annulé s'arrête et ne laisse rien de corrompu.
- L'interface reste fluide pendant un calcul (aucune tâche longue de plus
  de 50 ms sur le fil principal pendant un calcul lourd).
- Lint : `Math.random` ajouté dans un générateur fait échouer la règle.
- Capacités simulées (WebGPU absent, encodeur absent…) → bon repli.

**Limites.**
- Le navigateur peut effacer les données si le stockage persistant est
  refusé (surtout sur iPhone) ; Clap le signale et propose d'exporter.
- Taille d'un projet bornée par le quota du navigateur.

---

### 5.2 Textures procédurales [bloc 2]

**Rôle.** Atelier de matières, sans aucune image extérieure.
Générateurs : bruits fractals, Voronoï (Worley), **réaction-diffusion**
(motifs de Turing), **automates cellulaires**. Matières réglables : pierre,
bois, métal, terre, sable, eau, écorce, peau, écailles, pelage.

**À l'écran.**
- Téléphone : aperçu sur sphère ou cube (bouton pour basculer), curseurs
  dans le tiroir, graine, huit variantes, bibliothèque.
- Ordinateur : en plus, les cartes séparées (couleur, relief, normale,
  rugosité) côte à côte et une vue « répétition 3 × 3 » pour voir les
  raccords.
- Export PNG d'une texture (les deux).
- Temps de calcul affiché.

**Entrées.** Graine ; réglages (matière, résolution 256 à 2048, couleurs,
échelle, paramètres propres à la matière).

**Sorties.** Ressource `texture` : couleur, relief, normales, rugosité,
répétables sans raccord visible.

**Tests automatiques.**
- Bords opposés raccordés : l'écart entre bord gauche et bord droit (et
  haut / bas) n'est pas plus grand qu'entre deux colonnes voisines au
  milieu.
- Même graine, mêmes données (empreinte de référence par préréglage).
- Valeurs dans leurs limites : rugosité dans [0, 1], normales de longueur
  1 ± 1 %, pas de `NaN`.
- Réaction-diffusion : nombre d'itérations fixé, résultat stable.
- Une texture n'est ni uniforme ni noire (moyenne et écart type dans une
  plage propre à chaque matière).
- Temps de calcul d'une texture 1024 px mesuré et affiché ; objectif
  moins de 3 s sur ordinateur.

**Limites.**
- Catalogue de matières réglables, pas d'éditeur de nœuds libre.
- Calcul sur le processeur : en 2048 px, plusieurs secondes sur téléphone.
- Réaction-diffusion lente en haute résolution (nombre d'itérations
  plafonné).

---

### 5.3 Environnements [bloc 3]

**Rôle.** Décors calculés avec les textures du bloc 2 :
- terrain en bruit fractal, **érosion simulée**, **biomes** selon
  l'altitude et l'humidité ;
- ciel, soleil, nuages, brouillard, cycle jour / nuit, eau, pluie, neige ;
- végétation par **L-systèmes**, rochers, **bâtiments par grammaire de
  formes** ;
- instanciation et **niveaux de détail** ; qualité basse, moyenne ou haute
  selon l'appareil ;
- six modèles : forêt, désert, montagne, île, ville, intérieur.

**À l'écran.**
- Téléphone : vue 3D qu'on parcourt au doigt ; choix du modèle ; curseur
  « heure » ; météo ; réglages (relief, érosion, eau, densité de
  végétation, densité de bâtiments) ; huit variantes.
- Ordinateur : en plus, vue de dessus (carte des biomes) et réglage de
  chaque couche.

**Entrées.** Graine ; réglages (modèle, taille, relief, érosion, niveau de
l'eau, humidité, densités, heure, météo, qualité) ; ressources `texture`
choisies automatiquement selon le biome, remplaçables.

**Sorties.** `heightfield` et `environment` (instances, niveaux de détail,
lumière, météo).

**Tests automatiques.**
- Même graine, même décor (empreinte de référence par modèle).
- Aucun objet sous le sol ni flottant ; aucun objet sous l'eau sauf ceux
  prévus pour.
- Aucun maillage invalide (arbres, rochers, bâtiments : pas de triangle
  dégénéré, pas de `NaN`).
- Images de référence des six modèles, comparées avec tolérance.
- 30 images par seconde en qualité moyenne sur le profil téléphone simulé
  (et à vérifier sur votre téléphone).

**Limites.**
- Terrain d'un seul tenant (pas de monde infini) ; pas de grottes ni de
  surplombs.
- « Intérieur » : pièces simples (murs, sols, portes, fenêtres, quelques
  meubles calculés), pas d'architecture détaillée.
- Eau : surface animée et reflets simples, pas de simulation de fluide.
- Pluie et neige : particules, sans accumulation.

### 5.3b Photo finale [bloc 3d]

**Rôle.** Une image du décor bien plus proche d'une photo que l'aperçu, au
prix du temps de calcul ; le bloc 4 s'en servira pour chaque image de la
vidéo.
- Depuis la vue du décor, un bouton calcule l'image en suivant le trajet
  de la lumière (lancer de rayons, WebGPU) : lumière indirecte, ombres
  douces, reflets. Toujours avec tous les effets de la qualité haute, quelle
  que soit celle de l'aperçu.
- Taille 1280 × 720 ou 1920 × 1080 ; finition « brouillon » ou « finale »
  (nombre de passes) ; progression, temps écoulé ; arrêt possible ;
  téléchargement en PNG (la bibliothèque d'images viendra avec le bloc 4).
- **Sans WebGPU** (ou s'il échoue) : repli par accumulation d'images de
  l'aperçu légèrement décalées (bords lissés, ombres douces). Moins
  réaliste, mais disponible partout ; la raison de l'échec est affichée.
- Pas de débruitage par réseau de neurones (règle « aucune IA »).

**Tests automatiques.**
- Repli : la photo est calculée, affichée et téléchargée ; elle peut être
  arrêtée (le navigateur de test n'a pas WebGPU).
- Même graine, même suite de décalages ; courbe de tons identique à celle
  de l'aperçu ; lignes dans le bon ordre.

**Limites.**
- Le lancer de rayons demande WebGPU (Chrome sur Android et ordinateur,
  Safari récent) ; il se vérifie sur vos appareils, pas dans les tests
  automatiques.
- L'herbe en brins, le vent, la pluie, la neige et le brouillard ne
  figurent pas dans le lancer de rayons (l'herbe reste dans la couleur du
  sol).
- Le repli n'a pas l'occlusion ambiante de l'aperçu en qualité haute (les
  ombres douces et la lumière du ciel y sont) ; il demande des images en
  demi-flottants (WebGL 2 avec `EXT_color_buffer_float`, présent sur les
  appareils récents).
- Pendant la photo, l'aperçu s'arrête ; les réglages changés entre-temps
  (heure, météo, qualité, décor) s'appliquent dès la fin.
- La photo améliore la lumière, pas la forme des objets (arbres et
  bâtiments du bloc 3a).

### 5.3c Médias CC0 importés [bloc 3e]

- Une matière (image de couleur, et si on les a, relief et rugosité) ou un
  ciel HDR (`.hdr`) téléchargés par vous, par exemple sur Poly Haven. La
  matière remplace une couche du décor ; le ciel éclaire le décor et la
  photo finale. Fichiers gardés dans le projet, source et licence notées.
- Fichiers du dépôt : un média CC0 doit être listé dans
  `docs/media-cc0.json` avec sa source, sa licence et son empreinte, sinon
  `pnpm check` échoue (contrôle déjà en place depuis le bloc 3d).
- Tests : lecture d'un `.hdr` construit par le test ; fichiers abîmés
  refusés avec un message ; matière importée appliquée à une couche.

---

### 5.4 Caméra et export [bloc 4 — première vidéo]

**Rôle.** Placer et animer la caméra, rendre les images, produire le
fichier vidéo.
- Trajectoires par points clés : travelling, orbite, panoramique, zoom,
  léger tremblement (calculé à partir de la graine).
- Formats 16:9, 9:16 et 1:1 ; durée ; 30 images par seconde.
- **Durée et temps de production** : pas de durée maximale fixée. Avant
  chaque export, Clap affiche le temps estimé, calculé d'après le **temps
  moyen constaté sur cet appareil** (moyenne des derniers exports, en
  secondes de calcul par seconde de film, pour chaque résolution).
  Pendant l'export : progression et temps restant.
- **Résolutions proposées** : 720p par défaut sur téléphone ; 1080p par
  défaut sur ordinateur ; 4K proposé seulement si l'encodeur de l'appareil
  l'accepte.
- Rendu **image par image**, indépendant de la vitesse de l'appareil,
  encodé avec WebCodecs et Mediabunny.

**À l'écran.**
- Téléphone : choix du mouvement ; points clés posés en déplaçant la vue au
  doigt puis « Ajouter un point » ; lecture.
- Ordinateur : vue libre avec le cadre de la caméra et la trajectoire,
  modifiable à la souris.
- Écran « Exporter » (les deux) : format, résolution, durée, codec
  proposé, estimation de la taille et du temps, progression, annulation,
  partage ou enregistrement du fichier.

**Entrées.** Graine ; réglages (mouvement, points clés, focale, format) ;
`environment`, personnages animés, `scene-script` ; pour l'export,
`timeline` et `audio`.

**Sorties.** `camera-path`, `frames`, `video-file`.

**Codecs** (vérifiés avec `isConfigSupported`) :
1. Par défaut : **WebM, vidéo VP9 (ou AV1), son Opus** — formats conçus pour
   être sans redevance.
2. Proposé sur iPhone et Mac, où le WebM ne se lit pas toujours : **MP4,
   vidéo H.264** (son : ❓ voir § 8, incertitudes).
3. Repli si aucun encodeur vidéo : suite d'images PNG + son WAV dans un
   fichier `.zip` fabriqué par notre code.

**Tests automatiques.**
- Un clip de 5 s a la bonne durée et le bon nombre d'images (fichier relu
  avec Mediabunny), la bonne résolution et une piste son de bonne durée.
- Trajectoire continue et passage par les points clés aux bons instants.
- Tremblement : même graine, même tremblement.
- Repli : encodeur simulé absent → `.zip` valide.
- Annulation : aucun fichier partiel laissé.
- Mémoire : les images sont encodées au fil de l'eau, jamais toutes en
  mémoire.
- Estimation : après trois exports simulés de durées connues, le temps
  estimé du suivant suit la moyenne constatée.
- Sur votre téléphone : export 720p de 10 s sans plantage ; le fichier se
  lit dans la galerie.

**Limites.**
- L'export prend plus de temps que la durée du film sur téléphone.
- La prise en charge des codecs varie selon le navigateur et sa version ;
  le repli s'applique.

---

### 5.5 Génome et maillage des personnages [bloc 5]

**Rôle.** Aucun modèle 3D extérieur. Un **génome diploïde** (deux copies de
chaque gène, avec dominance) décrit : le plan du corps en **graphe de
segments** (symétrie, répétitions), les proportions, la tête, les yeux, les
membres, les couleurs, les motifs de peau et le **tempérament**.

Développement : génome → squelette → volume (champ de distances) →
maillage → poids de déformation → peau (textures du bloc 2).

Plans de départ : **humanoïde, quadrupède, créature libre**.

**À l'écran.**
- Téléphone : aperçu tournant ; curseurs lisibles (taille, pattes, tête…)
  qui modifient les gènes ; bouton « Au hasard » ; bibliothèque.
- Ordinateur : en plus, vue du génome (les deux copies de chaque gène, la
  dominance, la valeur exprimée), affichage du squelette et du maillage en
  fil de fer, nombre de triangles.

**Entrées.** Graine (génome tiré au hasard depuis un plan de départ) ou
ressource `genome` ; réglages (qualité du maillage : basse, moyenne,
haute).

**Sorties.** `genome`, `character`.

**Tests automatiques.**
- 1 000 génomes tirés au hasard donnent des maillages **fermés et
  valides** (chaque arête partagée par deux triangles, pas de triangle
  dégénéré), **sans morceau détaché** (une seule pièce).
- Même génome, même personnage (empreinte de référence).
- Dominance : génome construit à la main → la valeur exprimée est celle
  attendue.
- Poids de déformation : au plus 4 os par sommet, somme = 1.
- Squelette : un seul os racine, pas de cycle, chaque membre porteur se
  termine par un pied posé au sol au repos.
- Moins de 2 s par personnage sur votre téléphone en qualité moyenne
  (mesuré et affiché).

**Rendu naturel** (décision du 2026-12-13, remplace « stylisés, pas
réalistes ») : le personnage doit paraître vivant.
- Peau translucide (la lumière traverse les oreilles, le nez, les doigts),
  relief fin (pores, rides, plis) et rugosité variable, couleurs non
  uniformes (rougeurs, veines).
- Yeux qui reflètent la lumière (cornée brillante, iris, pupille),
  paupières qui clignent.
- Proportions plausibles pour l'humanoïde (corps, visage) ; muscles et
  graisse modifient la silhouette.
- Pelage, cheveux : en brins calculés quand la qualité le permet (haute),
  sinon texture avec relief.
- Même chaîne d'éclairage que les décors (bloc 3c) : ombres, lumière du
  ciel, occlusion.
- Base possible pour l'humanoïde : maillage libre CC0 (MakeHuman) déformé
  par le génome, si le résultat est meilleur que le maillage calculé
  (décision prise et notée au bloc 5).

**Limites.**
- Vêtements simples (calculés), pas de tissu simulé au bloc 5.
- Qualité moyenne sur le téléphone : peau et yeux gardés, brins remplacés
  par une texture.

---

### 5.6 Évolution [bloc 6]

**Rôle.** Faire naître de nouvelles générations.
- Population de **12 personnages** en grille ; l'utilisateur choisit les
  parents.
- Reproduction : **méiose avec enjambement**, fécondation, puis mutations
  (taux réglable, **duplication et perte de segments**).
- **Verrouillage de traits**, **arbre généalogique**, retour à une
  génération passée.
- **Mode automatique** : sélection selon des critères réglables (taille,
  vitesse, stabilité).

**À l'écran.**
- Téléphone : grille 3 × 4 de vignettes animées ; toucher pour choisir les
  parents ; « Génération suivante » ; taux de mutation ; agrandir une
  vignette ; verrouiller un trait.
- Ordinateur : grille 4 × 3 ou 6 × 2, arbre généalogique navigable,
  critères du mode automatique avec leurs poids.
- « Garder » envoie une créature dans la bibliothèque de personnages.

**Entrées.** Graine ; réglages (taux de mutation, critères et poids, mode
manuel ou automatique, traits verrouillés) ; génomes de départ ; **choix de
l'utilisateur** (enregistrés dans le projet pour pouvoir rejouer).

**Sorties.** `population`.

**Tests automatiques.**
- Sur 10 000 descendants, les **proportions de Mendel** sont respectées
  pour un gène témoin (test statistique du khi-deux, seuil fixé).
- À 0 % de mutation, aucun gène nouveau.
- Un trait verrouillé ne change pas.
- Rejouer la même histoire (graine + choix) redonne la même lignée.
- Mode automatique : la note moyenne progresse sur 30 générations pour un
  critère simple.

**Limites.**
- Vignettes calculées en qualité basse.
- « Vitesse » et « stabilité » sont estimées à partir de la forme et de
  l'animation (§ 5.7), pas par une simulation physique complète.

---

### 5.7 Animation [bloc 7]

**Rôle.** Animer tous les corps issus du génome, avec un **mouvement
naturel** (décision du 2026-12-13) : poids et inertie (le bassin monte et
descend, le corps se penche dans les virages), mouvements secondaires
(chair, cheveux, queue, oreilles qui suivent avec retard), aucun geste
parfaitement répété (petites variations tirées de la graine), transitions
douces entre les actions, équilibre conservé sur les pentes.
- **Cinématique inverse** ; marches à 2, 4 ou 6 pattes calculées d'après
  les proportions ; course, saut, repos.
- Appuis adaptés au relief, regard qui suit une cible, respiration,
  réactions selon le tempérament.
- Déplacement le long d'un **chemin dessiné au doigt ou à la souris**, avec
  **évitement des obstacles**.
- **Jeu d'acteur selon le contexte** : chaque action reçoit une émotion
  (joie, peur, colère, tristesse, surprise, calme, fatigue…), une intensité
  et une intention (fuir, approcher, chercher, attendre, parler à…). Des
  règles écrites par nous les traduisent en paramètres : posture (dos, tête),
  vitesse et amplitude des pas, regard, respiration, tremblement, pauses,
  gestes pendant une réplique. Le caractère de la fiche personnage module le
  tout (un personnage nerveux exagère la peur, un calme l'atténue).

**À l'écran.**
- Téléphone : choix de l'action ; tracé du chemin au doigt sur le décor ;
  vitesse ; cible du regard ; lecture en boucle.
- Ordinateur : en plus, frise des actions par personnage (enchaîner
  marcher → s'arrêter → regarder), affichage des appuis au sol.

**Entrées.** Graine (petites variations naturelles) ; réglages (action,
vitesse, chemin, cible, émotion, intensité, intention) ; `character`,
`environment` ; fiche personnage de `story-context` (caractère).

**Sorties.** `animation` : pistes par os et événements (pied posé, pied
levé, saut, atterrissage), utilisés par le son.

**Tests automatiques.**
- Sur 100 créatures aléatoires, les pieds posés ne glissent pas au-delà
  d'un seuil fixé et aucune articulation ne dépasse ses limites.
- Même scène, mêmes positions à chaque image.
- Pas de pied sous le sol au-delà d'une tolérance.
- Le chemin est suivi à une tolérance près et aucun obstacle n'est
  traversé.
- Émotions mesurables : à action égale, « peur » donne une tête plus basse
  et des pas plus rapides que « calme » ; « tristesse » une vitesse plus
  faible ; l'intensité 0 redonne exactement l'animation neutre.

**Limites.**
- Pas de physique complète (pas de chute réaliste, pas de collision entre
  personnages).
- Pas de manipulation précise d'objets.

---

### 5.8 Scénario, contexte et mise en scène [écriture : bloc 1 ; mise en scène : bloc 8]

Indispensable : l'utilisateur **écrit son scénario** et **le contexte** qui
donne vie aux animations ; Clap transforme ce texte en plans animés, sans IA.

#### 5.8.1 Écrire le scénario et le contexte

**Rôle.**
- **Scénario** découpé en séquences, scènes et lignes, dans un format
  texte simple et lisible, inspiré des scénarios de cinéma :
  - en-tête de scène : lieu et moment, par exemple `EXT. FORÊT — SOIR` ;
  - ligne d'action : « Le renard bleu s'approche du lac, inquiet. » ;
  - réplique : nom du personnage, puis le texte, avec une indication entre
    parenthèses, par exemple `(en colère)` ;
  - transition : `FONDU AU NOIR`, `COUPE FRANCHE`.
- **Contexte**, en fiches :
  - **Univers** : époque, ambiance générale, règles du monde, palette de
    couleurs, style musical ;
  - **Personnages** : nom, apparence (lien vers un personnage de la
    bibliothèque ou un génome), caractère (calme, nerveux, joyeux,
    timide…), objectifs, relations avec les autres, façon de bouger (lourd,
    léger, rapide), voix (cri dérivé du génome ou voix enregistrée) ;
  - **Lieux** : lien vers un décor, heure, météo, ambiance sonore.
- **Émotions et intentions** par scène, par ligne et par réplique : elles
  guident l'animation (§ 5.7), la caméra (cadrage plus serré quand
  l'émotion monte), la lumière et la musique (§ 5.9).
- **Répliques** : affichées en sous-titres ; dites par le babil de la
  créature (§ 5.9) ou par la voix de l'utilisateur, enregistrée réplique par
  réplique.
- Import et export du scénario en **texte brut** (`.txt`), et au format
  ouvert **Fountain** (format texte libre pour les scénarios ; parseur écrit
  par nous).

**À l'écran.**
- Téléphone : onglets **Scénario**, **Personnages**, **Lieux**, **Univers** ;
  éditeur de texte plein écran avec une barre d'insertion (Scène, Action,
  Réplique, Émotion, Transition) au-dessus du clavier ; les noms de
  personnages et de lieux se complètent automatiquement à partir des
  fiches ; plan du scénario (liste des scènes) qu'on ouvre d'un geste.
- Ordinateur : éditeur au centre, plan du scénario à gauche (réordonner les
  scènes par glisser-déposer), fiche du personnage ou du lieu sous le
  curseur à droite ; raccourcis clavier (Tab pour passer d'action à
  réplique, comme dans les logiciels de scénario).
- Partout : sauvegarde automatique, annuler / rétablir, compteur de durée
  estimée par scène, bouton **« Mettre en scène »** sur une scène ou sur
  tout le scénario.

**Entrées.** Texte saisi ou importé ; fiches de contexte ; bibliothèque du
projet (personnages, décors).

**Sorties.** `screenplay` et `story-context`.

**Tests automatiques.**
- Aller-retour : texte → structure → texte redonne exactement le texte
  d'origine (espaces et retours compris), sur 30 scénarios d'exemple.
- Import / export Fountain : un scénario exporté puis réimporté est
  identique.
- Un personnage cité sans fiche est signalé (avec proposition de créer la
  fiche) ; une fiche jamais utilisée est signalée.
- Les indications d'émotion reconnues sont bien rattachées à leur ligne ;
  une indication inconnue est conservée et signalée, sans erreur.
- Un scénario de 200 scènes s'ouvre et se modifie sans ralentir la saisie
  (aucune tâche de plus de 50 ms pendant la frappe).
- Sauvegarde automatique : fermer et rouvrir l'application redonne le texte
  exact, curseur compris.
- e2e : écrire une scène complète au doigt sur 390 px avec la barre
  d'insertion.

**Limites.**
- Aucune aide à l'écriture par IA : Clap aide à structurer, pas à écrire.
- Le texte est libre ; seule la partie reconnue (§ 5.8.2) devient
  automatiquement de l'animation ; le reste est conservé comme notes.

#### 5.8.2 Mise en scène sans IA

**Rôle.** Chaque scène du scénario, avec son contexte, devient décor,
personnages, actions, émotions, lumière et caméra, grâce à un
**dictionnaire et des règles écrits par nous**. Une phrase isolée fonctionne
aussi, par exemple « un renard bleu traverse une forêt sous la pluie, la
caméra le suit ». Plans successifs avec durée et transitions ; **huit scènes
modèles**.

Ce que le contexte apporte :
- l'en-tête de scène choisit le décor, l'heure et la météo du lieu ;
- la fiche personnage choisit le corps, le caractère et la façon de bouger ;
- les indications d'émotion et les verbes de la ligne d'action choisissent
  l'action, l'émotion, l'intensité et l'intention ;
- les relations entre personnages orientent les regards et les distances
  (un ami s'approche, un rival garde ses distances) ;
- l'ambiance de l'univers règle la lumière, les couleurs et la musique ;
- la longueur des répliques fixe leur durée à l'écran.

**À l'écran.**
- Téléphone : depuis une scène, « Mettre en scène » ; ce qui a été compris
  s'affiche en cartes (Décor, Personnages, Actions et émotions, Lumière,
  Caméra, Répliques) ; les mots ignorés sont signalés ; toucher une carte
  pour la corriger à la main ; aperçu animé.
- Ordinateur : en plus, liste des plans avec durée et transition,
  vocabulaire reconnu consultable, comparaison texte ↔ plans côte à côte.

**Entrées.** Graine (choix entre variantes quand le texte laisse une
liberté) ; `screenplay` (ou une phrase seule) ; `story-context` ; durée
visée ; bibliothèque du projet (personnages, décors).

**Sorties.** `scene-script` : plans, et pour chacun décor, distribution,
actions minutées avec émotion et intention, répliques minutées, lumière,
caméra, indications sonores, transition ; plus le rapport d'analyse
(compris, ignorés, ambiguïtés).

**Tests automatiques.**
- 50 phrases d'exemple et 10 scènes complètes avec contexte donnent le
  script attendu.
- Le contexte compte : la même ligne « Il s'approche. » donne une
  approche lente et tête basse pour un personnage timide et peureux, rapide
  et droite pour un personnage confiant.
- Un mot inconnu est signalé sans rien casser ; un texte quelconque ne fait
  jamais planter l'analyse (10 000 textes générés).
- Même texte + même contexte + même graine → même script.
- Les huit scènes modèles se chargent et se rendent.

**Limites.**
- Vocabulaire fermé : seuls les mots et tournures prévus sont compris
  (environ 500 mots et 40 émotions ou intentions au départ).
- Français seulement.
- Pas d'interprétation fine du sous-entendu ou de l'ironie.

---

### 5.9 Son procédural [bloc 9]

**Rôle.** Sons synthétisés avec **Web Audio** :
- ambiances (vent, pluie, rivière, feu) ;
- pas selon le sol ;
- **cris de créatures dérivés de leur génome** ;
- musique générative par style et tempo ;
- **enregistrement de la voix de l'utilisateur** (micro, après accord du
  navigateur), réplique par réplique depuis le scénario, **transformée dans
  la voix du personnage** (§ 5.9.1), réglage des volumes, **sous-titres** tirés des répliques du scénario (modifiables à la
  main) ;
- babil des créatures sur les répliques : rythme et hauteur suivent
  l'émotion indiquée ;
- musique qui suit l'émotion des scènes (tension, calme, joie).

Le son est calculé **hors temps réel** (`OfflineAudioContext`), puis joint à
l'export.

**À l'écran.**
- Téléphone : couches sonores du plan (ambiance, bruitages, cris, musique,
  voix) avec volume et sourdine ; style et tempo de la musique ; bouton
  enregistrer ; écouter.
- Ordinateur : en plus, forme d'onde, réglages détaillés des sons.

**Entrées.** Graine ; réglages (style, tempo, volumes) ; `scene-script`,
`animation` (événements de pas), `environment` (sol, météo), `genome`
(cris) ; enregistrements de l'utilisateur.

**Sorties.** `audio`.

**Tests automatiques.**
- Même graine, mêmes échantillons sur le même appareil.
- Aucune saturation (crête sous 0 dBFS après mixage), pas de `NaN`.
- Son et image alignés à une image près sur un clip d'essai.
- Chaque événement « pied posé » produit un pas au bon instant.
- Deux génomes différents donnent des cris différents.

**Limites.**
- `OfflineAudioContext` n'existe pas dans les Workers : le rendu sonore est
  lancé depuis la page (le calcul lui-même se fait hors du fil de
  l'interface, par le moteur audio du navigateur).
- Pas de voix de synthèse du système (elle peut passer par un serveur :
  exclue).
- Sons stylisés pour les créatures et la musique.

#### 5.9.1 Atelier des voix

**Rôle.** À partir d'un **échantillon de voix** de l'utilisateur, Clap
décline un **large panel de voix et d'intonations** : masculine, féminine,
enfant, adolescent, personne âgée, géant, petite créature, voix rauque,
voix soufflée, voix de robot, etc. Tout est calculé par notre code
(traitement du signal classique, **sans IA**), dans un Worker.

Méthode (algorithmes publiés, réécrits par nous) :
1. **Analyse** de l'échantillon : hauteur de la voix image par image
   (méthode YIN), enveloppe du timbre (prédiction linéaire, LPC), énergie,
   parties voisées et non voisées.
2. **Transformation** avec des réglages indépendants :
   - **hauteur** (de −12 à +12 demi-tons) ;
   - **formants**, c'est-à-dire la taille apparente de la gorge (de −30 % à
     +30 %) : c'est ce qui fait sonner une voix masculine, féminine ou
     d'enfant, bien plus que la hauteur seule ;
   - **souffle**, **raucité** (voix éraillée), **tremblement** (vibrato,
     voix âgée), **nasalité**, **débit** (sans changer la hauteur) ;
   - **intonation** : courbe de hauteur redessinée (montée de question,
     chute d'affirmation, exclamation, chuchotement, voix monotone, voix
     chantante) et ampleur des variations.
3. **Resynthèse** par recouvrement de périodes (méthode PSOLA) et filtrage
   de l'enveloppe.

**Profils de voix** : un profil = un jeu de réglages, attaché à une fiche
personnage (§ 5.8.1). Une vingtaine de profils fournis (Homme grave,
Homme, Femme, Femme aiguë, Enfant, Personne âgée, Géant, Lutin, Robot,
Monstre…), modifiables et enregistrables.

**Intonations selon le scénario** : l'émotion de la réplique (colère, peur,
joie, tristesse, surprise, chuchoté…) règle automatiquement l'intonation,
l'énergie et le débit, en plus du profil du personnage.

**À l'écran.**
- Téléphone : bouton « Enregistrer un échantillon » (lire une phrase
  proposée, 10 à 20 s) ; grille de profils à toucher pour écouter la même
  phrase dans chaque voix ; curseurs principaux (Grave ↔ Aigu, Masculin ↔
  Féminin, Jeune ↔ Âgé, Calme ↔ Expressif) ; attribuer la voix à un
  personnage.
- Ordinateur : en plus, tous les réglages fins, la courbe d'intonation
  dessinable à la souris sur la forme d'onde, la comparaison avant / après.

**Entrées.** Enregistrements de l'utilisateur (échantillon et répliques) ;
profil de voix ; émotion de la réplique (`scene-script`).

**Sorties.** `audio` de chaque réplique, prêt pour le mixage.

**Tests automatiques** (sur des voix de test **calculées par nos tests**,
jamais des enregistrements tiers) :
- Hauteur : après un décalage de +n demi-tons, la hauteur mesurée vaut la
  cible à ± 2 %.
- Formants : après un décalage de +x %, les pics de l'enveloppe mesurée
  bougent de x % ± 3 %, la hauteur restant inchangée.
- Débit : la durée change comme demandé, la hauteur ne change pas.
- Intonation : une réplique « question » finit plus haut qu'elle ne
  commence ; « affirmation » finit plus bas.
- Les profils sont distincts : chaque paire de profils diffère d'au moins
  un seuil fixé (hauteur et formants).
- Réglages neutres : la sortie est quasi identique à l'entrée (écart
  sous un seuil fixé).
- Même échantillon + même profil → mêmes échantillons sur le même appareil ;
  aucune saturation, aucun `NaN`.
- Performance : transformer 10 s de voix prend moins de 2 s sur
  ordinateur, moins de 6 s sur téléphone.

**Limites.**
- Chaque réplique doit être **dite** par l'utilisateur (ou une autre
  personne de son choix) : Clap transforme une voix enregistrée, il ne
  fabrique pas de parole à partir du texte. Pour les répliques non
  enregistrées : babil dans la voix du personnage, construit à partir de
  syllabes découpées dans l'échantillon, plus sous-titres ❓ (voir Q9).
- Les écarts extrêmes (homme très grave → petite fille) sonnent
  « traités » : sans IA, la transformation reste audible au-delà d'environ
  ± 7 demi-tons et ± 20 % de formants.
- Aucune copie de la voix d'une personne réelle à partir d'enregistrements
  qui ne sont pas à l'utilisateur.

---

### 5.10 Montage et mappage [bloc 10]

#### Montage

**Rôle.** Timeline : couper, réordonner, superposer, **titres (polices
libres de droits incluses : OFL, Apache-2.0, MIT…)**, fondus, correction des
couleurs. Import des vidéos, photos et
sons de l'utilisateur.

**À l'écran.**
- Téléphone : timeline qu'on fait défiler au doigt ; poignées pour couper ;
  barre d'actions (couper, dupliquer, supprimer, fondu, titre, couleurs) ;
  pincer pour zoomer dans le temps.
- Ordinateur : plusieurs pistes vidéo et audio, glisser-déposer, aimant sur
  les coupes, raccourcis clavier.

**Entrées.** Plans rendus, `audio`, fichiers importés, réglages des plans et
effets.

**Sorties.** `timeline`, consommée par l'export (§ 5.4).

#### Mappage

**Rôle.** Trois usages :
1. **Poser une texture sur un objet 3D** (texture du bloc 2 ou image
   importée).
2. **Incruster une scène dans quatre coins** choisis sur une vidéo ou une
   photo de l'utilisateur, avec **points clés** si la surface bouge.
3. **Mode projection plein écran** pour un mur, avec les quatre coins
   réglables.

**À l'écran.**
- Téléphone : toucher et faire glisser les quatre coins ; points clés sur
  la frise ; prévisualisation.
- Ordinateur : la même chose à la souris ; sortie plein écran sur un second
  écran (vidéoprojecteur).

**Entrées.** Réglages (coins, points clés), ressources `texture`,
`timeline`, fichiers importés.

**Sorties.** `mapping` ; sortie plein écran ; plans incrustés utilisés par
le montage.

**Tests automatiques (montage et mappage).**
- Un montage de trois plans a la durée attendue ; annuler / rétablir
  redonne l'état exact.
- Les quatre coins tombent au pixel voulu sur une image de test.
- Le projet rouvert est identique.
- Import d'une courte vidéo **produite par nos tests** (jamais un fichier
  tiers) : relue à la bonne durée.

**Limites.**
- Formats importables limités à ceux que le navigateur sait décoder.
- Points clés des coins posés à la main : pas de suivi automatique du
  mouvement.
- Un seul projecteur, sans mélange de bords.

---

### 5.11 Mise en service [bloc 11]

**Rôle.**
- Comparer les hébergeurs gratuits de pages statiques d'après leur
  documentation officielle, en proposer un, et **demander l'accord avant de
  publier**.
- Installation sur téléphone et ordinateur ; mise à jour **proposée,
  jamais imposée**.
- Sauvegarde de tous les projets en un fichier.
- Guide d'utilisation en français simple.
- Contrôle final : licences, aucune requête extérieure, accessibilité,
  mémoire sur téléphone.

**Tests.** Installer, passer en mode avion, créer et exporter une vidéo
complète ; restaurer une sauvegarde sur un second appareil.

**Limites.** L'hébergeur sert seulement les fichiers de l'application au
moment de l'installation ou d'une mise à jour ; l'application ne lui envoie
rien.

---

## 6. Budgets de performance (qualité moyenne)

| Mesure | Téléphone | Ordinateur |
|---|---|---|
| Aperçu, 1 décor + 3 personnages animés | ≥ 30 images/s | ≥ 60 images/s |
| Calcul d'un personnage | ≤ 2 s | ≤ 0,5 s |
| Texture 1024 px | mesurée | ≤ 3 s |
| Export 720p de 10 s | sans plantage | sans plantage |
| Fil de l'interface | aucune tâche > 50 ms | aucune tâche > 50 ms |

Seuils à tenir avant de passer au bloc suivant : l'application marche en
mode avion ; 30 images/s sur votre téléphone en qualité moyenne ; export
720p de 10 s sans plantage.

---

## 7. Ordre des blocs

| Bloc | Contenu | Section |
|---|---|---|
| 0 | Socle autonome | § 5.0 |
| 1 | Noyau reproductible et projets ; **écriture du scénario et du contexte** | § 5.1, § 5.8.1 |
| 2 | Textures | § 5.2 |
| 3 | Environnements (3c : rendu naturel ; 3d : photo finale ; 3e : médias CC0 importés) | § 5.3, § 5.3b, § 5.3c |
| 4 | Caméra et export (première vidéo) | § 5.4 |
| 5 | Génome et maillage des personnages | § 5.5 |
| 6 | Évolution | § 5.6 |
| 7 | Animation | § 5.7 |
| 8 | Mise en scène sans IA, à partir du scénario et du contexte | § 5.8.2 |
| 9 | Son procédural et atelier des voix | § 5.9, § 5.9.1 |
| 10 | Montage et mappage | § 5.10 |
| 11 | Mise en service | § 5.11 |

Vérification à la fin de chaque bloc : voir CLAUDE.md, section
« Vérification ».

---

## 8. Points incertains et questions

### Réponses reçues (2026-12-12)

| Question | Réponse | Conséquence |
|---|---|---|
| Navigateurs | Chrome sur le téléphone ; Microsoft Edge et Google Chrome sur ordinateur | Chromium est la référence (§ 2.1) ; WebGPU et WebCodecs y sont disponibles, les replis restent. |
| Durée des films | Temps de production correct, d'après le temps moyen constaté | Pas de durée maximale ; estimation fondée sur la moyenne mesurée sur l'appareil (§ 5.4). |
| Polices | Tout ce qui est libre de droits | Polices sous OFL, Apache-2.0, MIT… acceptées. |
| Licences | Libres de droits | 0BSD (variante BSD sans aucune condition) ajoutée à la liste. |
| Agent reviewer | Créé au bloc 0 | `.claude/agents/reviewer.md`. |
| Téléphone | Android (référence) et iPhone | Les deux sont visés (§ 2.1) ; l'iPhone passe par WebKit, avec replis. |
| Résolution | 720p par défaut sur téléphone, 1080p sur ordinateur, 4K si possible | Retenu (§ 5.4). |
| GitHub | Compte gratuit en cours de création | Dépôt public pour GitHub Pages. |
| Écriture du scénario | « Le choix le plus judicieux » | Dès le bloc 1 : écrire tôt, animer au bloc 8. |
| Onglets | « Le plus fonctionnel et le plus facile » | L'onglet « Scène » devient « Scénario » (écriture, fiches, mise en scène) ; 5 onglets. |
| Voix | Décliner un échantillon en un large panel de voix (masculine, féminine…) et d'intonations | Atelier des voix (§ 5.9.1), sans IA. |

### Questions encore ouvertes

**Q9. Répliques non enregistrées** : faut-il aussi un **lecteur de texte**
(le texte d'une réplique devient de la parole sans enregistrement) ? Sans
IA, c'est possible seulement avec une synthèse « à formants » écrite par
nous : compréhensible, mais au son nettement robotique, et c'est un gros
travail (un bloc entier). Sinon : babil dans la voix du personnage +
sous-titres, comme prévu au § 5.9.1.

### Incertitudes techniques (à vérifier pendant les blocs)

- **WebGPU dans les tests** : seul le repli WebGL 2 sera testé
  automatiquement.
- **iPhone** : l'environnement de test n'a que Chromium ; le comportement
  sur iPhone (WebKit) est vérifié à la main, avec une liste fournie à chaque
  bloc. Les replis sont testés en simulant l'absence des fonctions.
- **Matériaux Three.js** : il faudra sans doute écrire les matériaux avec le
  langage de nœuds de Three.js (TSL) pour qu'ils marchent avec WebGPU et
  WebGL 2 ; à confirmer dans la documentation officielle.
- **Son du MP4** : AAC est le plus sûr pour la lecture, mais l'encodeur AAC
  n'existe pas partout ; Opus dans MP4 n'est pas lu par tous les lecteurs.
  À vérifier au bloc 4 sur votre téléphone.
- **Stockage sur iPhone** : données effacées après plusieurs semaines sans
  utilisation si le stockage persistant n'est pas accordé.
- **Mémoire sur téléphone** : rendu + encodage + décor lourd ; mesuré au
  bloc 4.
- **Réaction-diffusion et érosion** : coûteuses ; nombre d'itérations à
  plafonner selon la qualité.

---

## 9. Hors périmètre

- Compte utilisateur, synchronisation, partage en ligne, collaboration.
- Toute fonction qui nécessite un serveur à l'exécution.
- Modèles d'IA, reconnaissance vocale, synthèse vocale du système.
- Médias tiers (banques d'images, de sons, de modèles).
- Vidéo photoréaliste.
