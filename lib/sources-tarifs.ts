/**
 * Lecture des grilles officielles de péage 2026 (APRR, AREA, VINCI, Sanef).
 *
 * Toutes les fonctions de lecture sont pures : elles reçoivent le texte de la source
 * (lu avec `fs` par l'appelant) et renvoient des tarifs structurés. Elles ne devinent
 * jamais une donnée ambiguë : elles lèvent une `Error` explicite ou, pour la grille
 * Sanef, rangent la ligne douteuse dans `lignesIgnorees`.
 */

export type Reseau = 'APRR' | 'AREA' | 'VINCI' | 'SANEF' | 'SAPN';

/** Les 5 classes, en euros TTC, telles que publiées. */
export interface PrixClasses {
  classe1: number;
  classe2: number;
  classe3: number;
  classe4: number;
  classe5: number;
}

/** Tarif d'un couple de gares (APRR, AREA, Sanef). */
export interface TarifGare extends PrixClasses {
  reseau: 'APRR' | 'AREA' | 'SANEF';
  /** Libellé exact de la source, espaces normalisés. */
  entree: string;
  sortie: string;
  /** Distance tarifaire officielle (APRR, AREA) ; null pour Sanef. */
  distanceKm: number | null;
}

/** Liaison VINCI publiée telle quelle. */
export interface LiaisonVinci extends PrixClasses {
  /** Par exemple ['A7', 'A8']. */
  autoroutes: string[];
  /** Par exemple 'Lyon / Marseille - Aix' (exact, espaces normalisés). */
  libelle: string;
}

/** Portique de péage en flux libre SAPN (A13, A14). */
export interface PortiqueSapn extends PrixClasses {
  /** Identifiant stable, référencé par les segments SAPN de `data/itineraires.json`. */
  id: string;
  nom: string;
  autoroute: 'A13' | 'A14';
  /** Tarif réduit (classe 1 et classe 5) à certaines heures, si le portique en a un. */
  tarifReduitClasse1?: number;
  tarifReduitClasse5?: number;
  tarifReduitHoraires?: string;
}

/** Fichier `sapn-portiques-*.json` validé. */
export interface PortiquesSapn {
  dateTarifs: string;
  url: string;
  portiques: PortiqueSapn[];
}

/** Tables indexées pour la recherche. */
export interface TablesTarifs {
  gares: TarifGare[];
  liaisonsVinci: LiaisonVinci[];
  portiquesSapn: PortiquesSapn;
}

const NOMBRE_CLASSES = 5;
const NOMBRE_LIAISONS_VINCI = 30;
const LIGNES_PAR_LIAISON_VINCI = 3;
const NOMBRE_SUGGESTIONS = 5;
const LONGUEUR_DEBUT_MOT = 4;

const SEPARATEUR_LIGNES = /\r?\n/;
const NOMBRE_CSV = /^\d+(\.\d+)?$/;

function normaliserEspaces(texte: string): string {
  return texte.replace(/\s+/g, ' ').trim();
}

function decouperLignes(texte: string): string[] {
  return texte.split(SEPARATEUR_LIGNES);
}

function prixDepuisTableau(valeurs: number[]): PrixClasses {
  return {
    classe1: valeurs[0],
    classe2: valeurs[1],
    classe3: valeurs[2],
    classe4: valeurs[3],
    classe5: valeurs[4],
  };
}

// ---------------------------------------------------------------------------
// CSV (APRR, AREA)
// ---------------------------------------------------------------------------

interface ColonnesCsv {
  entree: string;
  sortie: string;
  distance: string;
  classes: string[];
}

const COLONNES_CSV_APRR: ColonnesCsv = {
  entree: 'gare_entree',
  sortie: 'gare_sortie',
  distance: 'distance_tarifaire_km',
  classes: ['tarif_classe_1', 'tarif_classe_2', 'tarif_classe_3', 'tarif_classe_4', 'tarif_classe_5'],
};

const COLONNES_CSV_AREA: ColonnesCsv = {
  ...COLONNES_CSV_APRR,
  entree: 'libelle_gare_entree',
  sortie: 'libelle_gare_sortie',
};

function indexerEnTete(enTete: string, colonnes: ColonnesCsv, nomSource: string): Map<string, number> {
  const noms = enTete.split(',').map((nom) => nom.trim());
  const index = new Map<string, number>();
  noms.forEach((nom, position) => index.set(nom, position));
  const requises = [colonnes.entree, colonnes.sortie, colonnes.distance, ...colonnes.classes];
  const absentes = requises.filter((nom) => !index.has(nom));
  if (absentes.length > 0) {
    throw new Error(
      `${nomSource} : en-tête CSV invalide, colonne(s) absente(s) : ${absentes.join(', ')}. ` +
        'Vérifiez que le fichier est bien celui du jeu data.gouv.fr.',
    );
  }
  return index;
}

function lireNombreCsv(valeur: string, colonne: string, numeroLigne: number, nomSource: string): number {
  const nettoye = valeur.trim();
  if (!NOMBRE_CSV.test(nettoye)) {
    throw new Error(
      `${nomSource} ligne ${numeroLigne} : la colonne ${colonne} doit être un nombre positif ` +
        `(valeur lue : « ${valeur} »).`,
    );
  }
  return Number(nettoye);
}

function lireLigneCsv(
  champs: string[],
  index: Map<string, number>,
  colonnes: ColonnesCsv,
  reseau: 'APRR' | 'AREA',
  numeroLigne: number,
): TarifGare {
  const champ = (nom: string): string => champs[index.get(nom) as number];
  const prix = colonnes.classes.map((nom) => lireNombreCsv(champ(nom), nom, numeroLigne, reseau));
  return {
    reseau,
    entree: normaliserEspaces(champ(colonnes.entree)),
    sortie: normaliserEspaces(champ(colonnes.sortie)),
    distanceKm: lireNombreCsv(champ(colonnes.distance), colonnes.distance, numeroLigne, reseau),
    ...prixDepuisTableau(prix),
  };
}

function lireCsv(texte: string, colonnes: ColonnesCsv, reseau: 'APRR' | 'AREA'): TarifGare[] {
  const lignes = decouperLignes(texte.replace(/^\uFEFF/, ''));
  if (lignes[0].trim() === '') {
    throw new Error(`${reseau} : fichier CSV vide, l'en-tête est introuvable. Fournissez le fichier complet.`);
  }
  const index = indexerEnTete(lignes[0], colonnes, reseau);
  const nombreChamps = lignes[0].split(',').length;
  const tarifs: TarifGare[] = [];
  lignes.slice(1).forEach((ligne, position) => {
    if (ligne.trim() === '') return;
    const numeroLigne = position + 2;
    const champs = ligne.split(',');
    if (champs.length !== nombreChamps) {
      throw new Error(
        `${reseau} ligne ${numeroLigne} : ${champs.length} champ(s) au lieu de ${nombreChamps}. ` +
          'Le fichier est probablement tronqué ou corrompu.',
      );
    }
    tarifs.push(lireLigneCsv(champs, index, colonnes, reseau, numeroLigne));
  });
  return tarifs;
}

/** Lit le CSV APRR (colonnes repérées par nom, décimales avec point). */
export function lireCsvAprr(texte: string): TarifGare[] {
  return lireCsv(texte, COLONNES_CSV_APRR, 'APRR');
}

/** Lit le CSV AREA (on utilise les libellés des gares, pas les identifiants). */
export function lireCsvArea(texte: string): TarifGare[] {
  return lireCsv(texte, COLONNES_CSV_AREA, 'AREA');
}

// ---------------------------------------------------------------------------
// VINCI
// ---------------------------------------------------------------------------

const ENTETE_VINCI = /^AUTOROUTES & LIAISONS/;
const PIED_VINCI = /^VINCI AUTOROUTES - TARIFS/;
const AUTOROUTES_VINCI = /^A\d+(\/A\d+)*$/;
const PRIX_VINCI = /^\d+,\d{2} €$/;

function extraireLignesVinci(texte: string): string[] {
  const lignes = decouperLignes(texte)
    .map(normaliserEspaces)
    .filter((ligne) => ligne !== '');
  const debut = lignes.findIndex((ligne) => ENTETE_VINCI.test(ligne));
  const fin = lignes.findIndex((ligne) => PIED_VINCI.test(ligne));
  if (debut === -1 || fin === -1 || fin < debut) {
    throw new Error(
      'VINCI : en-tête « AUTOROUTES & LIAISONS » ou titre final « VINCI AUTOROUTES - TARIFS » introuvable. ' +
        'Le texte est probablement tronqué : régénérez-le avec pdftotext -raw.',
    );
  }
  return lignes.slice(debut + 1, fin);
}

function lirePrixVinci(ligne: string, libelle: string): PrixClasses {
  const morceaux = ligne.split(/(?<=€)\s+/);
  const valides = morceaux.length === NOMBRE_CLASSES && morceaux.every((morceau) => PRIX_VINCI.test(morceau));
  if (!valides) {
    throw new Error(
      `VINCI, liaison « ${libelle} » : ${NOMBRE_CLASSES} prix attendus, ligne lue : « ${ligne} ».`,
    );
  }
  return prixDepuisTableau(morceaux.map((morceau) => Number(morceau.replace(' €', '').replace(',', '.'))));
}

function lireGroupeVinci(autoroutes: string, libelle: string, prix: string): LiaisonVinci {
  if (!AUTOROUTES_VINCI.test(autoroutes)) {
    throw new Error(
      `VINCI, liaison « ${libelle} » : ligne d'autoroutes invalide (« ${autoroutes} »), attendu par exemple « A7/A8 ». ` +
        'Les groupes de 3 lignes (autoroutes, libellé, prix) sont décalés.',
    );
  }
  return { autoroutes: autoroutes.split('/'), libelle, ...lirePrixVinci(prix, libelle) };
}

/** Lit les liaisons VINCI : 30 groupes de 3 lignes (autoroutes, libellé, 5 prix). */
export function lireLiaisonsVinci(texte: string): LiaisonVinci[] {
  const lignes = extraireLignesVinci(texte);
  if (lignes.length % LIGNES_PAR_LIAISON_VINCI !== 0) {
    const dernier = lignes[lignes.length - 1];
    throw new Error(
      `VINCI : ${lignes.length} lignes de données, ce n'est pas un multiple de ${LIGNES_PAR_LIAISON_VINCI}. ` +
        `Dernière ligne lue : « ${dernier} ». Le texte est probablement tronqué.`,
    );
  }
  const liaisons: LiaisonVinci[] = [];
  for (let debut = 0; debut < lignes.length; debut += LIGNES_PAR_LIAISON_VINCI) {
    liaisons.push(lireGroupeVinci(lignes[debut], lignes[debut + 1], lignes[debut + 2]));
  }
  if (liaisons.length !== NOMBRE_LIAISONS_VINCI) {
    throw new Error(
      `VINCI : ${liaisons.length} liaison(s) lue(s) au lieu de ${NOMBRE_LIAISONS_VINCI}. ` +
        'Vérifiez le texte source ou mettez à jour le nombre attendu après la révision annuelle.',
    );
  }
  return liaisons;
}

// ---------------------------------------------------------------------------
// Sanef (grilles triangulaires, sortie de pdftotext -layout)
// ---------------------------------------------------------------------------

const ENTETE_PAGE_SANEF = /TARIFS DE PEAGE.*\s(\d) CLASSE\s*$/;
const TITRE_BLOC_SANEF = /^(\S.*?)\s{3,}AUTOROUTES\b/;
// Annotation de section en fin de ligne, après de grands espaces (« A16 », « A26 NORD »).
const ANNOTATION_SANEF = /\s{5,}A\d+(?: (?:NORD|SUD))?\s*$/;
const PRIX_SANEF_GLOBAL = /\d+,\d+/g;
const PRIX_EN_TETE_SANEF = /^\s*((?:\d+,\d+\s+)*)(\S.*)$/;
const DEBUT_NOM_GARE_SANEF = /^[A-ZÀ-ÖØ-Þ]/;
const CONTINUATION_SANEF = /^\(.*\)$/;
const FIN_PAR_PRIX_SANEF = /\d+,\d+\s*$/;
const PREMIERE_CLASSE = 1;
// Seul bloc dont les cases vides sont connues (gare de titre confondue avec COUTEVROULT N°15).
const PREFIXE_BLOC_PREMIER_PRIX_SANEF = 'PARIS / NOISY-LE-GRAND';
const SEPARATEUR_CLE_SANEF = '\u0000';

interface LigneGareSanef {
  texte: string;
  nom: string;
  prix: number[];
}

interface BlocSanef {
  gares: LigneGareSanef[];
}

interface PageSanef {
  classe: number;
  blocs: BlocSanef[];
  ignorees: string[];
  /** Vrai si la dernière ligne lue a été rangée dans `ignorees` (une continuation s'y rattache). */
  derniereLigneIgnoree: boolean;
}

function lirePrixSanef(texte: string): number {
  return Number(texte.replace(',', '.'));
}

function lireLigneGareSanef(ligne: string): LigneGareSanef | null {
  const sansAnnotation = ligne.replace(ANNOTATION_SANEF, '');
  if (FIN_PAR_PRIX_SANEF.test(sansAnnotation)) return null; // barrières de système ouvert
  const correspondance = PRIX_EN_TETE_SANEF.exec(sansAnnotation);
  if (!correspondance) return null;
  const nom = normaliserEspaces(correspondance[2]);
  if (!DEBUT_NOM_GARE_SANEF.test(nom)) return null;
  const prix = (correspondance[1].match(PRIX_SANEF_GLOBAL) ?? []).map(lirePrixSanef);
  return { texte: normaliserEspaces(ligne), nom, prix };
}

function ajouterLignePageSanef(page: PageSanef, ligne: string): void {
  const texte = normaliserEspaces(ligne);
  if (texte === '') return;
  const titre = TITRE_BLOC_SANEF.exec(ligne);
  if (titre) {
    page.blocs.push({ gares: [{ texte, nom: normaliserEspaces(titre[1]), prix: [] }] });
    page.derniereLigneIgnoree = false;
    return;
  }
  const bloc = page.blocs[page.blocs.length - 1];
  if (!bloc) {
    ignorerLigneSanef(page, texte);
    return;
  }
  if (CONTINUATION_SANEF.test(texte)) {
    rattacherContinuationSanef(page, bloc, texte);
    return;
  }
  const gare = lireLigneGareSanef(ligne);
  if (gare) {
    bloc.gares.push(gare);
    page.derniereLigneIgnoree = false;
  } else {
    ignorerLigneSanef(page, texte);
  }
}

function ignorerLigneSanef(page: PageSanef, texte: string): void {
  page.ignorees.push(texte);
  page.derniereLigneIgnoree = true;
}

/** La ligne « (péage de ... ) » complète la ligne précédente : la gare, ou la ligne ignorée. */
function rattacherContinuationSanef(page: PageSanef, bloc: BlocSanef, texte: string): void {
  if (page.derniereLigneIgnoree) {
    page.ignorees[page.ignorees.length - 1] += ` ${texte}`;
    return;
  }
  const precedente = bloc.gares[bloc.gares.length - 1];
  precedente.nom = `${precedente.nom} ${texte}`;
}

/** Découpe le texte en pages (une par classe) puis en blocs de gares. */
function decouperPagesSanef(texte: string): PageSanef[] {
  const pages: PageSanef[] = [];
  for (const ligne of decouperLignes(texte)) {
    const entete = ENTETE_PAGE_SANEF.exec(ligne);
    if (entete) {
      pages.push({ classe: Number(entete[1]), blocs: [], ignorees: [], derniereLigneIgnoree: false });
    } else if (pages.length > 0) {
      ajouterLignePageSanef(pages[pages.length - 1], ligne);
    }
  }
  return pages;
}

function cleCouple(entree: string, sortie: string): string {
  return `${entree}${SEPARATEUR_CLE_SANEF}${sortie}`;
}

function enregistrerLigneCompleteSanef(prix: Map<string, number>, bloc: BlocSanef, gare: LigneGareSanef): void {
  gare.prix.forEach((valeur, colonne) => {
    prix.set(cleCouple(bloc.gares[colonne].nom, gare.nom), valeur);
  });
}

/**
 * Ligne à cases vides (moins de k prix) du bloc PARIS / NOISY-LE-GRAND : seule la première
 * colonne, la gare de titre du bloc, est lue, et seulement si son prix est le plus élevé de la ligne. Dans la brochure, les cases
 * vides sont des gares confondues avec la gare de titre ou sans liaison : la colonne 0 n'est
 * jamais décalée, contrairement aux suivantes, qu'on ne lit pas.
 */
function enregistrerPremiereColonneSanef(prix: Map<string, number>, bloc: BlocSanef, gare: LigneGareSanef): void {
  if (!bloc.gares[0].nom.startsWith(PREFIXE_BLOC_PREMIER_PRIX_SANEF)) return;
  if (gare.prix.length === 0 || gare.prix[0] < Math.max(...gare.prix)) return;
  prix.set(cleCouple(bloc.gares[0].nom, gare.nom), gare.prix[0]);
}

/** Prix lus pour une classe (couple -> prix) et lignes de gare qui n'ont pas k prix. */
function lirePrixPageSanef(page: PageSanef): { prix: Map<string, number>; ignorees: string[] } {
  const prix = new Map<string, number>();
  const ignorees: string[] = [];
  for (const bloc of page.blocs) {
    bloc.gares.forEach((gare, rang) => {
      if (rang === 0) return;
      if (gare.prix.length === rang) {
        enregistrerLigneCompleteSanef(prix, bloc, gare);
        return;
      }
      ignorees.push(gare.texte);
      if (gare.prix.length < rang) enregistrerPremiereColonneSanef(prix, bloc, gare);
    });
  }
  return { prix, ignorees };
}

function verifierClassesSanef(pages: PageSanef[]): void {
  const classes = pages.map((page) => page.classe).join(', ');
  const attendues = Array.from({ length: NOMBRE_CLASSES }, (_, i) => PREMIERE_CLASSE + i).join(', ');
  if (classes !== attendues) {
    throw new Error(
      `Sanef : pages de classe lues « ${classes || 'aucune'} », attendu « ${attendues} ». ` +
        'Le texte est probablement tronqué : régénérez-le avec pdftotext -layout.',
    );
  }
}

function assemblerTarifsSanef(prixParClasse: Map<string, number>[]): TarifGare[] {
  const tarifs: TarifGare[] = [];
  for (const [cle, premierPrix] of prixParClasse[0]) {
    const valeurs = [premierPrix, ...prixParClasse.slice(1).map((prix) => prix.get(cle))];
    if (valeurs.some((valeur) => valeur === undefined)) continue;
    const [entree, sortie] = cle.split(SEPARATEUR_CLE_SANEF);
    tarifs.push({
      reseau: 'SANEF',
      entree,
      sortie,
      distanceKm: null,
      ...prixDepuisTableau(valeurs as number[]),
    });
  }
  return tarifs;
}

/**
 * Lit la grille Sanef. Un couple n'est produit que s'il est lu dans les 5 classes ; toute
 * ligne qui n'a pas exactement k prix (case vide, barrières de système ouvert, ...) est
 * rangée dans `lignesIgnorees` sans être devinée.
 */
export function lireGrilleSanef(texte: string): { tarifs: TarifGare[]; lignesIgnorees: string[] } {
  const pages = decouperPagesSanef(texte);
  verifierClassesSanef(pages);
  const lectures = pages.map(lirePrixPageSanef);
  return {
    tarifs: assemblerTarifsSanef(lectures.map((lecture) => lecture.prix)),
    lignesIgnorees: pages.flatMap((page, indice) => [...page.ignorees, ...lectures[indice].ignorees]),
  };
}

// ---------------------------------------------------------------------------
// Recherche
// ---------------------------------------------------------------------------

const SEPARATEURS_MOTS = /[^\p{L}\p{N}]+/u;

function motsMinuscules(libelle: string): string[] {
  return libelle.toLowerCase().split(SEPARATEURS_MOTS).filter((mot) => mot !== '');
}

function longueurPrefixeCommun(a: string, b: string): number {
  let longueur = 0;
  while (longueur < a.length && longueur < b.length && a[longueur] === b[longueur]) longueur += 1;
  return longueur;
}

/** Meilleur préfixe commun entre le premier mot du libellé cherché et un mot du candidat. */
function proximiteLibelle(premierMot: string, candidat: string): number {
  return Math.max(0, ...motsMinuscules(candidat).map((mot) => longueurPrefixeCommun(premierMot, mot)));
}

/** Libellés dont un mot commence comme le premier mot du libellé cherché, les plus proches d'abord. */
function libellesProches(libelle: string, candidats: string[]): string[] {
  const [premierMot] = motsMinuscules(libelle);
  if (premierMot === undefined) return [];
  const notes = Array.from(new Set(candidats))
    .map((candidat) => ({ candidat, note: proximiteLibelle(premierMot, candidat) }))
    .filter(({ note }) => note >= Math.min(LONGUEUR_DEBUT_MOT, premierMot.length));
  notes.sort((a, b) => b.note - a.note || a.candidat.localeCompare(b.candidat));
  return notes.slice(0, NOMBRE_SUGGESTIONS).map(({ candidat }) => candidat);
}

function formaterSuggestions(suggestions: string[]): string {
  return suggestions.length > 0 ? ` Libellés proches : ${suggestions.join(' ; ')}.` : ' Aucun libellé proche trouvé.';
}

/** Tarif entre deux gares d'un réseau, dans un sens ou dans l'autre (le sens direct prime). */
export function trouverTarifGare(
  tables: TablesTarifs,
  reseau: 'APRR' | 'AREA' | 'SANEF',
  entree: string,
  sortie: string,
): TarifGare {
  const depart = normaliserEspaces(entree);
  const arrivee = normaliserEspaces(sortie);
  const gares = tables.gares.filter((tarif) => tarif.reseau === reseau);
  const direct = gares.find((tarif) => tarif.entree === depart && tarif.sortie === arrivee);
  if (direct) return direct;
  const inverse = gares.find((tarif) => tarif.entree === arrivee && tarif.sortie === depart);
  if (inverse) return inverse;
  const libelles = Array.from(new Set(gares.flatMap((tarif) => [tarif.entree, tarif.sortie])));
  const manquants = [depart, arrivee].filter((libelle) => !libelles.includes(libelle));
  const suggestions = manquants.flatMap((libelle) => libellesProches(libelle, libelles));
  throw new Error(
    `${reseau} : aucun tarif pour le couple « ${depart} » → « ${arrivee} » (ni dans le sens inverse).` +
      formaterSuggestions(Array.from(new Set(suggestions)).slice(0, NOMBRE_SUGGESTIONS)),
  );
}

/** Liaison VINCI par libellé exact (espaces normalisés). */
export function trouverLiaisonVinci(tables: TablesTarifs, libelle: string): LiaisonVinci {
  const recherche = normaliserEspaces(libelle);
  const trouvee = tables.liaisonsVinci.find((liaison) => liaison.libelle === recherche);
  if (trouvee) return trouvee;
  const suggestions = libellesProches(
    recherche,
    tables.liaisonsVinci.map((liaison) => liaison.libelle),
  );
  throw new Error(`VINCI : aucune liaison « ${recherche} ».` + formaterSuggestions(suggestions));
}


// ---------------------------------------------------------------------------
// Portiques SAPN (A13, A14) : fichier JSON transcrit à la main
// ---------------------------------------------------------------------------

const CLES_CLASSES_SAPN = ['classe1', 'classe2', 'classe3', 'classe4', 'classe5'] as const;
const AUTOROUTES_SAPN: readonly string[] = ['A13', 'A14'];
const CLES_TARIF_REDUIT_SAPN = ['tarifReduitClasse1', 'tarifReduitClasse5'] as const;

function sapnEstObjet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur);
}

function sapnTexteObligatoire(objet: Record<string, unknown>, cle: string, contexte: string): string {
  const valeur = objet[cle];
  if (typeof valeur !== 'string' || valeur.trim() === '') {
    throw new Error(`Portiques SAPN : ${contexte} doit avoir un champ « ${cle} » (texte non vide).`);
  }
  return valeur;
}

function sapnPrixPositif(objet: Record<string, unknown>, cle: string, contexte: string): number {
  const valeur = objet[cle];
  if (typeof valeur !== 'number' || !Number.isFinite(valeur) || valeur <= 0) {
    throw new Error(`Portiques SAPN : ${contexte} doit avoir un prix « ${cle} » numérique supérieur à 0 (reçu : ${JSON.stringify(valeur)}).`);
  }
  return valeur;
}

function sapnLirePortique(brut: unknown, position: number): PortiqueSapn {
  const contexte = `portique n° ${position + 1}`;
  if (!sapnEstObjet(brut)) throw new Error(`Portiques SAPN : ${contexte} n'est pas un objet.`);
  const id = sapnTexteObligatoire(brut, 'id', contexte);
  const contexteId = `portique « ${id} »`;
  const autoroute = sapnTexteObligatoire(brut, 'autoroute', contexteId);
  if (!AUTOROUTES_SAPN.includes(autoroute)) {
    throw new Error(`Portiques SAPN : ${contexteId} a une autoroute « ${autoroute} » ; attendu A13 ou A14.`);
  }
  const portique: PortiqueSapn = {
    id,
    nom: sapnTexteObligatoire(brut, 'nom', contexteId),
    autoroute: autoroute as 'A13' | 'A14',
    ...prixDepuisTableau(CLES_CLASSES_SAPN.map((cle) => sapnPrixPositif(brut, cle, contexteId))),
  };
  for (const cle of CLES_TARIF_REDUIT_SAPN) {
    if (brut[cle] !== undefined) portique[cle] = sapnPrixPositif(brut, cle, contexteId);
  }
  if (brut.tarifReduitHoraires !== undefined) {
    portique.tarifReduitHoraires = sapnTexteObligatoire(brut, 'tarifReduitHoraires', contexteId);
  }
  return portique;
}

/**
 * Valide le contenu de `data/sources/sapn-portiques-*.json` (déjà parsé) : champs présents,
 * prix numériques supérieurs à 0, identifiants uniques. Lève une `Error` explicite sinon.
 */
export function lirePortiquesSapn(json: unknown): PortiquesSapn {
  if (!sapnEstObjet(json)) throw new Error('Portiques SAPN : le fichier doit contenir un objet JSON.');
  const dateTarifs = sapnTexteObligatoire(json, 'dateTarifs', 'le fichier');
  const url = sapnTexteObligatoire(json, 'url', 'le fichier');
  if (!Array.isArray(json.portiques) || json.portiques.length === 0) {
    throw new Error('Portiques SAPN : le fichier doit avoir une liste « portiques » non vide.');
  }
  const portiques = json.portiques.map(sapnLirePortique);
  const identifiants = new Set<string>();
  for (const portique of portiques) {
    if (identifiants.has(portique.id)) throw new Error(`Portiques SAPN : identifiant « ${portique.id} » en double.`);
    identifiants.add(portique.id);
  }
  return { dateTarifs, url, portiques };
}
