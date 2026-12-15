# Architecture — `/fr/peages`

## 1. Objectif et périmètre

Les pages de trajet (`/fr/peages/trajet/<id>`) affichent le prix du péage entre deux villes. Jusqu’au 2 décembre 2026, ces prix étaient saisis à la main, sans source, et plusieurs étaient faux (Paris–Lyon affiché 38,70 € au lieu de 41,30 € en classe 1).

Ce chantier :

- calcule chaque prix de trajet à partir des **grilles officielles 2026** (tarifs au 1er février 2026) stockées dans `data/sources/` ;
- corrige les 26 trajets existants (mêmes `id`, donc mêmes URL) et en ajoute d’autres, uniquement là où une source officielle couvre le trajet ;
- affiche la source et la date des tarifs sur chaque page, et signale clairement ce qui est une **estimation** (distance, durées, carburant, itinéraire sans péage, et les rares trajets sans grille officielle) ;
- signale comme estimation, dans le calculateur, les couples de villes sans trajet enregistré.

Hors périmètre : affiliation, nouvelles autoroutes (`data/autoroutes.json`), guides, design général, grilles SAPN (A13/A14), ATMB, Atlandes et Eiffage (viaduc de Millau), qu’on n’a pas.

## 2. Sources (`data/sources/`, versionnées)

| Fichier | Réseau | Origine | Contenu |
|---|---|---|---|
| `aprr-2026-02.csv` | APRR | data.gouv.fr, jeu « Tarifs autoroutes APRR », Licence Ouverte 2.0 | En-tête `gare_entree,gare_sortie,distance_tarifaire_km,tarif_classe_1,…,tarif_classe_5`. Une ligne par couple orienté. Décimales avec point. |
| `area-2026-02.csv` | AREA | même jeu | En-tête `id_gare_entree,libelle_gare_entree,id_gare_sortie,libelle_gare_sortie,distance_tarifaire_km,tarif_classe_1,…,tarif_classe_5`. On utilise les libellés. |
| `vinci-liaisons-2026-02.txt` | VINCI Autoroutes (ASF, Cofiroute, Escota) | texte extrait (`pdftotext -raw`) du PDF « Tarifs des principales liaisons VINCI Autoroutes 2026 », tarifs au 1er février 2026 | Après l’en-tête, des groupes de 3 lignes : autoroutes (`A7/A8`), libellé (`Lyon / Marseille - Aix`), 5 prix (`28,10  45,70  60,30  81,70  17,00`, classes 1 à 5, virgule décimale). Le texte se termine par le titre et la date répétés. 30 liaisons. |
| `sanef-2026-02.txt` | Sanef | texte extrait (`pdftotext -layout`) de la brochure « Tarifs de péage 2026 » Sanef, tarifs au 1er février 2026 | Une page par classe (`1 CLASSE` … `5 CLASSE`), chaque page contient des blocs (`AUTOROUTES A16 - A29`, `AUTOROUTES A1 - A2 - A26 NORD - A29`, `AUTOROUTES A4 - A26 SUD`, …). Voir § 3.3. Ne contient **pas** SAPN (A13, A14). |

Ces fichiers ne se modifient jamais à la main : à la révision annuelle des tarifs, on les remplace par les nouveaux et on régénère.

URL publiques des sources (affichées sur les pages) :

- APRR / AREA : `https://www.data.gouv.fr/datasets/tarifs-autoroutes-aprr`
- VINCI : `https://www.vinci-autoroutes.com/fr/tarifs-principales-liaisons`
- Sanef : `https://www.autoroutes.sanef.com/fr/grilles-tarifs-de-peage`

## 3. Modules

Ordre d’implémentation : M1 → M2 → M3. Pas de dépendance circulaire. Tout en TypeScript, testé avec la commande existante `npm test` (`node --import ./tests/support/register.mjs --test tests/*.test.ts`). Pas de nouvelle dépendance npm. Pas de réseau dans les tests.

### 3.1 M1 — `lib/sources-tarifs.ts` (lecture des grilles)

Responsabilité : transformer le texte brut de chaque source en tarifs structurés. Fonctions pures (reçoivent le texte, pas de `fs`).

```ts
export type Reseau = 'APRR' | 'AREA' | 'VINCI' | 'SANEF';

/** Les 5 classes, en euros TTC, telles que publiées. */
export interface PrixClasses { classe1: number; classe2: number; classe3: number; classe4: number; classe5: number; }

/** Tarif d’un couple de gares (APRR, AREA, Sanef). */
export interface TarifGare extends PrixClasses {
  reseau: 'APRR' | 'AREA' | 'SANEF';
  entree: string;            // libellé exact de la source, espaces normalisés
  sortie: string;
  distanceKm: number | null; // distance tarifaire officielle (APRR, AREA) ; null pour Sanef
}

/** Liaison VINCI publiée telle quelle. */
export interface LiaisonVinci extends PrixClasses {
  autoroutes: string[];      // ['A7', 'A8']
  libelle: string;           // 'Lyon / Marseille - Aix' (exact, espaces normalisés)
}

export function lireCsvAprr(texte: string): TarifGare[];
export function lireCsvArea(texte: string): TarifGare[];
export function lireLiaisonsVinci(texte: string): LiaisonVinci[];
export function lireGrilleSanef(texte: string): { tarifs: TarifGare[]; lignesIgnorees: string[] };

/** Tables indexées pour la recherche. */
export interface TablesTarifs { gares: TarifGare[]; liaisonsVinci: LiaisonVinci[]; }

/** Tarif entre deux gares d’un réseau, dans un sens ou dans l’autre (si seul le sens inverse existe, on le prend). */
export function trouverTarifGare(tables: TablesTarifs, reseau: 'APRR' | 'AREA' | 'SANEF', entree: string, sortie: string): TarifGare;
export function trouverLiaisonVinci(tables: TablesTarifs, libelle: string): LiaisonVinci;
```

Règles :

- CSV : séparateur virgule, première ligne = en-tête, colonnes repérées **par nom** (pas par position). Ligne avec un nombre de champs différent de l’en-tête, prix non numérique ou négatif → `Error` avec le numéro de ligne.
- VINCI : on attend exactement 30 liaisons ; chaque groupe doit avoir 5 prix. Sinon `Error` qui cite le libellé fautif.
- Sanef (`lireGrilleSanef`) : grilles **triangulaires**. Dans un bloc, la première gare (ligne de titre du bloc, avant `AUTOROUTES …`) est la colonne 0 ; chaque ligne suivante liste les prix vers les gares précédentes du bloc, dans l’ordre des colonnes, puis le nom de la gare. La ligne n° k du bloc (k ≥ 1) doit donc avoir **exactement k prix**. Une ligne qui n’a pas k prix (cases vides, barrières de système ouvert listées à part comme `VALLÉE DE LA HEM N°2 1,3`, lignes sur plusieurs colonnes) n’est **pas** devinée : son texte va dans `lignesIgnorees`, et la gare garde quand même sa colonne si elle est bien une gare du bloc (sinon les colonnes suivantes seraient décalées : si ce n’est pas possible de le déterminer, le reste du bloc va aussi dans `lignesIgnorees`). La classe vient de l’en-tête de page (`1 CLASSE` … `5 CLASSE`) ; un `TarifGare` Sanef n’est produit que si le couple est lu dans les 5 classes.
- Exception validée (bloc `PARIS / NOISY-LE-GRAND (péage de Coutevroult)`, où aucune ligne n’a k prix parce que la gare `COUTEVROULT N°15` n’a pas de case) : pour une ligne qui a moins de k prix, seul le **premier** prix est lu, comme tarif entre la gare de titre du bloc et la gare de la ligne, et seulement s’il est le plus grand de la ligne. Les autres colonnes de la ligne ne sont pas lues. Vérifié le 2/12/2026 : depuis Paris, les tarifs croissent le long de l’A4 (Reims Ouest 12,6, Metz 29,5, Strasbourg 44,7). Conséquence : dans ce bloc, seuls les trajets au départ de Paris sont disponibles (pas Reims–Metz, Reims–Strasbourg ni Metz–Strasbourg).
- Libellés exacts : la gare Sanef garde sa ligne de continuation (`STRASBOURG (péage de Schwindratzheim)`) et certaines gares APRR ont un préfixe (`(LIM.CONC.) VILLEFRANCHE-LIMAS`). M2 utilise toujours le libellé exact de la source.
- Normalisation des libellés : majuscules conservées, espaces multiples réduits à un, suppression des espaces de bord. Le suffixe `N°xx` et la parenthèse `(péage de …)` font partie du libellé.
- `trouverTarifGare` / `trouverLiaisonVinci` : introuvable → `Error` qui dit quel couple manque et suggère jusqu’à 5 libellés proches du réseau (même début de mot).

Critères d’acceptation (`tests/sources-tarifs.test.ts`, sur les vrais fichiers de `data/sources/` lus avec `fs` dans le test) :

- APRR : `FLEURY-EN-BIERE → VILLEFRANCHE-LIMAS` = 41,3 / 64,3 / 101,0 / 139,1 / 24,8 et distance 430,28.
- AREA : `AIGUEBELETTE → AIX NORD` = 3,5 / 5,5 / 7,6 / 10,2 / 1,6.
- VINCI : 30 liaisons ; `Lyon / Marseille - Aix` = 28,10 / 45,70 / 60,30 / 81,70 / 17,00 ; `Angers / Tours` = 12,70 / 18,50 / 26,90 / 36,30 / 7,50 ; `Paris (La Folie-Bessin) / Bordeaux (Virsac)` = 60,90 / 93,60 / 146,10 / 187,60 / 37,70.
- Sanef : `PARIS / NOISY-LE-GRAND (péage de Coutevroult) → STRASBOURG (péage de Schwindratzheim)` classe 1 = 44,7, classe 2 = 68,8, classe 3 = 103,8 ; `BOULOGNE EST (péage d'Herquelingue) → BOULOGNE SUD N°28` classe 1 = 1,1.
- Pour chaque `TarifGare` Sanef : classe 2 ≥ classe 1 ≥ classe 5.
- Recherche dans les deux sens ; erreurs explicites sur fichier tronqué (tests avec de petits textes en ligne).

### 3.2 M2 — trajets calculés depuis les sources

Fichiers :

- `data/itineraires.json` (écrit à la main, versionné) : la définition de chaque trajet ;
- `lib/trajets-officiels.ts` : `construireTrajets(itineraires, tables, villes): Trajet[]`, fonction pure ;
- `scripts/generer-trajets.ts` : lit les sources et `data/itineraires.json`, appelle `construireTrajets`, écrit `data/trajets.json` (JSON indenté de 2 espaces, fin de ligne `\n`, trajets triés par `id`). Script npm `generer:trajets` lancé avec le même chargeur que les tests (`node --import ./tests/support/register.mjs scripts/generer-trajets.ts`).

`data/trajets.json` reste le fichier lu par le site (le navigateur ne charge jamais les CSV). Il est régénéré, jamais édité à la main.

Format d’un itinéraire :

```ts
type Segment =
  | { reseau: 'APRR' | 'AREA' | 'SANEF'; entree: string; sortie: string }
  | { reseau: 'VINCI'; liaison: string };

interface Itineraire {
  id: string;                    // `${departId}-${arriveeId}` ; les 26 id existants sont conservés
  departId: string;              // id de data/villes.json
  arriveeId: string;
  autoroutes: string[];          // ['A6'] — affichage
  segments: Segment[];           // vide seulement si `estimation` est fourni
  estimation?: {                 // trajet sans grille officielle disponible (exclusif avec `segments` non vide)
    peageClasse1: number; peageClasse2: number; peageClasse5: number;
    motif: string;               // ex. « Grille SAPN (A13) non intégrée »
    concessionnaires?: string[]; // sans segments, conservés pour l’affichage (défaut [])
    garesPeage?: string[];
  };
  noteSegments?: string;         // ex. « Tarif depuis Aix-en-Provence (l’A7 Marseille–Aix est gratuite) »
  fluxLibre?: boolean;
  fluxLibreDetails?: string;
  itineraireSansPeage?: string;  // conservé pour les 26 existants ; absent pour les nouveaux
  resume?: string;               // conservé pour les 26 existants ; généré pour les nouveaux
}
```

`Trajet` (dans `lib/peages.ts`) garde tous ses champs actuels et en gagne :

```ts
tarifOfficiel: boolean;               // false si `estimation`
motifEstimation?: string;             // motif de l’estimation, pour le bandeau de M3
sources: { reseau: Reseau; document: string; url: string; dateTarifs: '2026-02-01' }[]; // une par réseau utilisé, sans doublon
segments: { reseau: Reseau; libelle: string; classe1: number; distanceKm: number | null }[]; // détail affiché
distanceTarifaireKm: number | null;   // somme officielle si tous les segments en ont une, sinon null
noteSegments?: string;
```

Règles de calcul :

- Prix d’une classe = somme des segments, arrondie au centime (`Math.round(x * 100) / 100`). Classes 1, 2 et 5 dans `peageClasse1/2/5`.
- `garesPeage` = entrées et sorties des segments (libellés lisibles : sans `N°xx`) ; pour un segment VINCI, le libellé de la liaison.
- `concessionnaires` = réseaux des segments, dans l’ordre, sans doublon (`APRR`, `AREA`, `VINCI Autoroutes`, `Sanef`).
- Estimations (identiques pour tous les trajets, officiels ou non) :
  - `distanceKm` = distance à vol d’oiseau entre les deux villes × 1,25, arrondie (même formule que `calculateToll`) ;
  - `dureeAutorouteMinutes` = `distanceKm / 110 × 60`, `dureeSansPeageMinutes` = `distanceKm / 68 × 60`, arrondis ;
  - `carburantEstimeL` = `distanceKm × 6,8 / 100`, arrondi à 1 décimale.
  Ces constantes vont dans `lib/peages.ts` sous forme de constantes nommées partagées avec `calculateToll`.
- `itineraireSansPeage` absent → « Itinéraire par routes nationales et départementales (à vérifier sur votre GPS) ».
- `resume` absent → généré : « Trajet de {depart} à {arrivee} par {autoroutes}, réseau {concessionnaires}. Tarifs officiels au 1er février 2026. » (ou « Tarifs estimés » si `estimation`).
- Une ville inconnue, un `id` qui ne vaut pas `${departId}-${arriveeId}`, un id en double, un couple déjà présent dans l’autre sens, un segment introuvable, un itinéraire sans segment ni estimation → `Error` explicite. Le script ne doit jamais écrire un `trajets.json` partiel.

Choix des gares (à documenter dans le rapport du sous-agent, un trajet par ligne) :

- Système fermé : entrée = première gare de péage en quittant la ville de départ dans le sens du trajet (ex. Paris par l’A6 → `FLEURY-EN-BIERE`) ; sortie = dernière gare avant la ville d’arrivée (ex. Lyon par l’A6 → `VILLEFRANCHE-LIMAS`).
- Plusieurs réseaux : un segment par réseau, la sortie de l’un étant la gare ou la liaison la plus proche de l’entrée du suivant. Ne combiner que si la jonction est réelle (ex. Paris–Marseille = APRR `FLEURY-EN-BIERE → VILLEFRANCHE-LIMAS` + VINCI `Lyon / Marseille - Aix`).
- Liaison VINCI : ne l’utiliser pour un couple de villes que si ses extrémités sont ces villes (ou leur gare de péage). `Montpellier / Espagne (Perthus)` n’est **pas** Montpellier–Perpignan. Si l’extrémité est voisine (Aix pour Marseille), le dire dans `noteSegments`.
- En cas de doute sur une gare, ne pas inventer : mettre le trajet en `estimation` (pour les 26 existants) ou ne pas le créer (pour les nouveaux), et le signaler dans le rapport.

Villes : on peut ajouter à `data/villes.json` `angers`, `le-mans`, `amiens` et `calais` (coordonnées du centre-ville, département, région), plus `geneve` (« Genève », pour conserver `lyon-geneve`) et `beziers` (pour conserver `clermont-ferrand-beziers`), et aucune autre.

Précisions validées le 2/12/2026 :

- `paris-dijon` = APRR `FLEURY-EN-BIERE → POUILLY-EN-AUXOIS` (l’A38 Pouilly–Dijon est gratuite, à dire dans `noteSegments`).
- `lyon-geneve` = APRR `BEYNOST → VIRY` (dernière gare avant la frontière, à dire dans `noteSegments`).
- Pas de trajet quand l’itinéraire usuel est gratuit : `lille-calais` est exclu (A25 puis A16, sans péage).
- Pas de trajet quand l’itinéraire usuel est incertain : `dijon-chambery` et `dijon-grenoble` sont exclus.
- `paris-clermont-ferrand` = VINCI `Paris (La Folie-Bessin) / Orléans-nord` + APRR `ORLEANS-NORD → GERZAT-VILLE` (tarif A71 publié par APRR depuis Orléans), avec une `noteSegments` qui le dit.
- Quand une extrémité de liaison VINCI n’est pas la ville elle-même (Toulouse nord-est, Toulouse sud-ouest, Aix, Poitiers-sud…), `noteSegments` le dit.
- Le CSV APRR tronque certains libellés d’entrée au premier mot (`BESANCON`, `ST`, `DIJON`) : n’utiliser que des entrées dont le libellé complet est sans ambiguïté.

Trajets attendus :

- Les **26 existants**, mêmes `id`. Sans grille disponible → `estimation` avec leurs prix actuels et ce motif : `paris-rouen`, `paris-caen`, `paris-deauville` (SAPN, A13), `paris-toulouse` (sections VINCI de l’A20 hors liaisons publiées), `lyon-chamonix` (ATMB), `bordeaux-bayonne` (Atlandes), `toulouse-perpignan` (pas de liaison publiée jusqu’à Perpignan), `clermont-ferrand-beziers` (viaduc de Millau, Eiffage) ; `paris-clermont-ferrand` seulement si l’A71 au sud de Bourges n’est pas dans `aprr-2026-02.csv`.
- **Nouveaux**, seulement s’ils se résolvent entièrement dans les sources, par exemple : liaisons VINCI (`paris-poitiers`, `paris-bourges`, `paris-le-mans`, `paris-angers`, `tours-bordeaux`, `nantes-bordeaux`, `nantes-angers`, `angers-tours`, `bordeaux-clermont-ferrand`, `bordeaux-lyon`, `bordeaux-marseille`, `bordeaux-montpellier`), APRR/AREA (`paris-dijon`, `dijon-lyon`, `paris-besancon`, `dijon-besancon`, `besancon-mulhouse`, `dijon-mulhouse`, `lyon-chambery`, `lyon-grenoble` corrigé, `grenoble-chambery`, `lyon-geneve` corrigé, `lyon-besancon`), Sanef (`paris-metz`, `paris-amiens`, `paris-calais`, `lille-calais`, `lille-reims` ; pas `reims-metz`, `reims-strasbourg` ni `metz-strasbourg`, illisibles dans la grille) et leurs combinaisons réelles (`paris-marseille`, `paris-montpellier` = APRR + VINCI Lyon/Montpellier, `paris-grenoble` = APRR + AREA, `paris-chambery`, `paris-avignon` seulement si une liaison VINCI le couvre).
- Objectif : au moins **54 trajets à tarif officiel** (55 visés au départ ; 54 après l’exclusion des itinéraires incertains). Mieux vaut moins de trajets que des trajets faux.

Critères d’acceptation (`tests/trajets-officiels.test.ts`) :

- `paris-lyon` classe 1 = 41,30 et `tarifOfficiel` vrai, source APRR, date `2026-02-01`.
- `lyon-marseille` = 28,10 / 45,70 / 17,00 (classes 1/2/5).
- `paris-marseille` classe 1 = 41,30 + 28,10 = 69,40.
- `paris-strasbourg` classe 1 = 44,70, source Sanef.
- `paris-rouen` : `tarifOfficiel` faux, motif SAPN.
- Les 26 `id` historiques sont tous présents.
- Au moins 54 trajets avec `tarifOfficiel` vrai ; aucun couple en double (dans un sens ou dans l’autre).
- `data/trajets.json` est identique à `construireTrajets(...)` recalculé dans le test (le fichier versionné n’est pas obsolète).
- Erreurs : ville inconnue, segment introuvable, id incohérent, doublon inverse.
- `tests/seo.test.ts` reste vert : titres ≤ 65, descriptions 120–160 et uniques pour **tous** les trajets (adapter `seoTrajetDescription` si besoin, sans troncature).

### 3.3 M3 — affichage

Fichiers : `app/trajet/[slug]/page.tsx`, `components/TollCalculator.tsx`, `lib/peages.ts` (`calculateToll`), `app/page.tsx` si la liste des trajets l’exige.

- Page de trajet :
  - sous la grille des classes, un bloc « Source des tarifs » : pour chaque source, le réseau, le document (lien `rel="nofollow noopener"` vers l’URL du § 2) et « tarifs au 1er février 2026 » ; puis le détail des segments (libellé, prix classe 1, distance tarifaire si connue) et `noteSegments` ;
  - si `tarifOfficiel` est faux : bandeau « Tarif estimé » avec le motif, à la place de la mention de source ;
  - distance, durées, carburant et itinéraire sans péage portent la mention « estimation » ; si `distanceTarifaireKm` existe, afficher « dont {n} km d’autoroute à péage (distance tarifaire officielle) » ;
  - l’en-tête garde son format actuel.
- Calculateur : `calculateToll` renvoie aussi `tarifOfficiel` et `sources` ; un résultat non enregistré (`isDirectRoute` faux) ou à `tarifOfficiel` faux affiche « Estimation (≈ 0,088 €/km), pas un tarif officiel ».
- Données structurées (JSON-LD) des pages de trajet : ne rien présenter comme prix officiel quand `tarifOfficiel` est faux.
- Liste des trajets de la page d’accueil : si elle dépasse 30 trajets, la grouper par ville de départ (titres `h3`), sans changer le reste de la page.

Critères d’acceptation :

- Compilation `npm run build` sans erreur ; `npm test` vert.
- Vérification à l’écran (session principale) : `paris-lyon` montre 41,30 €, la source APRR et les mentions d’estimation ; `paris-rouen` montre le bandeau « Tarif estimé » ; le calculateur avec un couple non enregistré affiche la mention d’estimation.

### 3.4 M4 — trajets sans péage et sections gratuites (2/12/2026)

Le calculateur estime au kilomètre les couples sans trajet enregistré, ce qui surévalue les trajets bretons (Paris–Brest ≈ 55 € alors que seul Paris–La Gravelle est payant). On ajoute des trajets dont la partie gratuite est certaine.

- `Itineraire` gagne `sansPeage?: { motif: string }`, exclusif avec `segments` non vide et avec `estimation` : trajet entièrement sur routes non concédées. Prix 0 dans les trois classes, `tarifOfficiel` vrai, `sources` vide, `segments` vide, `distanceTarifaireKm` null ; `Trajet` gagne `sansPeage?: string` (le motif).
- Nouveaux trajets :
  - `paris-brest` = VINCI `Paris (La Folie-Bessin) / La Gravelle (Vitré)` (32,30 €), `noteSegments` « Péage jusqu'à La Gravelle, puis N157 et N12 gratuites par Rennes jusqu'à Brest ».
  - Sans péage : `rennes-brest` (motif « N12, voie express gratuite »), `nantes-rennes` (« N137, voie express gratuite »), `nantes-brest` (« N165, voie express gratuite »), `rennes-caen` (« A84, autoroute non concédée et gratuite »). Autoroutes : `["N12"]`, `["N137"]`, `["N165"]`, `["A84"]`.
- Affichage (`app/trajet/[slug]/page.tsx`) : si `sansPeage`, la grille des classes affiche « Gratuit » (pas « 0,00 € »), un encadré « Trajet sans péage » avec le motif remplace le bloc « Source des tarifs », et le comparatif sans péage n'est pas affiché. Le budget ne compte que le carburant (estimation).
- SEO (`lib/seo.ts`) : titre « Péage Rennes-Brest : gratuit ({route}) » et description « Trajet sans péage entre Rennes et Brest par la {route} : … » dans les bornes (titres ≤ 65, descriptions 120–160, uniques).
- Calculateur : un trajet enregistré `sansPeage` affiche « Trajet sans péage » et le motif ; la liste de la page d'accueil affiche « Gratuit ».
- Tests : `paris-brest` classe 1 = 32,30 avec la note ; `rennes-brest` prix 0 et `sansPeage` ; erreur si `sansPeage` est combiné avec des segments ou une estimation ; SEO vert ; rendu de la page de trajet sans péage (fonction ou composant) avec « Gratuit ».


### 3.5 M5 — portiques SAPN (A13, A14), paiement du flux libre, gratuité de l’A14 (15/12/2026)

Constats (Search Console, 28 jours au 12/12/2026) : « sanef a13 », « péage a13 », « peage a13 » sont en position 5–9 avec 0 clic ; « payer a13 flux libre », « paiement péage flux libre » en position 35–70. Les pages A13 affichent des prix estimés faux (Paris–Caen 16,80 € au lieu de 18,00 €), disent que « toutes les gares de péage » de l’A13 ont des voies t 30 (l’A13 n’a plus de gares) et ne donnent aucun lien de paiement officiel. L’A14 est gratuite en semaine (sens Paris→province) depuis le 16/11/2026 et aucune page ne le dit.

**Source** — `data/sources/sapn-portiques-2026-02.json` (versionné, transcrit à la main depuis les pages officielles Sanef, à ne jamais calculer) :

```json
{
  "dateTarifs": "2026-02-01",
  "url": "https://www.autoroutes.sanef.com/fr/mon-voyage/peage-autoroute-a13",
  "portiques": [
    { "id": "buchelay", "nom": "Buchelay", "autoroute": "A13", "classe1": 3.0, "classe2": 4.9, "classe3": 6.6, "classe4": 10.7, "classe5": 1.8 },
    { "id": "heudebouville", "nom": "Heudebouville", "autoroute": "A13", "classe1": 4.5, "classe2": 7.1, "classe3": 9.7, "classe4": 14.8, "classe5": 2.8 },
    { "id": "beuzeville", "nom": "Beuzeville", "autoroute": "A13", "classe1": 6.3, "classe2": 9.3, "classe3": 12.9, "classe4": 18.9, "classe5": 3.3 },
    { "id": "dozule", "nom": "Dozulé", "autoroute": "A13", "classe1": 4.2, "classe2": 6.1, "classe3": 8.8, "classe4": 13.7, "classe5": 2.9 },
    { "id": "montesson", "nom": "Montesson", "autoroute": "A14", "classe1": 10.8, "classe2": 20.8, "classe3": 37.2, "classe4": 45.7, "classe5": 5.5,
      "tarifReduitClasse1": 6.6, "tarifReduitClasse5": 3.4, "tarifReduitHoraires": "du lundi au vendredi de 10 h à 16 h et de 21 h à 6 h (hors jours fériés)" },
    { "id": "chambourcy", "nom": "Chambourcy (sortie)", "autoroute": "A14", "classe1": 2.6, "classe2": 5.2, "classe3": 9.4, "classe4": 12.4, "classe5": 1.3 }
  ]
}
```

Ordre des portiques sur l’A13 depuis Paris : Buchelay (km 48), Heudebouville, Beuzeville, Dozulé. Rouen se trouve entre Heudebouville et Beuzeville ; Deauville se rejoint après Beuzeville (A132).

**Modules**

- `lib/sources-tarifs.ts` : `Reseau` gagne `'SAPN'` ; nouvelle fonction pure `lirePortiquesSapn(json: unknown): PortiquesSapn` qui valide le fichier (champs présents, nombres > 0, ids uniques) et lance une `Error` explicite sinon ; `TablesTarifs` gagne `portiquesSapn`.
- `lib/trajets-officiels.ts` : `Segment` gagne `{ reseau: 'SAPN'; portiques: string[] }` (ids du fichier). Le prix du segment est la somme des portiques, classe par classe (classe 2 du site = classe 2 SAPN, classe 5 = moto). Distance tarifaire : null. Id inconnu → `Error`. `INFOS_RESEAUX.SAPN` = concessionnaire « SAPN (groupe Sanef) », document « Tarifs des péages en flux libre A13/A14 (Sanef, au 1er février 2026) », url = celle du fichier. Arrondi à 2 décimales comme les autres sommes.
- `data/itineraires.json` : `paris-rouen` = portiques buchelay, heudebouville (7,50 €) ; `paris-deauville` = buchelay, heudebouville, beuzeville (13,80 €) ; `paris-caen` = buchelay, heudebouville, beuzeville, dozule (18,00 €). On retire leur `estimation`. Leurs `fluxLibreDetails` deviennent identiques : « A13 en flux libre : pas de barrière. Payez sous 72 h sur sanef.com, chez un buraliste Nirio ou avec un badge télépéage ; sinon, indemnité de 90 €. ». Puis `npm run generer:trajets`.
- `lib/flux-libre.ts` (nouveau, données pures, testé) : `PAIEMENT_FLUX_LIBRE: Record<'a13' | 'a14' | 'a79', PaiementFluxLibre>` avec `{ exploitant, urlPaiement, urlAide, delaiHeures: 72, indemniteEuros: 90, autresMoyens: string[] }`.
  - A13 et A14 : exploitant « Sanef / SAPN », urlPaiement `https://www.sanef.com/`, urlAide `https://www.autoroutes.sanef.com/fr/assistance/flux-libre/comment-payer-flux-libre`, autres moyens : « En espèces ou par carte chez un buraliste du réseau Nirio, sous 72 h », « Paiement automatique avec un compte client Sanef (plaque + carte bancaire) », « Badge télépéage : rien à faire ».
  - A79 : exploitant « ALIAE (groupe Eiffage) », urlPaiement `https://paiement.aliae.com/fr/`, urlAide `https://www.aliae.com/solutions-de-paiement`, mêmes délai et indemnité, autres moyens : « Badge télépéage : rien à faire », « Compte client ALIAE avec paiement automatique ».
  - `GRATUITE_A14` : `{ debut: '2026-11-16', finSensUnique: '2027-06-30', debutDeuxSens: '2027-07-01', fin: '2027-08-31', texte, url: 'https://www.autoroutes.sanef.com/fr/assistance/A14gratuite/modalites-generales' }`. `texte` : « Travaux du tunnel de Saint-Cloud : l’A14 (péage de Montesson) est gratuite du lundi au vendredi (hors jours fériés) pour les voitures, utilitaires légers et motos, dans le sens Paris → province jusqu’en juin 2027, puis dans les deux sens en juillet et août 2027. » Fonction `gratuiteA14Active(date: Date): boolean` (vrai entre `debut` et `fin` inclus).
- `components/EncadrePaiementFluxLibre.tsx` (nouveau) : props `{ code: 'a13' | 'a14' | 'a79' }`. Encadré « Payer le péage {CODE} » : bouton principal « Payer sur le site officiel » vers `urlPaiement` (`target="_blank" rel="noopener"`), délai 72 h et indemnité 90 €, la liste `autresMoyens`, lien « Aide officielle », et l’avertissement « Ododex n’encaisse aucun paiement. Méfiez-vous des SMS et e-mails qui vous demandent de payer un péage : tapez vous-même l’adresse officielle. ». Pour a13/a14, si `gratuiteA14Active(new Date())` au moment du build, ajouter le texte de `GRATUITE_A14` avec son lien.
- `components/TableauPortiques.tsx` (nouveau) : props `{ autoroute: 'A13' | 'A14' }` ; tableau « Portique | Voiture (classe 1) | Utilitaire (classe 2) | Moto (classe 5) » des portiques de cette autoroute, prix au format `3,00 €` ; pour Montesson, ligne « tarif réduit » avec les horaires. Légende : source et date. Lisible à 360 px sans défilement horizontal (3 colonnes de prix courtes ; si besoin, en-têtes courtes « Voiture / Utilit. / Moto » sous 640 px).
- `app/autoroute/[code]/page.tsx` :
  - si l’autoroute est en flux libre et a une entrée dans `PAIEMENT_FLUX_LIBRE`, afficher `EncadrePaiementFluxLibre` tout en haut du contenu (juste après l’introduction), à la place des deux liens actuels vers les guides (ils restent, sous l’encadré) ;
  - pour a13, afficher `TableauPortiques` (A13 puis A14) dans une section « Tarifs des portiques A13 et A14 en 2026 » ;
  - la FAQ et les conseils ne disent plus « toutes les gares de péage … t 30 » pour une autoroute en flux libre : dire que le badge Liber-t est lu sous les portiques et règle le péage automatiquement ; garder la phrase actuelle seulement pour les autoroutes à barrières ;
  - « Tarif moyen indicatif » de l’A13 : remplacer par « Paris → Caen : 18,00 € » (prix du trajet `paris-caen` lu dans `trajets.json`, pas recopié), libellé « Trajet complet, classe 1, tarif officiel ».
- `data/autoroutes.json` : a79 → `nom` « A79 - Route Centre-Europe Atlantique (RCEA) », `concessionnaire` « ALIAE (groupe Eiffage) » ; `descriptionSeo` corrigée en conséquence (120–160 caractères). a13 → `tarifMoyenClasse1` 18.0.
- `lib/guides.ts`, guide `peage-flux-libre-sans-barriere-comment-payer` : en tête, un paragraphe « Payer maintenant » avec les deux liens officiels (A13/A14 : sanef.com ; A79 : paiement.aliae.com) et le paragraphe sur la gratuité de l’A14 ; la réponse FAQ qui cite « sanef.com » reste. Le rendu du guide affiche `EncadrePaiementFluxLibre` pour a13 et a79 en haut de ce guide seulement (si le modèle de guide ne le permet pas proprement, un champ optionnel `encadresPaiement?: ('a13' | 'a79')[]` sur le guide).

**Tests**

- `lirePortiquesSapn` : fichier réel lu ; erreurs sur id en double, prix manquant, prix négatif.
- `construireTrajets` : `paris-caen` classe 1 = 18,00, classe 2 = 27,40, classe 5 = 10,80 ; `paris-deauville` = 13,80 / 21,30 / 7,90 ; `paris-rouen` = 7,50 / 12,00 / 4,60 ; `tarifOfficiel` vrai, source SAPN ; id de portique inconnu → `Error`.
- `gratuiteA14Active` : faux le 15/11/2026, vrai le 16/11/2026 et le 31/08/2027, faux le 01/09/2027.
- `PAIEMENT_FLUX_LIBRE` : toutes les URL en https, sur sanef.com ou aliae.com.
- Rendu (`renderToStaticMarkup`) de `EncadrePaiementFluxLibre` (a13 et a79 : lien officiel, 72 h, 90 €, avertissement) et de `TableauPortiques` (A13 : 4 lignes, « 6,30 € » présent).
- Le test SEO existant qui attend « sans barrière » dans le titre de l’A13 est périmé depuis le commit 273b565 (titre « flux libre ») : l’aligner sur le titre actuel, sans changer `lib/seo.ts`.

**Hors périmètre** : titres et descriptions (changés le 13/12, on attend de mesurer), autres autoroutes, nouveaux trajets.

## 4. Mise à jour annuelle

1. Remplacer les fichiers de `data/sources/` par ceux du nouveau 1er février (mêmes formats) et mettre à jour la date `dateTarifs`. `sapn-portiques-*.json` se retranscrit à la main depuis les pages « péage en flux libre » de Sanef (§ 3.5).
2. `npm run generer:trajets`, puis `npm test` (les valeurs de référence des tests changent : les mettre à jour à partir des nouvelles grilles).
3. Compiler et déployer depuis `ododex-sitio` (`node scripts/construir.mjs --solo /fr/peages`, puis `node scripts/desplegar.mjs --solo /fr/peages`).
4. Rebuild et redéployer /fr/peages après le 31/08/2027 (et après le 30/06/2027) : l’encadré sur la gratuité de l’A14 est calculé au build ; mettre aussi à jour le paragraphe du guide flux libre.
