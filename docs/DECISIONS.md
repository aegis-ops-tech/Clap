# Décisions

Chaque choix important, avec sa raison. Le plus récent en haut.

## 2026-12-12 — Réponses de l'utilisateur

| Sujet | Choix | Raison |
|---|---|---|
| Navigateurs | Chrome (téléphone), Edge et Chrome (ordinateur) : Chromium est la référence | Réponse de l'utilisateur. Les tests e2e tournent déjà sur Chromium. |
| 0BSD | Ajoutée aux licences autorisées | L'utilisateur accepte toute licence libre de droits ; 0BSD est une variante BSD sans aucune condition. |
| Polices | Toute police libre de droits (OFL, Apache-2.0, MIT…) | Réponse de l'utilisateur ; CLAUDE.md mis à jour. |
| iPhone | Visé en plus d'Android, via WebKit, avec détection et replis | Réponse de l'utilisateur. Sur iPhone, Chrome utilise WebKit : certaines fonctions (encodeurs, WebGPU) peuvent manquer. |
| Résolution | 720p (téléphone), 1080p (ordinateur), 4K si l'encodeur l'accepte | Accepté par l'utilisateur. |
| Scénario et contexte | Nouveau module obligatoire (SPEC § 5.8.1) : écriture du scénario (format texte inspiré des scénarios de cinéma, compatible Fountain) et fiches Univers / Personnages / Lieux ; émotions et intentions transmises à l'animation, à la caméra, à la lumière et au son | Demande de l'utilisateur : « de quoi écrire un scénario et du contexte pour donner vie aux animations ». |
| Écriture au bloc 1 | L'éditeur de scénario et les fiches arrivent avec le noyau et les projets (bloc 1) | Choix laissé à Claude : c'est du texte et du stockage local ; l'utilisateur peut écrire pendant que le reste se construit. |
| Onglet « Scénario » | Remplace « Scène » : écriture, fiches et mise en scène au même endroit | Choix laissé à Claude : 5 onglets restent lisibles sur 390 px. |
| Voix | Transformation de voix par traitement du signal classique (YIN, LPC, PSOLA réécrits par nous) dans un Worker ; profils par personnage ; intonation pilotée par l'émotion | Demande de l'utilisateur ; aucune IA ni service extérieur possible. Limite : pas de parole fabriquée à partir du texte (question Q9). |
| Hébergement | GitHub Pages, publié par GitHub Actions seulement si `pnpm check` et `pnpm e2e` passent | Accord de l'utilisateur (compte gratuit, dépôt public). L'hébergeur sert les fichiers à l'installation et aux mises à jour ; l'application ne lui envoie rien. Les actions GitHub ne tournent qu'à la construction, jamais dans l'application. |
| Durée des films | Pas de maximum ; temps d'export estimé d'après la moyenne constatée sur l'appareil | Réponse de l'utilisateur (SPEC § 5.4). |

## 2026-12-12 — Bloc 0

| Sujet | Choix | Raison |
|---|---|---|
| Linter | **Oxlint** (MIT) au lieu d'ESLint | ESLint 10 dépend de `minimatch` sous licence BlueOak-1.0.0, et `eslint-plugin-react-hooks` tire `caniuse-lite` (CC-BY-4.0). Ces deux licences sont hors de la liste de CLAUDE.md. Oxlint a toutes les règles utiles (hooks React, TypeScript, `no-restricted-properties`) et toutes ses dépendances sont MIT. Résultat : **aucune exception de licence**. |
| TypeScript | 6.0, pas 7.0 | `typescript-eslint` n'est plus utilisé, mais l'écosystème (Vite, Vitest) est testé sur 6.x ; on passera à 7 quand le besoin viendra. |
| Playwright | 1.63.0 fixé | C'est la version du Chromium installé dans l'environnement de travail. |
| PWA | Manifeste et service worker **écrits par nous** (pas de plugin) | Moins de dépendances, contrôle total, rien de caché. |
| Icônes | Calculées pixel par pixel au moment de la construction (`build/icon.ts`) et encodées par notre encodeur PNG (`build/png.ts`) | Aucun média dans le dépôt. |
| Base des adresses | Relative (`./`) | L'application fonctionne depuis n'importe quel dossier d'un hébergeur statique (par exemple GitHub Pages). |
| Mise à jour | Le service worker n'appelle jamais `skipWaiting()` seul ; un bandeau propose « Mettre à jour ». Quand l'utilisateur accepte, **tous** les onglets ouverts se rechargent | « Mise à jour proposée, jamais imposée » (SPEC § 5.11). Le rechargement de tous les onglets évite qu'un onglet garde l'ancien code alors que l'ancien cache est effacé (trouvé par /code-review). |
| Cache hors ligne | Tous les fichiers construits sont mis en cache à l'installation ; lecture cache d'abord, avec `ignoreVary` | Les scripts chargés avec `crossorigin` portent un en-tête `Origin` ; sans `ignoreVary`, le cache ne les retrouvait pas hors ligne (bug trouvé par le test e2e). |
| CSP | Balise `<meta>` ajoutée seulement à la construction ; tout vient de `'self'` (plus `data:` et `blob:` pour les images, médias et workers) | Le serveur de développement a besoin de scripts en ligne et d'un websocket. Les tests e2e tournent sur la version construite. |
| Garde-fou e2e | Chaque test échoue si : requête vers une autre origine, violation de CSP, erreur dans la console, exception | Deux filets : la CSP bloque dans le navigateur, l'interception Playwright attrape ce qui passerait sans CSP. Des tests prouvent que chacun réagit. |
| Licences (collecte) | Une ligne par (paquet, version, licence) ; les paquets propres à un système (`os`/`cpu` dans leur package.json, ex. `fsevents`) sont contrôlés mais pas listés dans LICENSES.md | Une version sous une autre licence ne peut plus échapper au contrôle ; `pnpm check` donne le même résultat sur Linux, Mac et Windows (trouvé par le reviewer et /code-review). |
| Licences | Liste stricte : MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0 ; OFL-1.1 pour les paquets de polices seulement. Exceptions dans `docs/license-exceptions.json` (vide), avec nom, version, licence et date d'accord | Règle de CLAUDE.md. 0BSD ajouté ensuite (voir plus haut). |
| Médias | `pnpm media` refuse tout fichier image, son, vidéo, 3D ou police dans le dépôt, sauf liste blanche `docs/media-allowlist.json` (vide) | Règle de CLAUDE.md. |
| Hook Stop | `.claude/hooks/stop-check.sh` lance `pnpm check` à la fin de chaque tour de Claude Code et le bloque si ça échoue | Prompt du bloc 0. Protection contre la boucle infinie via `stop_hook_active`. |
| Polices de l'interface | Polices du système pour le bloc 0 | Rien à télécharger. Les polices OFL des titres arrivent au bloc 10. |

## 2026-12-12 — Bloc 1a (noyau, workers, stockage, projets)

| Sujet | Choix | Raison |
|---|---|---|
| Découpage du bloc 1 | **1a** : noyau, workers, stockage, projets, écran Appareil. **1b** : éditeur de scénario et fiches | Demande de l'utilisateur : intégrer et tester bloc par bloc. |
| PCG32 | Écrit à partir de la publication d'origine, état 64 bits en deux moitiés de 32 bits (pas de BigInt) | Rapide ; vérifié contre la sortie publiée `srandom(42, 54)` et contre une version BigInt sur 4 000 tirages. |
| Sous-graines | `derive(graine, étiquette)` = `fmix32` de la graine et du hachage FNV-1a de l'étiquette | Ajouter un tirage ne décale pas les autres ; aucune collision entre deux étiquettes sur 100 000 graines (testé). |
| Bruits | Coins de grille tirés par hachage d'entiers (pas de table de permutation) | Toute période de répétition est possible ; mêmes valeurs dans un worker et sur la page. |
| Clé et empreinte | SHA-256 (Web Crypto) ; clé = `clap.resource-key.v1` + module, version, graine, réglages normalisés en JSON trié, clés des entrées | SPEC § 3.5. Le préfixe permet de changer de format plus tard sans confusion. |
| Dossier du noyau | `src/core/engine` (contrat, exécution) au lieu de `src/core/modules` | La règle de lint « un module n'importe pas un autre module » ne doit pas frapper le noyau. Un module garde au plus un niveau de sous-dossier. |
| Type `noise-field` | Nouveau type de ressource (grille de valeurs Float32) | Sortie du module d'essai `test.noise` ; resservira aux textures. |
| Workers | Pool de (cœurs − 1) workers, entre 1 et 4 ; un calcul annulé s'arrête tout de suite ; un worker qui ne répond pas en 500 ms est remplacé ; l'empreinte est calculée dans le worker | CLAUDE.md « Performance ». Les entrées sont copiées vers le worker (le cache doit les garder), les sorties transférées sans copie. |
| Vérification des entrées | Faite dans `runModule` (donc aussi dans le worker), message en français | SPEC § 3.3 règle 4 (trouvé par le reviewer). |
| Stockage des fichiers | OPFS si l'écriture fonctionne vraiment, sinon IndexedDB ; l'autre stockage reste lu | Sur iPhone, `createWritable` peut manquer puis apparaître avec une mise à jour : aucun fichier ne doit se perdre (trouvé par le reviewer). |
| Cache des calculs | Résultats rangés sous `cache/<clé>` ; « Recalculer » ignore le cache ; bouton « Vider le cache des calculs » | SPEC § 3.5. |
| Sauvegarde | Automatique 500 ms après la dernière modification, et tout de suite quand la page est cachée ; un échec de sauvegarde bloque le changement de projet au lieu de perdre les modifications | /code-review. |
| Fichier `.clap` | ZIP sans compression écrit par nous (noms UTF-8, date fixée au 01/01/1980) : `clap.json`, `project.json`, `files/<sha256>` ; pas de ZIP64, donc 4 Go au plus | Même projet, mêmes octets (testé). Les médias sont déjà compressés. Les fichiers sont vérifiés par leur empreinte à l'import ; un projet mal formé est refusé en français. |
| Import | L'identifiant d'origine est gardé s'il est libre, sinon un nouveau est donné | Exporter, effacer, réimporter redonne exactement le même projet. |
| Premier lancement | Un projet « Mon premier projet » est créé une seule fois, même avec deux onglets (verrou Web Locks) | /code-review. |
| Écran « Stockage » | Réuni avec « Capacités » dans un seul écran « Cet appareil » | Moins d'écrans ; tout ce qui concerne l'appareil au même endroit. |
| Tiroir de réglages | Se fait glisser au doigt ; un appui l'ouvre ou le ferme aussi (accessibilité) | SPEC § 2.2. |
| Essai du moteur | Dans l'onglet Créer, en attendant les textures (bloc 2) | Vérifie sur l'appareil : worker, progression, annulation, empreinte, cache. |
| Annuler / rétablir | Reporté au bloc 1b, avec l'éditeur de scénario | Rien à annuler pour l'instant, à part les réglages de l'essai. |
| Verrou de graine | Non enregistré dans le projet pour l'instant | Il prendra son sens avec les variations (blocs 2 et 6). |

## 2026-12-12 — Bloc 1b (écriture du scénario et du contexte)

| Sujet | Choix | Raison |
|---|---|---|
| Format du texte | Fountain (format ouvert) avec des ajouts français : en-têtes `INTÉRIEUR`/`EXTÉRIEUR`, transitions `COUPE FRANCHE`, `FONDU AU NOIR`… ; émotions en notes `[[émotion : inquiet]]` ou entre parenthèses dans une réplique | Texte lisible par tous, sans format maison. L'analyseur est écrit par nous ; le texte d'origine est gardé à l'octet près (testé sur 30 scénarios et 500 textes au hasard). |
| Émotions | Dictionnaire français écrit pour Clap : 26 émotions, 14 intentions, mots d'intensité (« très », « un peu »…) ; une indication inconnue est gardée et signalée | SPEC § 5.8.1, sans IA. |
| Export Fountain | Ajoute les marqueurs Fountain (`.` en-tête, `>` transition, `@` nom, `!` action) aux seules lignes qu'un autre logiciel lirait autrement | Échange avec les logiciels de scénario (trouvé par le reviewer) ; réimporté, le scénario est identique. |
| Éditeur | CodeMirror 6 (MIT) ; chargé seulement à l'ouverture de l'onglet Scénario | Éditeur mûr, accessible, qui marche au doigt sur Android et iPhone ; l'application de départ reste légère (280 Ko au lieu de 630). |
| Analyse pendant la frappe | Dans un Web Worker (types de ligne pour les couleurs, plan, liste « À vérifier ») ; une seule demande à la fois, seul le dernier texte est envoyé ensuite ; en attendant la réponse, les lignes gardent ou devinent leur type | CLAUDE.md « Performance » (trouvé par /code-review) ; testé : aucune tâche de plus de 50 ms en tapant dans 200 scènes. |
| Barre d'insertion | Scène, Action, Réplique, Émotion, Transition, ↶ ↷ ; collée au-dessus du clavier grâce à `visualViewport` (Chrome Android et Safari iPhone) | SPEC § 5.8.1. Les boutons ne prennent pas le focus : le clavier reste ouvert. |
| Nom de personnage | Écrit en capitales quand on quitte la ligne, pas pendant la frappe | Les claviers de téléphone composent les mots : réécrire pendant la frappe les casserait. |
| Tab | Ligne d'action → nom du personnage, puis réplique ; ligne vide → nom à écrire | Comme les logiciels de scénario (SPEC § 5.8.1). |
| Fins de ligne | Celles du texte sont gardées (`\r\n` des fichiers Windows compris) ; ce qu'on colle ou insère les prend ; un fichier aux fins mélangées est uniformisé à l'import (message affiché) | Texte exact, et lignes de l'éditeur toujours égales à celles de l'analyse (trouvé par /code-review). |
| Sauvegarde du texte | Le texte et le curseur vont dans le projet 250 ms après la dernière frappe, puis la sauvegarde automatique (500 ms) ; tout part tout de suite si la page se cache ou si on change de projet (`registerFlush`) | Rouvrir l'application redonne le texte exact, curseur compris (testé). |
| Où est rangée l'histoire | Champ `story` du projet (texte, curseur, fiches), lu prudemment à l'import ; les ressources `screenplay` et `story-context` sont calculées à la demande | Rien à recalculer avant la mise en scène (bloc 8), qui les branchera dans le graphe. |
| Annuler / rétablir | Texte : historique de CodeMirror (un import se défait aussi) ; fiches : historique séparé, la frappe dans un même champ fait une seule étape, un bouton fait toujours sa propre étape | SPEC § 5.8.1. |
| Déplacer une scène | Le texte entre les scènes (titres de séquence) et les lignes vides de chaque place restent en place | Déplacer puis remettre redonne le texte exact (testé). |
| Identifiants des fiches | `c1`, `c2`… `p1`… (le plus petit libre) | Pas de hasard : mêmes gestes, même projet. |
| Styles de CodeMirror | La CSP accepte les balises `<style>` portant un jeton fixe (`nonce`) ; les scripts restent limités à nos fichiers | CodeMirror crée ses styles à l'exécution. Le jeton ne laisse passer que des balises `<style>` marquées, aucun attribut `style`. |
| Plan sur téléphone | Bouton « Plan » au-dessus de l'éditeur | Le glissement depuis le bord gauche est déjà le geste « retour » d'Android. |

## 2026-12-12 — Bloc 2 (atelier de textures)

| Sujet | Choix | Raison |
|---|---|---|
| Aperçu 3D | Three.js 0.187 (MIT), `WebGPURenderer` qui se replie seul sur WebGL 2 ; vue à plat si la 3D manque ; chargé seulement à l'ouverture de l'atelier | CLAUDE.md (pile, repli). |
| Éclairage | Petit « studio » calculé par notre code (`PMREMGenerator.fromScene`), pas `RoomEnvironment` | Pas d'image d'environnement ; `RoomEnvironment` importe tout l'ancien moteur WebGL. |
| Rendu | Image dessinée seulement quand quelque chose change ; rotation automatique coupée si l'appareil demande moins d'animations ; arrêt hors écran ou onglet caché | Batterie du téléphone, 30 images/s. |
| Cartes | Couleur (sRGB), normales (convention OpenGL), relief (nombres à virgule de 0 à 1), ORM à la façon glTF (R occlusion, G rugosité, B métal) | Formats standard, réutilisables par les blocs 3 à 5 et à l'export. |
| Raccord sans couture | Bruits à périodes entières, Voronoï et simulations sur un tore ; bois décalé d'une demi-planche | SPEC § 5.2 ; testé sur 8 cartes, plusieurs graines et tous les préréglages. |
| Test du raccord | Le saut au bord ne dépasse pas de plus de 5 % le plus grand saut intérieur, ni 3 fois le plus grand saut à 8 colonnes du bord | Sur une texture sans couture, le bord est le plus grand saut une fois sur 256 par hasard ; une vraie couture dépasse de loin (contre-test). |
| Motifs de Turing | Gray-Scott, 2000 pas fixes, gouttes de départ espacées de 20 cellules, grille de 64 à 192 puis agrandie | Paramètres mesurés : taches et rayures nettes en moins d'une seconde. |
| Cache des textures | En mémoire (200 Mo, la plus ancienne sort d'abord), pas dans OPFS | Le calcul est rapide et reproductible ; OPFS n'a pas d'éviction, des centaines de réglages essayés l'auraient rempli. |
| Variantes | 8 essais tirés d'une graine dérivée de la graine et du tour ; la taille ne change jamais ; graine gardée si elle est verrouillée | Même graine, mêmes variantes ; SPEC § 2.3 (verrou). |
| Bibliothèque | Nœuds `tex-N` avec un nom dans le graphe du projet ; suppression refusée si un autre nœud s'en sert | Sauvegardée et exportée avec le projet ; prête pour les décors. |
| Export PNG | Encodeur écrit par nous (`CompressionStream`), relief en gris 16 bits, 4 cartes en `.zip` ; dans un worker, avec repli ; seules les cartes demandées sont envoyées ; abandon après 2 minutes | Aucune dépendance ; mémoire du téléphone en 2048 px. |
| Fluidité de l'interface | Réductions d'image (cartes 2D, aperçu 3D plafonné à 1024 px) faites par bandes de lignes, une bande par tâche ou par image | Aucune tâche de plus de 50 ms, même en 2048 px (testé). |
| Tests e2e | Animations réduites par défaut ; tâches longues mesurées sans 3D (la 3D logicielle du navigateur de test est lente), temps des appels WebGL mesuré à part | Mesure notre code, pas le moteur 3D logiciel. |
| Captures de référence | Comparées avec 1 % de tolérance, sur les vues 2D (pixels exacts) ; les fichiers `e2e/*.spec.ts-snapshots/*.png` sont acceptés par le contrôle des médias | Ce sont des images de notre propre application, pas des médias tiers. |

## 2026-12-13 — Bloc 3 (environnements)

| Sujet | Choix | Raison |
|---|---|---|
| Deux modules | `environment.terrain` (relief, érosion, eau, biomes → `heightfield`) puis `environment.scene` (objets, niveaux de détail, lumière, météo → `environment`), branchés dans le graphe | Changer la densité d'arbres ne recalcule pas l'érosion ; le cache sert le terrain. |
| Relief | Somme fractale propre à chaque modèle (collines, dunes et mesas, crêtes multifractales, île à côte bruitée, ville presque plate, intérieur plat) ; érosion par gouttes (hauteurs ramenées à l'amplitude du relief) puis érosion thermique | Mesuré : vallées sans creux absurdes ; environ 300 ms en 257 × 257. |
| Eau et biomes | Niveau d'eau par quantile des hauteurs ; biome selon altitude, pente et humidité ; plage seulement à moins de 12 m d'une cellule immergée | Évite les « plages » au fond de cuvettes sèches (vu sur les images). |
| Végétation | L-systèmes à règles pondérées, tortue avec tropisme ; 7 espèces ; 3 niveaux de détail (le plus simple : tronc et un volume de feuillage) | SPEC § 5.3. |
| Bâtiments | Grammaire de formes (étages, travées, murs, fenêtres, portes, toits à deux pans, en croupe ou plats) ; un catalogue de 10 à 32 modèles réutilisés par îlot, façade tournée vers la rue | Un modèle par bâtiment donnait 2 millions de sommets ; avec le catalogue, 150 000. |
| Placement | Grille décalée au hasard, densité par biome ; base posée au plus bas du sol sous l'objet ; refusé si la pente enterrerait plus de 30 % de sa hauteur, ou dans l'eau (roseaux seulement en eau de moins de 50 cm) ; plafond de copies tiré uniformément | Règles « ni flottant, ni enterré, ni sous l'eau » testées objet par objet ; le plafond ne vide pas une moitié de la carte. |
| Qualité | Grille 129 / 257 / 513 ; plafond 1500 / 4000 / 10 000 copies ; niveaux de détail à 25-70 / 40-120 / 60-200 m ; résolution d'affichage ×1 / ×1,5 / ×2 ; qualité proposée selon l'appareil | 30 images/s visées sur le téléphone en qualité moyenne. |
| Sol | Quatre couches de textures du bloc 2 (sol, sable, roche, rue ou parquet), mélangées par sommet dans le worker ; l'herbe, la forêt et la neige prennent la couleur du biome avec le grain de la terre ; matériaux écrits en TSL (Three.js) | Une seule passe, 5 lectures de texture par point : tient sur un téléphone. |
| Couches remplaçables | Chaque couche est un nœud de texture choisi selon le modèle, ou pris dans la bibliothèque (ordinateur, « Couches ») ; textures en 256 px | SPEC § 5.3 (« remplaçables », « réglage de chaque couche »). |
| Objets | Une géométrie par modèle et par niveau ; copies dessinées en instances ; choix du niveau et tri hors champ faits par notre code quand la caméra bouge | Peu d'appels de dessin ; 5,8 ms par image mesurés processeur ralenti 4 fois. |
| Heure et météo | Calculées en direct sur l'interface (soleil, lune, étoiles, nuages, brouillard) ; le décor affiché est calculé sans elles | Le curseur d'heure ne relance aucun calcul (testé). |
| Ciel, eau, pluie, neige | Ciel en dégradé avec soleil, lune, étoiles et nuages de bruit ; eau = plan aux vagues de la texture « eau » animées ; pluie et neige en particules déplacées par la carte graphique ; brouillard aminci si la caméra est loin | SPEC § 5.3 (pas de simulation de fluide ni d'accumulation). |
| Caméra | Tourne autour d'un point au sol : un doigt tourne, deux doigts pincent et déplacent, molette, clavier ; ne passe jamais sous le sol ni derrière une colline | Parcours au doigt ; accessible au clavier. |
| Tests de fluidité | Le navigateur de test dessine la 3D sans carte graphique : on mesure notre travail par image (< 33 ms, processeur ÷4) et la construction du décor (< 50 ms) ; le vrai nombre d'images/s est affiché à l'écran | Les tâches longues de ce navigateur viennent du dessin logiciel, pas de notre code. |
| Images de référence | Les six modèles, graine 7, qualité moyenne, comparés avec 1 % de tolérance, à la largeur 1366 | SPEC § 5.3. |
| Une seule graine | La graine affichée règle tout le décor : celle des objets et celle des textures automatiques en découlent | « Même graine, même décor » ; la graine du projet n'intervient plus (défaut vu sur les images de référence). |
| Textures dans la sortie | Les sept couches sont des entrées facultatives de `environment.scene` et la sortie nomme celles reçues (`meta.layers`) ; l'aperçu les applique en direct sans les brancher ; `renderSceneNodes` les branchera pour le rendu final (bloc 4) | Le bloc 4 (caméra, export) saura quelles textures dessiner ; l'aperçu ne recalcule pas les objets quand une texture change. |
| Rendu de l'aperçu | Sur le fil principal (il reçoit les gestes) ; le rendu dans un Worker (OffscreenCanvas) est prévu pour le rendu final du bloc 4 | Le travail par image mesuré (environ 6 ms processeur ÷4) laisse de la marge. |
| Projets du bloc 3b | Un décor créé avant ce changement (version du 13 décembre, quelques heures) peut montrer d'autres objets et textures à la réouverture : sans conversion, car le bloc venait d'être publié | Garder l'ancienne graine aurait conservé le défaut (décor différent d'un projet à l'autre). |
| Décors enregistrés | « Mes décors » : modèle, graine, réglages et textures de la bibliothèque gardés dans le projet ; nom toujours unique ; préréglages du terrain et du décor proposés | SPEC § 2.3. |
| Budget par image en CI | La mesure du travail par image (processeur ralenti 4×) tourne avec `pnpm e2e` sur la machine de développement, pas sur la CI | La CI dessine la 3D en logiciel sur deux cœurs partagés : ralentie 4×, elle n'affiche plus d'image à temps et le test s'arrête au bout du délai, sans rien mesurer. |

## 2026-12-13 — Bloc 3c (rendu naturel)

| Sujet | Choix | Raison |
|---|---|---|
| Médias gratuits (CC0) | Aucun dans le dépôt ; tout reste calculé | Vous m'avez laissé choisir : avec l'éclairage du 3c, le rendu calculé devient naturel, sans peser des dizaines de Mo hors ligne. Vos propres fichiers restent importables. La question revient au bloc 5 pour le maillage humain (MakeHuman, CC0). |
| Répétition des textures | Hex-tiling (Mikkelsen, JCGT 2022), écrit d'après l'article ; sable sans rotation (les rides suivent le vent), pavés sans rotation | Supprime le motif répété sans couture visible ; trois lectures par couche. |
| Falaises | Projection triplanaire pour la couche roche | Pas d'étirement sur les pentes raides. |
| Ombres | Une carte d'ombre qui suit le point regardé ; sa zone s'élargit avec la distance de la caméra (20 m à 150 m en moyenne, 260 m en haute), par paliers de 10 % ; elle se déplace d'un texel entier | Nettes de près, présentes de loin ; pas de scintillement. Une seule carte (pas de cascades) pour tenir 30 images/s sur le téléphone. |
| Lumière du ciel | Le ciel seul est converti en carte d'environnement filtrée (PMREM), refaite au plus toutes les 350 ms quand l'heure ou la météo change ; pas à l'intérieur | Reflets de l'eau et des vitres, lumière douce et colorée ; coût limité pendant le glissement du curseur « Heure ». |
| Herbe | Brins placés par le GPU sur une grille qui suit la vue (16 000 en moyenne, 90 000 en haute), densité calculée avec la scène dans son worker (sol vert, hors eau, roche, sable, pavés, neige, terre sèche) ; masquée de loin | Aucun calcul sur l'interface, même quand la caméra bouge ; même graine, même herbe. |
| Vent | Arbres et plantes plient selon leur hauteur au carré, feuilles qui frémissent ; plus fort sous la pluie, nul à l'intérieur, figé si l'appareil demande moins d'animations | Mouvement naturel, calculé par le GPU. |
| Feuillage | Les volumes de feuilles sont découpés par un bruit (bords et trous) | Silhouettes feuillues sans changer les maillages du bloc 3a. |
| Courbe de tons | Neutral gardée | AgX essayée : couleurs délavées. |
| Ombres du sol | Le relief (dunes, crêtes) ne projette d'ombre qu'en qualité haute ; en moyenne, seuls les objets en projettent | Le sol est un grand maillage à redessiner pour l'ombre : trop coûteux sur le téléphone. |
| Relief fin sans répétition | En haute, les cartes de normales sont lues comme la couleur (hex-tiling, triplanaire) ; en moyenne, une seule lecture | Deux fois plus de lectures de texture : réservé à l'ordinateur. |
| Erreur du GPU avec l'occlusion | Une erreur signalée par WebGPU coupe l'occlusion, le dessin continue sans elle | Les erreurs du GPU arrivent après coup, pas comme exceptions. |
| Curseur du scénario | Quand l'éditeur reçoit le focus sans toucher l'écran (clavier), le curseur gardé est réécrit dans la page | Le navigateur mettait son curseur au début : le texte tapé partait au mauvais endroit (défaut du bloc 1b, cause des échecs intermittents du test e2e). |
| Occlusion ambiante | GTAO de Three.js, qualité haute seulement (ordinateur) | Deux passes : trop coûteux pour le téléphone. |
| Netteté des textures | 256 px (basse), 512 (moyenne), 1024 (haute) | Les couches se répètent tous les 4 m : 512 px donnent un grain net de près. |
| Personnages | SPEC § 5.5 et § 5.7 modifiés : rendu et mouvement naturels | Votre demande du 13 décembre ; réalisation aux blocs 5 et 7. |

## 2026-12-13 — Bloc 3d (rendu final et médias CC0)

| Sujet | Choix | Raison |
|---|---|---|
| Médias CC0 | Autorisés par votre accord écrit du 13 décembre (CLAUDE.md) : importés par vous, ou dans le dépôt s'ils sont listés dans `docs/media-cc0.json` avec source, licence et empreinte | Votre réponse : « rendu final lent » et « médias libres CC0 » ; refus de l'IA d'images locale. |
| Pas de téléchargement depuis Poly Haven par Claude | L'accès réseau de la session à Poly Haven a été refusé : vous téléchargez les fichiers, Clap les importe | Respecte votre refus ; l'import marche aussi hors ligne. |
| Photo finale | `three-gpu-pathtracer` (MIT) en WebGPU, qui lit nos matériaux TSL | Lancer de rayons progressif déjà écrit et maintenu ; écrire le nôtre prendrait des semaines. |
| Débruitage | Pas d'Open Image Denoise | C'est un réseau de neurones : interdit par « aucun modèle d'IA ». On compte sur le nombre de passes. |
| Repli sans WebGPU | Accumulation d'images de l'aperçu décalées d'une fraction de pixel (suite de Halton décalée par la graine) et d'un soleil déplacé sur un petit disque (ombres douces) ; 16 images en brouillon, 64 en finale | Disponible partout ; c'est aussi ce que les tests automatiques vérifient. |
| Qualité de la photo | Toujours celle de la qualité haute (ombres, herbe, relief fin, lumière du ciel), puis retour à celle de l'aperçu | La photo est lente par principe ; sur un appareil sans carte graphique, l'aperçu est en basse. |
| Passes du lancer de rayons | 64 échantillons par point en brouillon, 512 en finale | Sans débruitage, il faut des centaines d'échantillons pour une image propre. |
| Couleurs de la photo | Lumière linéaire lue sur le GPU, puis la même courbe Neutral que l'aperçu et sRGB, appliquées par notre code | Même rendu que l'aperçu, quel que soit le moteur. |
| Chargement | Le moteur de lancer de rayons (421 Ko) n'est chargé qu'à la première photo | L'ouverture de l'application n'est pas ralentie. |
| Import des médias CC0 | Repoussé au bloc 3e | Il faut garder les fichiers dans le projet et décoder les ciels HDR dans un worker : un bloc à lui seul. |
| Appareil sans carte graphique | Qualité basse proposée quand la 3D est dessinée par le processeur (SwiftShader, llvmpipe) | La qualité haute, choisie par défaut sur ordinateur, bloquait la page du serveur de test. |
