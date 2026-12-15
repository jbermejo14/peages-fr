// Régénère data/trajets.json à partir des grilles officielles (data/sources/) et des
// définitions d'itinéraires (data/itineraires.json). Lancé par `npm run generer:trajets`
// depuis la racine du projet. Le fichier n'est écrit que si tous les trajets se calculent.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Ville } from '../lib/peages';
import { lireCsvAprr, lireCsvArea, lireGrilleSanef, lireLiaisonsVinci, lirePortiquesSapn } from '../lib/sources-tarifs';
import type { TablesTarifs } from '../lib/sources-tarifs';
import { construireTrajets } from '../lib/trajets-officiels';
import type { Itineraire } from '../lib/trajets-officiels';

const DOSSIER_DONNEES = 'data';
const DOSSIER_SOURCES = join(DOSSIER_DONNEES, 'sources');
const FICHIER_ITINERAIRES = join(DOSSIER_DONNEES, 'itineraires.json');
const FICHIER_VILLES = join(DOSSIER_DONNEES, 'villes.json');
const FICHIER_TRAJETS = join(DOSSIER_DONNEES, 'trajets.json');
const INDENTATION_JSON = 2;
const SUFFIXE_TEMPORAIRE = '.tmp';

function lireTexte(chemin: string): string {
  return readFileSync(chemin, 'utf8');
}

function lireJson<T>(chemin: string): T {
  return JSON.parse(lireTexte(chemin)) as T;
}

function chargerTables(): TablesTarifs {
  const sanef = lireGrilleSanef(lireTexte(join(DOSSIER_SOURCES, 'sanef-2026-02.txt')));
  const gares = [
    ...lireCsvAprr(lireTexte(join(DOSSIER_SOURCES, 'aprr-2026-02.csv'))),
    ...lireCsvArea(lireTexte(join(DOSSIER_SOURCES, 'area-2026-02.csv'))),
    ...sanef.tarifs,
  ];
  const liaisonsVinci = lireLiaisonsVinci(lireTexte(join(DOSSIER_SOURCES, 'vinci-liaisons-2026-02.txt')));
  const portiquesSapn = lirePortiquesSapn(lireJson<unknown>(join(DOSSIER_SOURCES, 'sapn-portiques-2026-02.json')));
  return { gares, liaisonsVinci, portiquesSapn };
}

function main(): void {
  const itineraires = lireJson<Itineraire[]>(FICHIER_ITINERAIRES);
  const villes = lireJson<Ville[]>(FICHIER_VILLES);
  const trajets = construireTrajets(itineraires, chargerTables(), villes);
  writeFileSync(FICHIER_TRAJETS, `${JSON.stringify(trajets, null, INDENTATION_JSON)}\n`, 'utf8');
  console.log(`${trajets.length} trajets écrits dans ${FICHIER_TRAJETS}.`);
}

main();
