# Recherche : un rendu plus naturel (décors, textures, personnages)

Date : 2026-12-13. Demande : trouver, sur GitHub ou ailleurs, des textures et
des environnements au mappage plus fluide et au rendu le plus naturel
possible, et faire de même pour les personnages.

Licences vérifiées en lisant le fichier LICENSE de chaque dépôt (quand c'est
indiqué « vérifié »), sinon d'après la page officielle citée.

## 1. Ce que les règles du projet permettent

| Source | Autorisé aujourd'hui ? |
|---|---|
| Code ou shader sous MIT, Apache-2.0, BSD, ISC, MPL-2.0 | Oui (licence établie, listée dans LICENSES.md) |
| Technique décrite dans un article, réécrite par nous | Oui |
| Images, textures, modèles 3D d'autrui, même gratuits (CC0) | **Non**, sauf votre accord écrit (CLAUDE.md : « Aucun média tiers… Tout est calculé par notre code ») |

## 2. Pourquoi notre rendu paraît encore « synthétique »

Comparé aux décors réalistes en Three.js, il manque surtout :
1. **les ombres** (aucune aujourd'hui) et **l'occlusion ambiante** (les
   creux, le pied des arbres et des murs ne s'assombrissent pas) ;
2. **la répétition visible des textures** au sol et l'étirement sur les
   pentes raides (c'est le « mappage peu fluide ») ;
3. un **ciel et une brume physiques** (couleur de l'air selon la distance
   et l'heure) ;
4. une **eau qui reflète** le ciel et les rives ;
5. **l'herbe** : le sol est une couleur, pas des brins ;
6. l'anticrénelage (bords en escalier) et l'étalonnage des couleurs.

## 3. Ce qui existe et respecte les règles

### Déjà dans Three.js (notre bibliothèque, MIT, déjà installée)

Vérifié dans `node_modules/three/examples/jsm/` (version 0.187) :

| Outil | Ce qu'il apporte | Remarque |
|---|---|---|
| Ombres portées (cartes d'ombre, découpage en cascades) | Arbres, rochers et immeubles projettent leur ombre | Le plus gros gain visuel ; coût à doser sur téléphone |
| `GTAONode` (occlusion ambiante) | Contacts sombres, relief lisible | Qualité haute et ordinateur ; trop coûteux en qualité moyenne sur téléphone |
| `SSSNode` (ombres de contact à l'écran) | Détail fin des ombres près des objets | Complément des ombres |
| `SkyMesh` | Ciel physique (diffusion de l'air) | Remplace notre dégradé |
| `WaterMesh` | Eau qui reflète, vagues | Demande une carte de normales : nous la calculons déjà (texture « eau » du bloc 2) |
| `SMAANode`, `TRAANode`, `FXAANode` | Bords lisses | FXAA sur téléphone, SMAA ou TRAA au-dessus |
| `BloomNode`, `Lut3DNode`, `GodraysNode` | Halo du soleil, étalonnage, rayons | La table de couleurs peut être calculée par notre code |

### Code libre trouvé sur GitHub

| Dépôt | Ce qu'il apporte | Licence |
|---|---|---|
| [mmikk/hextile-demo](https://github.com/mmikk/hextile-demo) (Mikkelsen, article [JCGT 2022](https://jcgt.org/published/0011/03/05/paper.pdf)) | **Hex-tiling** : la texture est tirée en hexagones décalés et fondus, la répétition disparaît sans raccord visible. C'est la réponse directe au « mappage plus fluide » | MIT (vérifié) |
| Technique « triplanaire » (domaine public, sans code à copier) | Les falaises ne sont plus étirées : la texture est projetée selon les trois axes | Réécrite par nous |
| [takram-design-engineering/three-geospatial](https://github.com/takram-design-engineering/three-geospatial) (`@takram/three-atmosphere`) | Ciel, soleil, lumière et brume de l'air physiquement justes (modèle de Bruneton), y compris le lever et le coucher | MIT (vérifié). WebGPU disponible pour l'atmosphère ; ses **nuages** ne sont pas encore prêts pour WebGPU et utilisent des textures de bruit fournies (à recalculer par nous) |
| [CK42BB/procedural-grass-threejs](https://github.com/CK42BB/procedural-grass-threejs) | Herbe dense animée par le vent, WebGPU avec repli WebGL 2 | MIT (vérifié), dépôt récent (2026) : à évaluer avant usage |
| [IceCreamYou/THREE.Terrain](https://github.com/IceCreamYou/THREE.Terrain) | Générateur de terrain | MIT (vérifié), ancien ; n'apporte rien de plus que notre terrain |

Écartés : [UnityLabs/procedural-stochastic-texturing](https://github.com/UnityLabs/procedural-stochastic-texturing)
et [Makio64/advanced-threejs-tsl-webgpu-rendering](https://github.com/Makio64/advanced-threejs-tsl-webgpu-rendering)
(aucun fichier de licence trouvé : on ne copie rien) ; les systèmes d'herbe
vendus (non libres).

## 4. Personnages

- Le cahier des charges (SPEC § 5.5) prévoit des personnages **stylisés,
  pas réalistes**, sans cheveux ni vêtements. Un rendu « le plus naturel
  possible » est un **changement de cahier des charges**, à décider.
- Je n'ai trouvé **aucun personnage réaliste, libre et calculé** prêt à
  l'emploi. Ce qui existe :
  - **Peau** : Three.js fournit un shader de translucidité
    (`SubsurfaceScatteringShader`, MIT, approximation GDC 2011) pour WebGL
    seulement ; il faut le réécrire en TSL pour WebGPU. Avec des normales
    fines (pores, rides) calculées par nos textures et des yeux qui
    reflètent, c'est ce qui rend une peau vivante.
  - **Maillage humain de base** : MakeHuman publie son maillage de base et
    ses formes sous **CC0** depuis 2020
    ([licence](https://static.makehumancommunity.org/about/license.html)),
    mais son programme est sous **AGPL** (interdit ici). Utiliser ces
    maillages = média tiers → votre accord écrit serait nécessaire.
  - **Personnages libres (CC0)** : Quaternius
    ([Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html)),
    Kenney : stylisés, non réalistes, et médias tiers.

## 5. Banques de textures libres (hors règles actuelles)

- [Poly Haven](https://polyhaven.com/license) : textures, ciels HDR et
  modèles photographiés, **CC0** (usage libre, même commercial).
- ambientCG : CC0 d'après des sources tierces (non vérifié sur le site).

Elles donnent le rendu le plus photographique, mais : ce sont des médias
tiers (interdits sans votre accord écrit), CC0 n'est pas dans la liste des
licences, et une texture 4K pèse plusieurs Mo (application hors ligne sur
téléphone).

## 6. Recommandation

Rester **100 % calculé** et ajouter, par ordre de gain visuel :
1. ombres portées + occlusion ambiante (selon la qualité) ;
2. hex-tiling et projection triplanaire sur le sol et les matières ;
3. ciel et brume physiques (`SkyMesh`, ou `@takram/three-atmosphere`) ;
4. eau à reflets (`WaterMesh` + notre texture d'eau) ;
5. herbe dense en qualité moyenne et haute ;
6. anticrénelage et étalonnage des couleurs.

Ce serait un bloc « 3c — rendu naturel », avant la caméra et l'export
(bloc 4), avec les mêmes tests : images de référence refaites, 30 images/s
en qualité moyenne sur le téléphone. Pour les personnages, appliquer la même
chaîne au bloc 5 (peau translucide, normales fines, yeux), si vous acceptez
de modifier SPEC § 5.5.
