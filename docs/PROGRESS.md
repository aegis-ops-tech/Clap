# Avancement

| Bloc | Contenu | État |
|---|---|---|
| — | Cahier des charges (`docs/SPEC.md` v0.5) | Validé sauf Q3 (dépôt), Q4 et Q9 (§ 8) |
| 0 | Socle autonome | Fait (voir ci-dessous) |
| 1 | Noyau reproductible, projets, écriture du scénario et du contexte | À faire |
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
