import villesData from '../data/villes.json';
import autoroutesData from '../data/autoroutes.json';
import trajetsData from '../data/trajets.json';
import type { Reseau } from './sources-tarifs';

export type VehicleClass = 'classe1' | 'classe2' | 'classe5';

/** Date d'application des grilles officielles intégrées (1er février 2026). */
export const DATE_TARIFS = '2026-02-01';

// Constantes d'estimation partagées par calculateToll et la génération des trajets.
/** Rapport entre distance routière et distance à vol d'oiseau en France. */
export const COEFFICIENT_DISTANCE_ROUTIERE = 1.25;
/** Vitesse moyenne sur autoroute, pauses comprises (km/h). */
export const VITESSE_AUTOROUTE_KMH = 110;
/** Vitesse moyenne sur le réseau secondaire gratuit (km/h). */
export const VITESSE_SANS_PEAGE_KMH = 68;
/** Consommation moyenne estimée (litres pour 100 km). */
export const CONSOMMATION_L_PAR_100_KM = 6.8;
/** Prix moyen indicatif du carburant en France (€/L). */
export const PRIX_CARBURANT_EUR_PAR_LITRE = 1.78;
/** Tarif kilométrique moyen utilisé pour estimer un péage sans grille officielle (€/km, par classe). */
export const TARIF_ESTIME_EUR_PAR_KM: Record<VehicleClass, number> = {
  classe1: 0.088,
  classe2: 0.137,
  classe5: 0.054
};
/** Libellés lisibles des classes de véhicule. */
export const LIBELLE_CLASSE: Record<VehicleClass, string> = {
  classe1: 'Classe 1',
  classe2: 'Classe 2',
  classe5: 'Classe 5'
};
const MINUTES_PAR_HEURE = 60;
const POURCENT = 100;

export interface Ville {
  id: string;
  nom: string;
  departement: string;
  region: string;
  lat: number;
  lng: number;
}

export interface Autoroute {
  code: string;
  nom: string;
  villes: string;
  longueurKm: number;
  concessionnaire: string;
  systemePeage: string;
  tarifMoyenClasse1: number;
  fluxLibre: boolean;
  description: string;
  descriptionSeo: string;
}

/** Source officielle des tarifs d'un trajet (un document par réseau). */
export interface SourceTarifs {
  reseau: Reseau;
  document: string;
  url: string;
  dateTarifs: typeof DATE_TARIFS;
}

/** Détail d'un tronçon tarifé du trajet. */
export interface SegmentTrajet {
  reseau: Reseau;
  libelle: string;
  classe1: number;
  distanceKm: number | null;
}

export interface Trajet {
  id: string;
  departId: string;
  arriveeId: string;
  departNom: string;
  arriveeNom: string;
  distanceKm: number;
  dureeAutorouteMinutes: number;
  dureeSansPeageMinutes: number;
  peageClasse1: number;
  peageClasse2: number;
  peageClasse5: number;
  autoroutes: string[];
  concessionnaires: string[];
  fluxLibre: boolean;
  fluxLibreDetails?: string;
  garesPeage: string[];
  itineraireSansPeage: string;
  carburantEstimeL: number;
  resume: string;
  /** Faux si le prix est une estimation (pas de grille officielle disponible). */
  tarifOfficiel: boolean;
  /** Motif de l'estimation ; présent seulement si `tarifOfficiel` est faux. */
  motifEstimation?: string;
  sources: SourceTarifs[];
  segments: SegmentTrajet[];
  /** Somme des distances tarifaires officielles, ou null si un segment n'en a pas. */
  distanceTarifaireKm: number | null;
  noteSegments?: string;
  /** Motif de la gratuité ; présent seulement si le trajet se fait entièrement hors péage. */
  sansPeage?: string;
}

export interface CalculationResult {
  departNom: string;
  arriveeNom: string;
  distanceKm: number;
  dureeAutorouteMinutes: number;
  dureeSansPeageMinutes: number;
  tempsGagneMinutes: number;
  peageTotal: number;
  peageUnitaire: number;
  allerRetour: boolean;
  vehicleClass: VehicleClass;
  carburantTotalLitres: number;
  coutCarburantEstime: number;
  coutTotalEstime: number;
  autoroutes: string[];
  concessionnaires: string[];
  fluxLibre: boolean;
  fluxLibreDetails?: string;
  garesPeage: string[];
  itineraireSansPeage: string;
  isDirectRoute: boolean;
  /** Id du trajet enregistré, quel que soit le sens demandé ; absent pour un couple non enregistré. */
  trajetId?: string;
  /** Faux pour un couple non enregistré (estimation au km) ou un trajet enregistré sans grille officielle. */
  tarifOfficiel: boolean;
  /** Sources officielles du trajet ; vide si le tarif est estimé. */
  sources: SourceTarifs[];
  /** Motif de l'estimation d'un trajet enregistré non officiel. */
  motifEstimation?: string;
  /** Motif de la gratuité d'un trajet enregistré entièrement sans péage. */
  sansPeage?: string;
}

export function getAllVilles(): Ville[] {
  return villesData as Ville[];
}

export function getVilleById(id: string): Ville | undefined {
  return (villesData as Ville[]).find(v => v.id.toLowerCase() === id.toLowerCase());
}

export function getAllAutoroutes(): Autoroute[] {
  return autoroutesData as Autoroute[];
}

export function getAutorouteByCode(code: string): Autoroute | undefined {
  return (autoroutesData as Autoroute[]).find(a => a.code.toLowerCase() === code.toLowerCase());
}

export function getAllTrajets(): Trajet[] {
  return trajetsData as Trajet[];
}

export function getTrajetById(id: string): Trajet | undefined {
  return (trajetsData as Trajet[]).find(t => t.id.toLowerCase() === id.toLowerCase());
}

// Distance à vol d'oiseau (formule de Haversine)
export function distanceBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Rayon de la Terre en km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/** Distance routière estimée (km) à partir de la distance à vol d'oiseau. */
export function estimerDistanceRoutiereKm(volOiseauKm: number): number {
  return Math.round(volOiseauKm * COEFFICIENT_DISTANCE_ROUTIERE);
}

export function estimerDureeAutorouteMinutes(distanceKm: number): number {
  return Math.round((distanceKm / VITESSE_AUTOROUTE_KMH) * MINUTES_PAR_HEURE);
}

export function estimerDureeSansPeageMinutes(distanceKm: number): number {
  return Math.round((distanceKm / VITESSE_SANS_PEAGE_KMH) * MINUTES_PAR_HEURE);
}

/** Carburant estimé en litres, non arrondi. */
export function estimerCarburantL(distanceKm: number): number {
  return (distanceKm * CONSOMMATION_L_PAR_100_KM) / POURCENT;
}

export function calculateToll(
  departId: string,
  arriveeId: string,
  vehicleClass: VehicleClass = 'classe1',
  allerRetour: boolean = false
): CalculationResult | null {
  const villeDepart = getVilleById(departId);
  const villeArrivee = getVilleById(arriveeId);

  if (!villeDepart || !villeArrivee) return null;
  if (departId === arriveeId) return null;

  // 1. Chercher dans les trajets directs pré-enregistrés
  const allTrajets = getAllTrajets();
  let direct = allTrajets.find(
    t => t.departId === departId && t.arriveeId === arriveeId
  );

  let isInverse = false;
  if (!direct) {
    direct = allTrajets.find(
      t => t.departId === arriveeId && t.arriveeId === departId
    );
    if (direct) isInverse = true;
  }

  const multiplier = allerRetour ? 2 : 1;
  const prixCarburantLitre = PRIX_CARBURANT_EUR_PAR_LITRE;

  if (direct) {
    let peageUnitaire = direct.peageClasse1;
    if (vehicleClass === 'classe2') peageUnitaire = direct.peageClasse2;
    if (vehicleClass === 'classe5') peageUnitaire = direct.peageClasse5;

    const peageTotal = Number((peageUnitaire * multiplier).toFixed(2));
    const carburantLitres = Number((direct.carburantEstimeL * multiplier).toFixed(1));
    const coutCarburant = Number((carburantLitres * prixCarburantLitre).toFixed(2));

    return {
      departNom: isInverse ? direct.arriveeNom : direct.departNom,
      arriveeNom: isInverse ? direct.departNom : direct.arriveeNom,
      distanceKm: direct.distanceKm,
      dureeAutorouteMinutes: direct.dureeAutorouteMinutes,
      dureeSansPeageMinutes: direct.dureeSansPeageMinutes,
      tempsGagneMinutes: direct.dureeSansPeageMinutes - direct.dureeAutorouteMinutes,
      peageTotal,
      peageUnitaire,
      allerRetour,
      vehicleClass,
      carburantTotalLitres: carburantLitres,
      coutCarburantEstime: coutCarburant,
      coutTotalEstime: Number((peageTotal + coutCarburant).toFixed(2)),
      autoroutes: direct.autoroutes,
      concessionnaires: direct.concessionnaires,
      fluxLibre: direct.fluxLibre,
      fluxLibreDetails: direct.fluxLibreDetails,
      garesPeage: direct.garesPeage,
      itineraireSansPeage: direct.itineraireSansPeage,
      isDirectRoute: true,
      trajetId: direct.id,
      tarifOfficiel: direct.tarifOfficiel,
      sources: direct.sources,
      motifEstimation: direct.motifEstimation,
      sansPeage: direct.sansPeage
    };
  }

  // 2. Trajet non pré-enregistré : estimation basée sur coordonnées GPS
  const volOiseau = distanceBetween(
    villeDepart.lat,
    villeDepart.lng,
    villeArrivee.lat,
    villeArrivee.lng
  );

  const distanceKm = estimerDistanceRoutiereKm(volOiseau);
  const dureeAutorouteMinutes = estimerDureeAutorouteMinutes(distanceKm);
  const dureeSansPeageMinutes = estimerDureeSansPeageMinutes(distanceKm);

  const tarifAuKm = TARIF_ESTIME_EUR_PAR_KM[vehicleClass];

  const peageUnitaire = Number((distanceKm * tarifAuKm).toFixed(2));
  const peageTotal = Number((peageUnitaire * multiplier).toFixed(2));

  const carburantLitres = Number((estimerCarburantL(distanceKm) * multiplier).toFixed(1));
  const coutCarburant = Number((carburantLitres * prixCarburantLitre).toFixed(2));

  return {
    departNom: villeDepart.nom,
    arriveeNom: villeArrivee.nom,
    distanceKm,
    dureeAutorouteMinutes,
    dureeSansPeageMinutes,
    tempsGagneMinutes: dureeSansPeageMinutes - dureeAutorouteMinutes,
    peageTotal,
    peageUnitaire,
    allerRetour,
    vehicleClass,
    carburantTotalLitres: carburantLitres,
    coutCarburantEstime: coutCarburant,
    coutTotalEstime: Number((peageTotal + coutCarburant).toFixed(2)),
    autoroutes: ['Réseau autoroutier concédé'],
    concessionnaires: ['Sociétés concessionnaires autoroutières'],
    fluxLibre: false,
    garesPeage: ['Barrières de péage du trajet'],
    itineraireSansPeage: 'Réseau de routes nationales et départementales gratuites',
    isDirectRoute: false,
    tarifOfficiel: false,
    sources: []
  };
}

export function formatDurationHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m.toString().padStart(2, '0')} min`;
}

export function formatPrice(val: number): string {
  return val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

/** Libellé affiché à la place du prix pour un trajet entièrement sans péage. */
export const LIBELLE_GRATUIT = 'Gratuit';

/** Vrai si le trajet (ou le résultat du calculateur) se fait entièrement sans péage. */
export function estSansPeage(source: { sansPeage?: string }): boolean {
  return source.sansPeage !== undefined;
}

/** Prix du péage à afficher : « Gratuit » pour un trajet sans péage, le montant sinon. */
export function formatPeage(val: number, source: { sansPeage?: string }): string {
  return estSansPeage(source) ? LIBELLE_GRATUIT : formatPrice(val);
}
