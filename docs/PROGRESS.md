# Avancement

| Bloc | Contenu | État |
|---|---|---|
| — | Cahier des charges (`docs/SPEC.md` v0.5) | Validé sauf Q3 (dépôt), Q4 et Q9 (§ 8) |
| 0 | Socle autonome | Fait (voir ci-dessous) |
| 1a | Noyau reproductible, workers, stockage, projets | Fait (voir ci-dessous) |
| 1b | Écriture du scénario et du contexte | À faire |
| 2 | Textures | À faire |
| 3 | Environnements | À faire |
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
- Captures de référence comparées automatiquement (SPEC § 4) : à partir du bloc 2.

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
- Bloc 1b : éditeur de scénario, fiches Univers / Personnages / Lieux, Fountain, annuler / rétablir.
- Le message « données non protégées » n'apparaît que sur l'écran Cet appareil.
- Les calculs très lourds (2048 px) dessinent l'aperçu sur la page ; à surveiller sur téléphone.
