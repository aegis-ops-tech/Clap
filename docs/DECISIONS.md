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
