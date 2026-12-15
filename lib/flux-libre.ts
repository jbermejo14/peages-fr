/**
 * Données de paiement du péage en flux libre (A13, A14, A79) : sites officiels, délai,
 * indemnité et gratuité temporaire de l'A14.
 */
import portiquesBruts from '../data/sources/sapn-portiques-2026-02.json';
import { lirePortiquesSapn } from './sources-tarifs';
import type { PortiquesSapn } from './sources-tarifs';

export type CodeFluxLibre = 'a13' | 'a14' | 'a79';

export interface PaiementFluxLibre {
  exploitant: string;
  /** Site officiel où payer. */
  urlPaiement: string;
  /** Page d'aide officielle. */
  urlAide: string;
  delaiHeures: number;
  indemniteEuros: number;
  autresMoyens: string[];
}

const DELAI_PAIEMENT_HEURES = 72;
const INDEMNITE_EUROS = 90;

const PAIEMENT_SANEF: PaiementFluxLibre = {
  exploitant: 'Sanef / SAPN',
  urlPaiement: 'https://www.sanef.com/',
  urlAide: 'https://www.autoroutes.sanef.com/fr/assistance/flux-libre/comment-payer-flux-libre',
  delaiHeures: DELAI_PAIEMENT_HEURES,
  indemniteEuros: INDEMNITE_EUROS,
  autresMoyens: [
    'En espèces ou par carte chez un buraliste du réseau Nirio, sous 72 h',
    'Paiement automatique avec un compte client Sanef (plaque + carte bancaire)',
    'Badge télépéage : rien à faire',
  ],
};

export const PAIEMENT_FLUX_LIBRE: Record<CodeFluxLibre, PaiementFluxLibre> = {
  a13: PAIEMENT_SANEF,
  a14: PAIEMENT_SANEF,
  a79: {
    exploitant: 'ALIAE (groupe Eiffage)',
    urlPaiement: 'https://paiement.aliae.com/fr/',
    urlAide: 'https://www.aliae.com/solutions-de-paiement',
    delaiHeures: DELAI_PAIEMENT_HEURES,
    indemniteEuros: INDEMNITE_EUROS,
    autresMoyens: ['Badge télépéage : rien à faire', 'Compte client ALIAE avec paiement automatique'],
  },
};

/** Gratuité de l'A14 (péage de Montesson) pendant les travaux du tunnel de Saint-Cloud. */
export const GRATUITE_A14 = {
  debut: '2026-11-16',
  finSensUnique: '2027-06-30',
  debutDeuxSens: '2027-07-01',
  fin: '2027-08-31',
  texte:
    'Travaux du tunnel de Saint-Cloud : l’A14 (péage de Montesson) est gratuite du lundi au vendredi (hors jours fériés) pour les voitures, utilitaires légers et motos, dans le sens Paris → province jusqu’en juin 2027, puis dans les deux sens en juillet et août 2027.',
  url: 'https://www.autoroutes.sanef.com/fr/assistance/A14gratuite/modalites-generales',
} as const;

const FORMAT_JOUR_PARIS = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' });

/** Vrai entre le début et la fin de la gratuité de l'A14, bornes incluses (jour calendaire à Paris). */
export function gratuiteA14Active(date: Date): boolean {
  const jour = FORMAT_JOUR_PARIS.format(date);
  return jour >= GRATUITE_A14.debut && jour <= GRATUITE_A14.fin;
}

/** Code d'autoroute (`a13`) → entrée de paiement, ou undefined si l'autoroute n'est pas en flux libre connu. */
export function paiementFluxLibrePour(code: string): CodeFluxLibre | undefined {
  return Object.hasOwn(PAIEMENT_FLUX_LIBRE, code) ? (code as CodeFluxLibre) : undefined;
}

const PORTIQUES_SAPN: PortiquesSapn = lirePortiquesSapn(portiquesBruts);

/** Portiques SAPN (A13, A14) du fichier versionné `data/sources/sapn-portiques-2026-02.json`, validé à l'import. */
export function getPortiquesSapn(): PortiquesSapn {
  return PORTIQUES_SAPN;
}
