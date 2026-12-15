import {
  DATE_TARIFS,
  distanceBetween,
  estimerCarburantL,
  estimerDistanceRoutiereKm,
  estimerDureeAutorouteMinutes,
  estimerDureeSansPeageMinutes,
} from './peages';
import type { SegmentTrajet, SourceTarifs, Trajet, Ville } from './peages';
import { trouverLiaisonVinci, trouverTarifGare } from './sources-tarifs';
import type { PrixClasses, Reseau, TablesTarifs } from './sources-tarifs';

/** Tronçon d'un itinéraire : couple de gares d'un réseau, ou liaison VINCI publiée. */
export type Segment =
  | { reseau: 'APRR' | 'AREA' | 'SANEF'; entree: string; sortie: string }
  | { reseau: 'VINCI'; liaison: string }
  /** Portiques de flux libre SAPN (A13, A14), par identifiant du fichier de la source. */
  | { reseau: 'SAPN'; portiques: string[] };

/** Prix saisis pour un trajet qu'aucune grille officielle intégrée ne couvre. */
export interface EstimationItineraire {
  peageClasse1: number;
  peageClasse2: number;
  peageClasse5: number;
  /** Raison pour laquelle le trajet n'a pas de tarif officiel (affichée au public). */
  motif: string;
  /** Concessionnaires affichés, faute de segments dont les déduire. */
  concessionnaires?: string[];
  /** Gares affichées, faute de segments dont les déduire. */
  garesPeage?: string[];
}

/** Définition d'un trajet (`data/itineraires.json`) : seule source des choix de gares. */
export interface Itineraire {
  /** `${departId}-${arriveeId}` */
  id: string;
  departId: string;
  arriveeId: string;
  autoroutes: string[];
  /** Vide seulement si `estimation` ou `sansPeage` est fourni. */
  segments: Segment[];
  estimation?: EstimationItineraire;
  /** Trajet entièrement sur routes non concédées : prix 0, exclusif avec `segments` et `estimation`. */
  sansPeage?: { motif: string };
  noteSegments?: string;
  fluxLibre?: boolean;
  fluxLibreDetails?: string;
  itineraireSansPeage?: string;
  resume?: string;
}

interface InfosReseau {
  concessionnaire: string;
  document: string;
  url: string;
}

const INFOS_RESEAUX: Record<Reseau, InfosReseau> = {
  APRR: {
    concessionnaire: 'APRR',
    document: 'Tarifs autoroutes APRR (data.gouv.fr, Licence Ouverte 2.0)',
    url: 'https://www.data.gouv.fr/datasets/tarifs-autoroutes-aprr',
  },
  AREA: {
    concessionnaire: 'AREA',
    document: 'Tarifs autoroutes AREA (jeu « Tarifs autoroutes APRR », data.gouv.fr, Licence Ouverte 2.0)',
    url: 'https://www.data.gouv.fr/datasets/tarifs-autoroutes-aprr',
  },
  VINCI: {
    concessionnaire: 'VINCI Autoroutes',
    document: 'Tarifs des principales liaisons VINCI Autoroutes 2026',
    url: 'https://www.vinci-autoroutes.com/fr/tarifs-principales-liaisons',
  },
  SANEF: {
    concessionnaire: 'Sanef',
    document: 'Brochure « Tarifs de péage 2026 » Sanef',
    url: 'https://www.autoroutes.sanef.com/fr/grilles-tarifs-de-peage',
  },
  SAPN: {
    concessionnaire: 'SAPN (groupe Sanef)',
    document: 'Tarifs des péages en flux libre A13/A14 (Sanef, au 1er février 2026)',
    url: 'https://www.autoroutes.sanef.com/fr/mon-voyage/peage-autoroute-a13',
  },
};

const ITINERAIRE_SANS_PEAGE_PAR_DEFAUT = 'Itinéraire par routes nationales et départementales (à vérifier sur votre GPS)';
const DATE_TARIFS_LIBELLE = '1er février 2026';
const SEPARATEUR_LIBELLE_SEGMENT = ' → ';
const SUFFIXE_NUMERO_GARE = /\s+N°[\d.]+$/;
const FACTEUR_DEUX_DECIMALES = 100;
const DECIMALES_CARBURANT = 1;

interface SegmentResolu {
  reseau: Reseau;
  libelle: string;
  gares: string[];
  prix: PrixClasses;
  distanceKm: number | null;
}

/** Arrondi à 2 décimales : centimes pour les prix, centièmes de km pour les distances. */
function arrondirDeuxDecimales(valeur: number): number {
  return Math.round(valeur * FACTEUR_DEUX_DECIMALES) / FACTEUR_DEUX_DECIMALES;
}

/** Libellé de gare destiné à l'affichage : sans le suffixe `N°xx` de la grille Sanef. */
function libelleGareLisible(libelle: string): string {
  return libelle.replace(SUFFIXE_NUMERO_GARE, '');
}

function extrairePrix(source: PrixClasses): PrixClasses {
  const { classe1, classe2, classe3, classe4, classe5 } = source;
  return { classe1, classe2, classe3, classe4, classe5 };
}

const CLES_CLASSES: (keyof PrixClasses)[] = ['classe1', 'classe2', 'classe3', 'classe4', 'classe5'];

/** Somme, classe par classe, des portiques SAPN demandés ; id inconnu → `Error`. */
function resoudreSegmentSapn(portiques: string[], tables: TablesTarifs): SegmentResolu {
  const trouves = portiques.map((id) => {
    const portique = tables.portiquesSapn.portiques.find((candidat) => candidat.id === id);
    if (!portique) {
      const connus = tables.portiquesSapn.portiques.map((candidat) => candidat.id).join(', ');
      throw new Error(`Portique SAPN « ${id} » introuvable. Identifiants connus : ${connus}.`);
    }
    return portique;
  });
  const prix = { classe1: 0, classe2: 0, classe3: 0, classe4: 0, classe5: 0 };
  for (const cle of CLES_CLASSES) {
    prix[cle] = arrondirDeuxDecimales(trouves.reduce((somme, portique) => somme + portique[cle], 0));
  }
  const noms = trouves.map((portique) => portique.nom);
  return { reseau: 'SAPN', libelle: noms.join(' + '), gares: noms, prix, distanceKm: null };
}

function resoudreSegment(segment: Segment, tables: TablesTarifs): SegmentResolu {
  if (segment.reseau === 'SAPN') return resoudreSegmentSapn(segment.portiques, tables);
  if (segment.reseau === 'VINCI') {
    const liaison = trouverLiaisonVinci(tables, segment.liaison);
    return {
      reseau: 'VINCI',
      libelle: liaison.libelle,
      gares: [liaison.libelle],
      prix: extrairePrix(liaison),
      distanceKm: null,
    };
  }
  const tarif = trouverTarifGare(tables, segment.reseau, segment.entree, segment.sortie);
  // On garde le sens du trajet : la recherche peut avoir trouvé le couple dans le sens inverse.
  const entree = libelleGareLisible(segment.entree);
  const sortie = libelleGareLisible(segment.sortie);
  return {
    reseau: segment.reseau,
    libelle: `${entree}${SEPARATEUR_LIBELLE_SEGMENT}${sortie}`,
    gares: [entree, sortie],
    prix: extrairePrix(tarif),
    distanceKm: tarif.distanceKm,
  };
}

function resoudreSegments(itineraire: Itineraire, tables: TablesTarifs): SegmentResolu[] {
  return itineraire.segments.map((segment) => {
    try {
      return resoudreSegment(segment, tables);
    } catch (erreur) {
      // On ajoute l'identifiant du trajet pour retrouver la ligne fautive dans itineraires.json.
      const detail = erreur instanceof Error ? erreur.message : String(erreur);
      throw new Error(`Trajet « ${itineraire.id} » : segment introuvable. ${detail}`, { cause: erreur });
    }
  });
}

function sansDoublons<T>(valeurs: T[]): T[] {
  return [...new Set(valeurs)];
}

function sommeClasse(segments: SegmentResolu[], classe: 'classe1' | 'classe2' | 'classe5'): number {
  return arrondirDeuxDecimales(segments.reduce((somme, segment) => somme + segment.prix[classe], 0));
}

function sommeDistanceTarifaire(segments: SegmentResolu[]): number | null {
  if (segments.length === 0) return null;
  let somme = 0;
  for (const segment of segments) {
    if (segment.distanceKm === null) return null;
    somme += segment.distanceKm;
  }
  return arrondirDeuxDecimales(somme);
}

function construireSources(reseaux: Reseau[]): SourceTarifs[] {
  return sansDoublons(reseaux).map((reseau) => ({
    reseau,
    document: INFOS_RESEAUX[reseau].document,
    url: INFOS_RESEAUX[reseau].url,
    dateTarifs: DATE_TARIFS,
  }));
}

function construireSegmentsAffiches(segments: SegmentResolu[]): SegmentTrajet[] {
  return segments.map((segment) => ({
    reseau: segment.reseau,
    libelle: segment.libelle,
    classe1: segment.prix.classe1,
    distanceKm: segment.distanceKm,
  }));
}

function construireResume(itineraire: Itineraire, depart: Ville, arrivee: Ville, concessionnaires: string[]): string {
  if (itineraire.resume !== undefined) return itineraire.resume;
  if (itineraire.sansPeage) {
    return `Trajet de ${depart.nom} à ${arrivee.nom} sans péage : ${itineraire.sansPeage.motif}.`;
  }
  const mentionTarifs = itineraire.estimation
    ? 'Tarifs estimés.'
    : `Tarifs officiels au ${DATE_TARIFS_LIBELLE}.`;
  return (
    `Trajet de ${depart.nom} à ${arrivee.nom} par ${itineraire.autoroutes.join(', ')}, ` +
    `réseau ${concessionnaires.join(', ')}. ${mentionTarifs}`
  );
}

function verifierVillesEtId(
  itineraire: Itineraire,
  villes: Map<string, Ville>
): { depart: Ville; arrivee: Ville } {
  const depart = villes.get(itineraire.departId);
  const arrivee = villes.get(itineraire.arriveeId);
  if (!depart) throw new Error(`Trajet « ${itineraire.id} » : ville de départ inconnue « ${itineraire.departId} » (data/villes.json).`);
  if (!arrivee) throw new Error(`Trajet « ${itineraire.id} » : ville d'arrivée inconnue « ${itineraire.arriveeId} » (data/villes.json).`);
  const idAttendu = `${itineraire.departId}-${itineraire.arriveeId}`;
  if (itineraire.id !== idAttendu) {
    throw new Error(`Trajet « ${itineraire.id} » : l'identifiant doit valoir « ${idAttendu} » (departId-arriveeId).`);
  }
  return { depart, arrivee };
}

/** Un trajet est défini par exactement un mode de tarification : segments, estimation ou sansPeage. */
function verifierModeTarification(itineraire: Itineraire): void {
  const modes = [itineraire.segments.length > 0, itineraire.estimation !== undefined, itineraire.sansPeage !== undefined];
  const nombreModes = modes.filter(Boolean).length;
  if (nombreModes === 0) {
    throw new Error(`Trajet « ${itineraire.id} » : aucun segment et aucune estimation. Ajoutez des segments, un bloc « estimation » ou un bloc « sansPeage ».`);
  }
  if (nombreModes > 1) {
    throw new Error(`Trajet « ${itineraire.id} » : segments, estimation et sansPeage sont exclusifs. Ne gardez qu'un seul des trois.`);
  }
}

function verifierItineraire(
  itineraire: Itineraire,
  villes: Map<string, Ville>
): { depart: Ville; arrivee: Ville } {
  const extremites = verifierVillesEtId(itineraire, villes);
  verifierModeTarification(itineraire);
  return extremites;
}

interface PrixTrajet {
  peageClasse1: number;
  peageClasse2: number;
  peageClasse5: number;
}

function prixDuTrajet(itineraire: Itineraire, segments: SegmentResolu[]): PrixTrajet {
  if (itineraire.sansPeage) return { peageClasse1: 0, peageClasse2: 0, peageClasse5: 0 };
  const estimation = itineraire.estimation;
  if (estimation) {
    return {
      peageClasse1: estimation.peageClasse1,
      peageClasse2: estimation.peageClasse2,
      peageClasse5: estimation.peageClasse5,
    };
  }
  return {
    peageClasse1: sommeClasse(segments, 'classe1'),
    peageClasse2: sommeClasse(segments, 'classe2'),
    peageClasse5: sommeClasse(segments, 'classe5'),
  };
}

interface EstimationsDistance {
  distanceKm: number;
  dureeAutorouteMinutes: number;
  dureeSansPeageMinutes: number;
  carburantEstimeL: number;
}

/** Distance, durées et carburant estimés à partir des coordonnées des deux villes. */
function construireEstimationsDistance(depart: Ville, arrivee: Ville): EstimationsDistance {
  const distanceKm = estimerDistanceRoutiereKm(distanceBetween(depart.lat, depart.lng, arrivee.lat, arrivee.lng));
  return {
    distanceKm,
    dureeAutorouteMinutes: estimerDureeAutorouteMinutes(distanceKm),
    dureeSansPeageMinutes: estimerDureeSansPeageMinutes(distanceKm),
    carburantEstimeL: Number(estimerCarburantL(distanceKm).toFixed(DECIMALES_CARBURANT)),
  };
}

function construireTrajet(itineraire: Itineraire, tables: TablesTarifs, villes: Map<string, Ville>): Trajet {
  const { depart, arrivee } = verifierItineraire(itineraire, villes);

  const segments = resoudreSegments(itineraire, tables);
  const concessionnaires = itineraire.estimation
    ? (itineraire.estimation.concessionnaires ?? [])
    : sansDoublons(segments.map((segment) => INFOS_RESEAUX[segment.reseau].concessionnaire));
  const garesPeage = itineraire.estimation
    ? (itineraire.estimation.garesPeage ?? [])
    : segments.flatMap((segment) => segment.gares);

  const trajet: Trajet = {
    id: itineraire.id,
    departId: itineraire.departId,
    arriveeId: itineraire.arriveeId,
    departNom: depart.nom,
    arriveeNom: arrivee.nom,
    ...construireEstimationsDistance(depart, arrivee),
    ...prixDuTrajet(itineraire, segments),
    autoroutes: itineraire.autoroutes,
    concessionnaires,
    fluxLibre: itineraire.fluxLibre ?? false,
    garesPeage,
    itineraireSansPeage: itineraire.itineraireSansPeage ?? itineraire.sansPeage?.motif ?? ITINERAIRE_SANS_PEAGE_PAR_DEFAUT,
    resume: construireResume(itineraire, depart, arrivee, concessionnaires),
    tarifOfficiel: !itineraire.estimation,
    sources: construireSources(segments.map((segment) => segment.reseau)),
    segments: construireSegmentsAffiches(segments),
    distanceTarifaireKm: sommeDistanceTarifaire(segments),
  };
  if (itineraire.fluxLibreDetails !== undefined) trajet.fluxLibreDetails = itineraire.fluxLibreDetails;
  if (itineraire.estimation) trajet.motifEstimation = itineraire.estimation.motif;
  if (itineraire.noteSegments !== undefined) trajet.noteSegments = itineraire.noteSegments;
  if (itineraire.sansPeage) trajet.sansPeage = itineraire.sansPeage.motif;
  return trajet;
}

function verifierCouplesUniques(itineraires: Itineraire[]): void {
  const identifiants = new Set<string>();
  const couples = new Set<string>();
  for (const itineraire of itineraires) {
    if (identifiants.has(itineraire.id)) throw new Error(`Identifiant de trajet en double : « ${itineraire.id} ».`);
    identifiants.add(itineraire.id);
    const inverse = `${itineraire.arriveeId}-${itineraire.departId}`;
    if (couples.has(inverse)) {
      throw new Error(`Trajet « ${itineraire.id} » : le couple de villes existe déjà dans l'autre sens (« ${inverse} »).`);
    }
    couples.add(`${itineraire.departId}-${itineraire.arriveeId}`);
  }
}

function comparerParId(a: Trajet, b: Trajet): number {
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/**
 * Calcule les trajets du site à partir des définitions d'itinéraires et des grilles
 * officielles. Fonction pure ; lève une `Error` explicite à la moindre incohérence
 * (ville inconnue, id incohérent ou en double, couple en double, segment introuvable).
 * Les trajets sont renvoyés triés par `id`.
 */
export function construireTrajets(itineraires: Itineraire[], tables: TablesTarifs, villes: Ville[]): Trajet[] {
  verifierCouplesUniques(itineraires);
  const villesParId = new Map(villes.map((ville) => [ville.id, ville]));
  return itineraires
    .map((itineraire) => construireTrajet(itineraire, tables, villesParId))
    .sort(comparerParId);
}
