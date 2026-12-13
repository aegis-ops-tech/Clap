# Projet : Clap, studio vidéo autonome et personnel

Un seul utilisateur. Application web installable (PWA) qui fonctionne
entièrement sur l'appareil, hors ligne : téléphone, portable, bureau.

## Indépendance (aucune exception sans mon accord écrit)
- Aucune requête vers un tiers à l'exécution : ni API, ni CDN,
  ni police distante, ni télémétrie.
- Aucun modèle d'IA et aucun service payant dans l'application.
- Aucun média tiers dans le dépôt (image, texture, modèle 3D, son).
  Tout est calculé par notre code. Seuls mes fichiers s'importent.
  Exception accordée le 2026-12-13 : médias libres de droits **CC0**
  (matières, ciels, corps de base), importés par moi ou placés dans le
  dépôt s'ils sont listés avec leur source dans docs/media-cc0.json.
- Dépendances : licences MIT, Apache-2.0, BSD (dont 0BSD), ISC ou MPL-2.0 ;
  polices libres de droits (OFL, Apache-2.0, MIT…). Liste dans
  docs/LICENSES.md, contrôle dans pnpm check.
- Ne copie aucun code ni shader dont la licence n'est pas établie.

## Navigateurs de référence
Chrome sur le téléphone Android (référence) et iPhone (Chrome et Safari,
moteur WebKit, avec replis) ; Microsoft Edge et Google Chrome sur ordinateur.

## Pile
TypeScript strict, Vite, React, Three.js (WebGPU, repli WebGL 2),
Web Workers, OPFS et IndexedDB, WebCodecs et Mediabunny, Web Audio.
Tests : Vitest et Playwright.

## Commandes
pnpm dev
pnpm check   (types, lint, tests unitaires, licences)
pnpm e2e     (largeurs 390, 1366 et 1920 px)

## Reproductibilité
- Chaque générateur reçoit une graine et des réglages :
  même entrée, mêmes données.
- Math.random et Date.now interdits dans les générateurs.

## Performance
- Calculs lourds dans des Web Workers, jamais sur l'interface.
- Téléphone : 30 images par seconde en qualité moyenne.
- Détecte WebGPU et les codecs à l'exécution, prévois un repli.

## Façon de travailler
- Un bloc à la fois, plan d'abord, tests écrits avec le code.
- Montre les sorties des tests, ne dis pas seulement qu'ils passent.
- Lis la documentation officielle avant d'utiliser une bibliothèque.
- Code et commits en anglais ; explications en français simple.
- Note les choix dans docs/DECISIONS.md et l'avancement
  dans docs/PROGRESS.md.
- Le cahier des charges est docs/SPEC.md.

## Vérification (après chaque bloc)
Avant de déclarer le bloc terminé :
1. Lance pnpm check et pnpm e2e et montre les sorties.
2. Fais comparer le code à docs/SPEC.md par l'agent reviewer ; corrige ce qui
   affecte le fonctionnement.
3. Lance /code-review.
4. Montre des captures à 390, 1366 et 1920 px.
5. Liste ce que je dois tester moi-même sur mon téléphone.
6. Mets à jour docs/PROGRESS.md et fais un commit.
