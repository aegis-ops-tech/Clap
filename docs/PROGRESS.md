# Avancement

| Bloc | Contenu | État |
|---|---|---|
| — | Cahier des charges (`docs/SPEC.md` v0.5) | Validé sauf Q3 (dépôt), Q4 et Q9 (§ 8) |
| 0 | Socle autonome | Fait (voir ci-dessous) |
| 1a | Noyau reproductible, workers, stockage, projets | Fait (voir ci-dessous) |
| 1b | Écriture du scénario et du contexte | Fait (voir ci-dessous) |
| 2 | Textures | Fait (voir ci-dessous) |
| 3 | Environnements | Fait |
| 3c | Rendu naturel | Fait |
| 3d | Photo finale | Fait |
| 3e | Médias CC0 importés | À faire |
| 4 | Caméra et export | À faire |
| 5 | Génome et maillage | À faire |
| 6 | Évolution | À faire |
| 7 | Animation | À faire |
| 8 | Mise en scène | À faire |
| 9 | Son et atelier des voix | À faire |
| 10 | Montage et mappage | À faire |
| 11 | Mise en service | À faire |

## Bloc 0 — Socle autonome (2026-12-12)

Fait :
- Vite 8 + React 19 + TypeScript 6 strict ; PWA installable (manifeste, icônes calculées, service worker).
- S'ouvre hors ligne après une première visite ; mise à jour proposée par un bandeau.
- Interface adaptative : barre de navigation en bas sur téléphone (< 768 px), panneaux latéraux sur ordinateur ; thème automatique, clair ou sombre, mémorisé. Onglets : Créer, Personnages, Scénario, Son, Montage.
- CSP qui bloque toute connexion extérieure.
- `pnpm check` : types, lint (Oxlint), tests unitaires (Vitest), licences, absence de médias.
- `pnpm e2e` : 3 largeurs (390, 1366, 1920 px), garde-fou réseau sur chaque test.
- Règle de lint : `Math.random`, `Date.now`, `performance.now`, `crypto.getRandomValues` et le réseau interdits dans `src/modules/**` et `src/core/gen/**`.
- Hook Stop (`pnpm check`) et agent `reviewer` en lecture seule.

Vérification (fin de bloc) :
- `pnpm check` : types, lint, 41 tests unitaires, licences (53 paquets, 0 exception), médias — tout passe.
- `pnpm e2e` : 48 tests aux 3 largeurs — tout passe (dont 6 échecs attendus qui prouvent le garde-fou).
- Reviewer : 1 écart bloquant (collecte des licences) — corrigé et testé.
- /code-review : 4 défauts importants (licences ×2, mise à jour multi-onglets, bandeau manqué) et 4 mineurs — corrigés, sauf 0BSD (laissé hors liste, question posée).
- Captures 390 / 1366 / 1920 px faites.

Reste à faire / limites :
- En ligne sur https://aegis-ops-tech.github.io/Clap/ (GitHub Pages), publié par GitHub Actions seulement si `pnpm check` et `pnpm e2e` passent.
- Les écrans sont vides : ils seront remplis bloc par bloc.
- Le tiroir de réglages sur téléphone (SPEC § 2.2) arrivera avec les premiers réglages (bloc 1 ou 2).
- Captures de référence comparées automatiquement (SPEC § 4) : en place depuis le bloc 2.

## Bloc 1a — Noyau, workers, stockage, projets (2026-12-12)

Fait :
- Noyau (`src/core`) : PCG32, `fmix32`, `derive`, `Rng` ; bruits valeur, gradient, simplex (2D et 3D), Worley, somme fractale, répétables sur demande ; réglages décrits par un schéma et normalisés ; clés et empreintes SHA-256 ; contrat des modules ; graphe du projet (seuls les descendants d'un réglage modifié sont recalculés).
- Workers : file de calcul, progression, annulation, remplacement d'un worker bloqué.
- Stockage : IndexedDB (projets), OPFS avec repli IndexedDB (fichiers, cache des calculs) ; sauvegarde automatique ; export et import d'un projet en un fichier `.clap`.
- Écrans : Projets (créer, ouvrir, renommer, dupliquer, supprimer, exporter, importer) ; Cet appareil (capacités, replis choisis, espace, « Protéger mes données », « Vider le cache ») ; Essai du moteur dans Créer (graine avec dé et verrou, formulaire généré, préréglages, progression, annulation, temps, empreinte) ; tiroir de réglages qu'on fait glisser sur téléphone.

Vérification (fin de bloc) :
- `pnpm check` : types, lint, 137 tests unitaires, licences (53 paquets, 0 exception), médias — tout passe.
- `pnpm e2e` : 88 tests aux 3 largeurs — tout passe (dont les 6 échecs attendus du garde-fou ; 2 tests propres au téléphone ignorés sur ordinateur). Couvre : empreinte du worker égale à la référence, annulation, aucune tâche de plus de 50 ms pendant un calcul lourd, sauvegarde automatique, export → suppression → import identique à l'octet, projets hors ligne.
- Reviewer : 4 écarts (fichiers perdus si le stockage change, tiroir sans glissement, entrées non vérifiées dans le worker, choix non notés) — corrigés et testés.
- /code-review : 6 défauts importants et 4 mineurs — tous corrigés.
- Captures 390 / 1366 / 1920 px faites.

Reste à faire / limites :
- Le message « données non protégées » n'apparaît que sur l'écran Cet appareil.
- Les calculs très lourds (2048 px) dessinent l'aperçu sur la page ; à surveiller sur téléphone.

## Bloc 1b — Écriture du scénario et du contexte (2026-12-12)

Fait :
- Analyseur de scénario (format Fountain avec ajouts français) : en-têtes, actions, répliques, indications, transitions, séquences, notes ; texte gardé à l'octet près ; durée estimée par scène.
- Émotions et intentions en français (avec intensité), par scène, par ligne et par réplique ; indications inconnues gardées et signalées.
- Onglet Scénario : onglets Scénario, Personnages, Lieux, Univers ; éditeur coloré ; complétion des noms, lieux, émotions et transitions ; barre d'insertion au-dessus du clavier ; Tab vers la réplique ; annuler / rétablir.
- Plan des scènes avec durées ; réordonner par flèches (partout) et glisser-déposer (ordinateur).
- Fiches Personnages (caractère, objectifs, façon de bouger, voix, relations…), Lieux (heure, météo, ambiance sonore), Univers (époque, règles, palette, musique) ; annuler / rétablir.
- Liste « À vérifier » (personnage ou lieu sans fiche, fiche jamais utilisée, indication inconnue) avec « Créer la fiche ».
- Sur ordinateur : fiche du personnage ou du lieu sous le curseur, à droite.
- Import et export `.txt` et `.fountain` ; « Insérer un exemple » ; « Mettre en scène » visible mais grisé (bloc 8).
- Analyse dans un Web Worker ; éditeur chargé seulement à l'ouverture de l'onglet.

Vérification (fin de bloc) :
- `pnpm check` : types, lint, 230 tests unitaires, licences (66 paquets, 0 exception), médias — tout passe.
- `pnpm e2e` : 117 tests aux 3 largeurs — tout passe (dont les 6 échecs attendus du garde-fou ; 3 tests propres au téléphone ou à l'ordinateur ignorés ailleurs). Couvre : une scène écrite au doigt avec la barre à 390 px, Tab, réouverture avec texte et curseur exacts (fins de ligne Windows comprises), import et export Fountain identiques, fiche créée depuis « À vérifier », annuler sur les fiches, scènes réordonnées, aucune tâche de plus de 50 ms en tapant dans 200 scènes, pas de défilement de côté.
- Reviewer : 4 écarts (import qui effaçait l'annulation, lignes décalées avec les fins Windows, émotion inconnue dans une note de réplique non signalée, export Fountain mal lu par d'autres logiciels) — corrigés et testés.
- /code-review : 6 défauts importants et 3 mineurs — tous corrigés (dont l'analyse déplacée dans un worker).
- Captures 390 / 1366 / 1920 px faites.

Reste à faire / limites :
- Le lien d'une fiche vers un personnage ou un décor de la bibliothèque arrive aux blocs 3 et 5 (grisé pour l'instant).
- La voix enregistrée se choisit dans la fiche mais s'enregistre au bloc 9.
- Le test des 200 scènes tourne sur un ordinateur : la fluidité est à confirmer sur le téléphone.

## Bloc 2 — Atelier de textures (2026-12-12)

Fait :
- Générateurs répétables sans raccord : somme fractale et Voronoï à périodes entières, réaction-diffusion (motifs de Turing, nombre de pas fixé), automate cellulaire sur un tore.
- 10 matières réglables, chacune avec 3 préréglages : pierre, bois, métal, terre, sable, eau, écorce, peau, écailles, pelage. Chacune donne couleur, relief, normales, rugosité (et occlusion, métal), de 256 à 2048 px.
- Atelier (onglet Créer → Textures) : choix de la matière, aperçu 3D sur sphère ou cube (WebGPU, sinon WebGL 2, sinon vue à plat), qu'on tourne au doigt ; graine avec dé et verrou ; curseurs dans le tiroir (téléphone) ou à droite (ordinateur) ; temps de calcul affiché ; sur ordinateur, les 4 cartes côte à côte et la répétition 3 × 3.
- 8 variantes par mutation des réglages (même graine, mêmes variantes ; la graine verrouillée est gardée), « Autres variantes ».
- Bibliothèque dans le projet : enregistrer, renommer, ouvrir, supprimer.
- Export PNG (couleur, normales, relief en 16 bits, rugosité) ou les 4 cartes en `.zip`, préparé dans un worker. Encodeur PNG écrit par nous.
- L'essai du moteur reste disponible dans un second onglet.

Vérification (fin de bloc) :
- `pnpm check` : types, lint, 284 tests unitaires, licences (74 paquets, 0 exception), médias — tout passe.
- `pnpm e2e` : 156 tests aux 3 largeurs — 153 passent, 3 ignorés (propres au téléphone ou à l'ordinateur) ; les 6 échecs attendus du garde-fou sont comptés comme réussis. Couvre : empreinte du worker égale à la référence, 1024 px en moins de 3 s (642 à 675 ms mesurés), aucune tâche de plus de 50 ms en 1024 et 2048 px (sans 3D), appels WebGL de 6 à 7 ms, repli à plat, rotation au glisser, variantes, bibliothèque, export PNG et zip, capture de référence comparée avec tolérance.
- Tests unitaires : raccord des bords sur 8 cartes (relief, luminosité, rouge, bleu, rugosité, métal, normales x et y), sur 4 graines et tous les préréglages, avec un contre-test qui prouve qu'un vrai raccord raté est détecté ; bornes (pas de NaN, normales 1 ± 1 %) ; ni uniforme ni noire ; empreinte de référence de chaque préréglage ; chaque matière en 1024 px en moins de 3 s.
- Reviewer : 4 écarts (verrou de graine ignoré par les variantes, propriétés testées sur une seule graine, raccord contrôlé sur deux cartes seulement, captures de référence absentes) et des points mineurs (tâche longue en 2048 px, libellé « Annuler le calcul », test de rotation sans vérification) — corrigés et testés.
- /code-review du bloc 2 : 6 défauts importants (texture écrasée sur le cube, file de dessin bloquée par une erreur, export qui pouvait attendre sans fin, empreinte recalculée sur l'interface, cartes 3D mélangées un instant, suppression annoncée à tort) et 3 mineurs — tous corrigés.
- /code-review a aussi trouvé 3 défauts importants du bloc 1b (scénario figé par une expression régulière sur les fins de ligne Windows, analyse perdue si le worker tombe, titres de scène pris pour des noms) et 1 mineur (marqueur `!` de Fountain) — corrigés et testés.
- Captures 390 / 1366 / 1920 px faites.

Reste à faire / limites :
- Le navigateur de test n'a pas de carte graphique : la fluidité de l'aperçu 3D (30 images/s) et le passage par WebGPU sont à confirmer sur le téléphone.
- Les textures de la bibliothèque seront utilisées par les décors (bloc 3) et les créatures (bloc 5).
- Défaut mineur laissé : annuler un import de scénario aux fins de ligne différentes garde les nouvelles fins de ligne.

## Bloc 3 — Environnements (2026-12-13)

Fait :
- Terrain en bruit fractal, érosion hydraulique simulée, biomes selon l'altitude et l'humidité (plage seulement près de l'eau, roche sur les pentes raides).
- Six modèles : forêt, désert, montagne, île, ville (rues et parcelles, catalogue d'immeubles et de maisons par grammaire de formes), intérieur (pièce et meubles).
- Végétation par L-systèmes, rochers, bâtiments ; instanciation, 3 niveaux de détail, budget d'objets selon la qualité (basse, moyenne, haute ; choisie d'après l'appareil au premier passage).
- Ciel, soleil, nuages, brouillard, jour et nuit (curseur « Heure »), pluie et neige, eau : appliqués en direct, sans recalcul.
- Atelier (Créer → Décors) : vue 3D tournée au doigt ou à la souris, vue de dessus sur ordinateur, graine, préréglages du terrain et du décor, 8 variantes, textures de la bibliothèque par couche, « Mes décors » (enregistrer, ouvrir, supprimer).
- Une seule graine règle tout le décor : objets et textures en découlent.

Vérification (fin de bloc) :
- `pnpm check` : types, lint, 345 tests unitaires (40 fichiers), licences (74 paquets, 0 exception), médias (202 fichiers) — tout passe.
- `pnpm e2e` : 172 réussis, 17 ignorés ; les 6 échecs voulus du garde-fou sont comptés comme réussis. Images de référence des six modèles comparées (tolérance 1 %). Mesure au processeur ralenti 4× : décor installé en 11 ms, 7,3 ms de travail par image côté interface (le chiffre d'images/s du navigateur de test, sans carte graphique, n'est pas significatif).
- Tests unitaires : même graine, même décor ; aucun objet sous le sol ni enterré, sur 12 graines et les trois qualités ; aucun maillage invalide (indices, normales, longueurs) ; budgets ; six modèles en qualité moyenne en moins de 3 s.
- Reviewer : soleil qui dérivait, pied des rochers, couches en entrée, tests sur plusieurs graines, préréglages et décors personnels, progression — corrigés.
- /code-review : noms de décors en double, textures perdues à l'enregistrement, graine du décor modifiable sans effet — corrigés et testés.
- Captures 390 / 1366 / 1920 px faites.

Reste à faire / limites :
- 30 images/s en qualité moyenne à confirmer sur le téléphone (WebGPU ou WebGL 2).
- L'aperçu est dessiné sur le fil principal ; le rendu final en worker viendra avec le bloc 4.
- Mineur : un rocher peut toucher un arbre ; la barre de progression peut démarrer à mi-course quand le terrain est déjà en cache.

## Bloc 3c — Rendu naturel (2026-12-13)

Fait :
- Ombres portées qui suivent la vue (nettes de près, présentes de loin), sans scintillement.
- Sol sans répétition visible (hex-tiling) et falaises sans étirement (triplanaire) ; relief fin des textures ; sable aux rides orientées.
- Lumière et reflets venus du ciel (eau, vitres) ; air teinté vers le soleil.
- Herbe en brins placée par le GPU, densité calculée dans le worker ; arbres et feuilles qui bougent au vent ; feuillage découpé en feuilles.
- Occlusion ambiante en qualité haute ; textures en 256, 512 ou 1024 px selon la qualité.
- Cahier des charges : personnages au rendu et au mouvement naturels (blocs 5 et 7).
- Recherche des sources libres : docs/RECHERCHE-RENDU.md ; décision : tout reste calculé.
- Corrigé au passage : curseur du scénario perdu quand l'éditeur reçoit le focus au clavier (bloc 1b).

Vérification :
- `pnpm check` : types, lint, 351 tests unitaires (42 fichiers), licences (74 paquets), médias — tout passe.
- `pnpm e2e` : 172 réussis, 17 ignorés, 0 échec. Mesure, processeur ralenti 4× : 14,3 ms de travail par image (limite 33), décor installé en 30 ms. Test du curseur passé 75 fois sur 75.
- Images de référence des six modèles refaites avec le nouveau rendu.
- Reviewer : vent et brouillard non recalculés au changement de décor, fuite mémoire de l'occlusion, relief fin répété — corrigés.
- /code-review : coût en qualité moyenne (ombres du sol et herbe réduites), herbe calculée sur l'interface (déplacée dans le worker), erreur GPU de l'occlusion, trous des feuilles qui glissaient au vent, portée minimale des ombres, test du curseur — corrigés.
- Captures 390 / 1366 / 1920 px faites.

Reste à faire / limites :
- 30 images/s en qualité moyenne à confirmer sur le téléphone : c'est le bloc le plus lourd pour la carte graphique.
- Les tests d'images de référence tolèrent de petits écarts de couleur : une ombre légère peut passer inaperçue.

## Bloc 3d — Photo finale (2026-12-13)

Fait :
- Accord écrit pour les médias CC0 noté dans CLAUDE.md, SPEC § 1.1 et DECISIONS ; contrôle `pnpm check` : un média CC0 du dépôt doit être listé dans docs/media-cc0.json avec source, licence et empreinte (liste vide pour l'instant).
- Photo finale depuis l'écran Décors : lancer de rayons en WebGPU (three-gpu-pathtracer, MIT), sinon images de l'aperçu cumulées ; toujours en qualité haute ; 1280 × 720 ou 1920 × 1080 ; brouillon ou finale ; progression, temps, arrêt ; téléchargement en PNG.
- Appareil sans carte graphique : qualité basse proposée.

Vérification :
- `pnpm check` : types, lint, 361 tests unitaires (44 fichiers), licences (76 paquets), médias — tout passe.
- `pnpm e2e` : 177 réussis, 18 ignorés, 0 échec ; la photo (repli) est calculée, affichée, téléchargée et arrêtée aux trois largeurs, avec contrôle de l'image (variée, ciel en haut).
- Reviewer : réglages changés pendant la photo, erreur GPU qui coupait l'occlusion, format de l'aperçu, raison du repli, objets hors cadre absents du lancer de rayons, calculs sur l'interface (cumul et PNG déplacés dans un worker, arbres de recherche dans des workers), tests trop faibles — corrigés ; occlusion du repli et pluie/brouillard notés en limites.
- /code-review : worker qui pouvait bloquer la photo, erreurs GPU du repli, arrêt pendant la préparation et l'encodage, changements différés qui échouent, objets hors cadre dans le repli, photo d'un ancien décor, champs manquants de la liste CC0 — corrigés.
- Captures 390 / 1366 / 1920 px (repli, faute de WebGPU ici) : 720p brouillon en 19 s, 1080p finale en 73 à 135 s.

Reste à faire / limites :
- Le lancer de rayons n'a pas pu être essayé ici (navigateur de test sans WebGPU) : à essayer sur votre ordinateur et votre téléphone.
- Bloc 3e : import de vos matières et ciels HDR CC0.
- Les formes (arbres, bâtiments) restent celles du bloc 3a : prochain frein au réalisme.
