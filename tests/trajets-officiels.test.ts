import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATE_TARIFS, getAllVilles } from '../lib/peages';
import type { Trajet, Ville } from '../lib/peages';
import { lireCsvAprr, lireCsvArea, lireGrilleSanef, lireLiaisonsVinci, lirePortiquesSapn } from '../lib/sources-tarifs';
import type { TablesTarifs, TarifGare } from '../lib/sources-tarifs';
import { construireTrajets } from '../lib/trajets-officiels';
import type { Itineraire } from '../lib/trajets-officiels';

const DOSSIER_DONNEES = 'data';
const OBJECTIF_TRAJETS_OFFICIELS = 54;
const IDENTIFIANTS_HISTORIQUES = [
  'paris-lyon', 'paris-bordeaux', 'paris-marseille', 'paris-lille', 'paris-nantes', 'paris-rennes',
  'paris-strasbourg', 'paris-deauville', 'paris-caen', 'paris-tours', 'paris-clermont-ferrand',
  'paris-toulouse', 'lyon-marseille', 'lyon-montpellier', 'lyon-grenoble', 'lyon-chamonix',
  'bordeaux-toulouse', 'bordeaux-bayonne', 'toulouse-montpellier', 'toulouse-perpignan',
  'marseille-nice', 'paris-reims', 'paris-rouen', 'paris-orleans', 'lyon-geneve', 'clermont-ferrand-beziers',
];

function lireSource(nom: string): string {
  return readFileSync(join(DOSSIER_DONNEES, 'sources', nom), 'utf8');
}

function chargerTables(): TablesTarifs {
  return {
    gares: [
      ...lireCsvAprr(lireSource('aprr-2026-02.csv')),
      ...lireCsvArea(lireSource('area-2026-02.csv')),
      ...lireGrilleSanef(lireSource('sanef-2026-02.txt')).tarifs,
    ],
    liaisonsVinci: lireLiaisonsVinci(lireSource('vinci-liaisons-2026-02.txt')),
    portiquesSapn: lirePortiquesSapn(JSON.parse(lireSource('sapn-portiques-2026-02.json'))),
  };
}

const tablesReelles = chargerTables();
const itinerairesReels = JSON.parse(readFileSync(join(DOSSIER_DONNEES, 'itineraires.json'), 'utf8')) as Itineraire[];
const trajetsCalcules = construireTrajets(itinerairesReels, tablesReelles, getAllVilles());

function trajetCalcule(id: string): Trajet {
  const trajet = trajetsCalcules.find((t) => t.id === id);
  assert.ok(trajet, `trajet « ${id} » absent`);
  return trajet;
}

// Petit jeu de données en ligne pour les tests de cas limites, indépendant des vraies grilles.
const VILLES_TEST: Ville[] = [
  { id: 'aa', nom: 'Ville A', departement: '01', region: 'Région', lat: 48, lng: 2 },
  { id: 'bb', nom: 'Ville B', departement: '02', region: 'Région', lat: 49, lng: 3 },
];
const GARE_TEST: TarifGare = {
  reseau: 'APRR', entree: 'GARE UN', sortie: 'GARE DEUX', distanceKm: 10.5,
  classe1: 1.1, classe2: 2.2, classe3: 3.3, classe4: 4.4, classe5: 0.5,
};
const TABLES_TEST: TablesTarifs = {
  gares: [GARE_TEST],
  liaisonsVinci: [{ autoroutes: ['A1'], libelle: 'Ville A / Ville B', classe1: 5, classe2: 6, classe3: 7, classe4: 8, classe5: 1 }],
  portiquesSapn: { dateTarifs: '2026-02-01', url: 'https://exemple.test', portiques: [] },
};

function itineraireTest(surcharge: Partial<Itineraire> = {}): Itineraire {
  return {
    id: 'aa-bb', departId: 'aa', arriveeId: 'bb', autoroutes: ['A1'],
    segments: [{ reseau: 'APRR', entree: 'GARE UN', sortie: 'GARE DEUX' }],
    ...surcharge,
  };
}

describe('trajets calculés depuis les sources', () => {
  it('paris-lyon : classe 1 = 41,30, tarif officiel, source APRR au 2026-02-01', () => {
    const trajet = trajetCalcule('paris-lyon');
    assert.equal(trajet.peageClasse1, 41.3);
    assert.equal(trajet.peageClasse2, 64.3);
    assert.equal(trajet.peageClasse5, 24.8);
    assert.equal(trajet.tarifOfficiel, true);
    assert.equal(trajet.sources.length, 1);
    assert.equal(trajet.sources[0].reseau, 'APRR');
    assert.equal(trajet.sources[0].dateTarifs, DATE_TARIFS);
    assert.equal(DATE_TARIFS, '2026-02-01');
    assert.equal(trajet.distanceTarifaireKm, 430.28);
  });

  it('lyon-marseille : 28,10 / 45,70 / 17,00 (classes 1, 2, 5)', () => {
    const trajet = trajetCalcule('lyon-marseille');
    assert.deepEqual([trajet.peageClasse1, trajet.peageClasse2, trajet.peageClasse5], [28.1, 45.7, 17]);
    assert.equal(trajet.distanceTarifaireKm, null);
  });

  it('paris-marseille : somme APRR + VINCI, deux sources, concessionnaires dans l’ordre', () => {
    const trajet = trajetCalcule('paris-marseille');
    assert.equal(trajet.peageClasse1, 69.4);
    assert.deepEqual(trajet.concessionnaires, ['APRR', 'VINCI Autoroutes']);
    assert.deepEqual(trajet.sources.map((s) => s.reseau), ['APRR', 'VINCI']);
    assert.equal(trajet.segments.length, 2);
    assert.equal(trajet.distanceTarifaireKm, null);
    assert.ok(trajet.noteSegments);
  });

  it('paris-strasbourg : 44,70, source Sanef, libellés de gare sans numéro', () => {
    const trajet = trajetCalcule('paris-strasbourg');
    assert.equal(trajet.peageClasse1, 44.7);
    assert.deepEqual(trajet.sources.map((s) => s.reseau), ['SANEF']);
    assert.deepEqual(trajet.concessionnaires, ['Sanef']);
    for (const gare of trajet.garesPeage) assert.doesNotMatch(gare, /N°\d/);
  });

  it('paris-rouen, paris-deauville et paris-caen : tarif officiel SAPN, somme des portiques', () => {
    const attendus: [string, number, number, number][] = [
      ['paris-rouen', 7.5, 12, 4.6],
      ['paris-deauville', 13.8, 21.3, 7.9],
      // Classe 5 : 1,8 + 2,8 + 3,3 + 2,9 = 10,8.
      ['paris-caen', 18, 27.4, 10.8],
    ];
    for (const [id, classe1, classe2, classe5] of attendus) {
      const trajet = trajetCalcule(id);
      assert.equal(trajet.tarifOfficiel, true, id);
      assert.deepEqual([trajet.peageClasse1, trajet.peageClasse2, trajet.peageClasse5], [classe1, classe2, classe5], id);
      assert.deepEqual(trajet.sources.map((source) => source.reseau), ['SAPN'], id);
      assert.deepEqual(trajet.concessionnaires, ['SAPN (groupe Sanef)'], id);
      assert.equal(trajet.motifEstimation, undefined, id);
      assert.equal(trajet.distanceTarifaireKm, null, id);
      assert.equal(trajet.fluxLibre, true, id);
    }
  });

  it('un identifiant de portique SAPN inconnu lève une erreur explicite', () => {
    const itineraire = itineraireTest({ segments: [{ reseau: 'SAPN', portiques: ['inconnu'] }] });
    assert.throws(() => construireTrajets([itineraire], TABLES_TEST, VILLES_TEST), /Portique SAPN « inconnu » introuvable/);
  });

  it('paris-dijon = 22,20 ; lyon-geneve = 18,90 ; lille-calais absent', () => {
    assert.equal(trajetCalcule('paris-dijon').peageClasse1, 22.2);
    assert.equal(trajetCalcule('lyon-geneve').peageClasse1, 18.9);
    assert.equal(trajetCalcule('clermont-ferrand-beziers').tarifOfficiel, false);
    assert.ok(!trajetsCalcules.some((t) => t.id === 'lille-calais'));
  });

  it('tarif officiel : pas de motif d’estimation', () => {
    assert.equal(trajetCalcule('paris-lyon').motifEstimation, undefined);
  });

  it('les 26 trajets historiques sont tous présents', () => {
    const identifiants = new Set(trajetsCalcules.map((t) => t.id));
    for (const id of IDENTIFIANTS_HISTORIQUES) assert.ok(identifiants.has(id), `trajet historique « ${id} » absent`);
  });

  it('au moins 54 trajets à tarif officiel', () => {
    const officiels = trajetsCalcules.filter((t) => t.tarifOfficiel);
    assert.ok(officiels.length >= OBJECTIF_TRAJETS_OFFICIELS, `${officiels.length} trajets officiels`);
  });

  it('aucun couple de villes en double, dans un sens ou dans l’autre', () => {
    const couples = new Set<string>();
    for (const trajet of trajetsCalcules) {
      const direct = `${trajet.departId}-${trajet.arriveeId}`;
      const inverse = `${trajet.arriveeId}-${trajet.departId}`;
      assert.ok(!couples.has(direct) && !couples.has(inverse), `couple en double : ${trajet.id}`);
      couples.add(direct);
    }
  });

  it('chaque trajet à tarif officiel (hors sans péage) a au moins une source, un segment et des prix croissants avec la classe', () => {
    for (const trajet of trajetsCalcules.filter((t) => t.tarifOfficiel && t.sansPeage === undefined)) {
      assert.ok(trajet.sources.length > 0 && trajet.segments.length > 0, trajet.id);
      assert.ok(trajet.peageClasse2 >= trajet.peageClasse1 && trajet.peageClasse1 >= trajet.peageClasse5, trajet.id);
    }
  });

  it('les estimations distance, durées et carburant suivent les formules du contrat', () => {
    for (const trajet of trajetsCalcules) {
      assert.equal(trajet.dureeAutorouteMinutes, Math.round((trajet.distanceKm / 110) * 60), trajet.id);
      assert.equal(trajet.dureeSansPeageMinutes, Math.round((trajet.distanceKm / 68) * 60), trajet.id);
      assert.equal(trajet.carburantEstimeL, Number(((trajet.distanceKm * 6.8) / 100).toFixed(1)), trajet.id);
    }
  });

  it('data/trajets.json est identique au recalcul (non obsolète)', () => {
    const texte = readFileSync(join(DOSSIER_DONNEES, 'trajets.json'), 'utf8');
    // Git peut convertir le fichier en CRLF à l'extraction sous Windows.
    const sansCr = (valeur: string) => valeur.replace(/\r\n/g, '\n');
    assert.equal(sansCr(texte), sansCr(`${JSON.stringify(trajetsCalcules, null, 2)}\n`),'trajets.json obsolète : lancer npm run generer:trajets');
  });

  it('paris-clermont-ferrand : VINCI jusqu’à Orléans-nord + APRR Orléans-nord → Gerzat', () => {
    const trajet = trajetCalcule('paris-clermont-ferrand');
    assert.deepEqual([trajet.peageClasse1, trajet.peageClasse2, trajet.peageClasse5], [41.7, 62.8, 24.2]);
  });

  it('lyon-nice : une seule source VINCI, un seul concessionnaire, 49,30', () => {
    const trajet = trajetCalcule('lyon-nice');
    assert.deepEqual(trajet.sources.map((source) => source.reseau), ['VINCI']);
    assert.deepEqual(trajet.concessionnaires, ['VINCI Autoroutes']);
    assert.equal(trajet.peageClasse1, 49.3);
  });

  it('paris-chambery : distance tarifaire = somme des deux segments chiffrés', () => {
    const trajet = trajetCalcule('paris-chambery');
    const [premier, second] = trajet.segments;
    assert.ok(premier.distanceKm !== null && second.distanceKm !== null);
    assert.equal(trajet.distanceTarifaireKm, Math.round((premier.distanceKm + second.distanceKm) * 100) / 100);
    assert.equal(trajet.distanceTarifaireKm, 518.28);
  });

  it('trajets triés par id', () => {
    const identifiants = trajetsCalcules.map((t) => t.id);
    assert.deepEqual(identifiants, [...identifiants].sort());
  });
});

describe('trajets sans péage et sections gratuites', () => {
  it('paris-brest : liaison VINCI La Gravelle à 32,30 € avec sa note', () => {
    const trajet = trajetCalcule('paris-brest');
    assert.equal(trajet.peageClasse1, 32.3);
    assert.equal(trajet.tarifOfficiel, true);
    assert.equal(trajet.sansPeage, undefined);
    assert.equal(trajet.segments[0].libelle, 'Paris (La Folie-Bessin) / La Gravelle (Vitré)');
    assert.equal(trajet.noteSegments, "Péage jusqu'à La Gravelle, puis N157 et N12 gratuites par Rennes jusqu'à Brest");
  });

  it('rennes-brest : prix 0 dans les trois classes, sans source ni segment', () => {
    const trajet = trajetCalcule('rennes-brest');
    assert.deepEqual([trajet.peageClasse1, trajet.peageClasse2, trajet.peageClasse5], [0, 0, 0]);
    assert.equal(trajet.sansPeage, 'N12, voie express gratuite');
    assert.equal(trajet.tarifOfficiel, true);
    assert.deepEqual(trajet.sources, []);
    assert.deepEqual(trajet.segments, []);
    assert.equal(trajet.distanceTarifaireKm, null);
    assert.deepEqual(trajet.autoroutes, ['N12']);
  });

  it('nantes-rennes, nantes-brest et rennes-caen : sans péage avec leur voie', () => {
    assert.equal(trajetCalcule('nantes-rennes').sansPeage, 'N137, voie express gratuite');
    assert.equal(trajetCalcule('nantes-brest').sansPeage, 'N165, voie express gratuite');
    assert.equal(trajetCalcule('rennes-caen').sansPeage, 'A84, autoroute non concédée et gratuite');
  });

  it('le résumé généré d’un trajet sans péage cite la voie et le motif', () => {
    const itineraire = itineraireTest({ segments: [], sansPeage: { motif: 'N12, voie express gratuite' } });
    const [trajet] = construireTrajets([itineraire], TABLES_TEST, VILLES_TEST);
    assert.equal(trajet.resume, 'Trajet de Ville A à Ville B sans péage : N12, voie express gratuite.');
  });

  it('erreur si sansPeage est combiné avec des segments ou une estimation', () => {
    const sansPeage = { motif: 'N12, voie express gratuite' };
    assert.throws(() => construireTrajets([itineraireTest({ sansPeage })], TABLES_TEST, VILLES_TEST), /exclusifs/);
    const estimation = { peageClasse1: 1, peageClasse2: 2, peageClasse5: 1, motif: 'x' };
    assert.throws(
      () => construireTrajets([itineraireTest({ segments: [], estimation, sansPeage })], TABLES_TEST, VILLES_TEST),
      /exclusifs/
    );
  });
});

describe('construireTrajets : textes par défaut et calculs', () => {
  it('itinéraire sans péage et résumé par défaut pour un trajet officiel', () => {
    const [trajet] = construireTrajets([itineraireTest()], TABLES_TEST, VILLES_TEST);
    assert.equal(trajet.itineraireSansPeage, 'Itinéraire par routes nationales et départementales (à vérifier sur votre GPS)');
    assert.equal(trajet.resume, 'Trajet de Ville A à Ville B par A1, réseau APRR. Tarifs officiels au 1er février 2026.');
    assert.equal(trajet.fluxLibre, false);
    assert.deepEqual(trajet.garesPeage, ['GARE UN', 'GARE DEUX']);
    assert.equal(trajet.distanceTarifaireKm, 10.5);
  });

  it('les textes fournis sont conservés, y compris le détail de flux libre', () => {
    const [trajet] = construireTrajets(
      [itineraireTest({ resume: 'Résumé', itineraireSansPeage: 'N7', fluxLibre: true, fluxLibreDetails: 'Détails', noteSegments: 'Note' })],
      TABLES_TEST,
      VILLES_TEST
    );
    assert.deepEqual(
      [trajet.resume, trajet.itineraireSansPeage, trajet.fluxLibre, trajet.fluxLibreDetails, trajet.noteSegments],
      ['Résumé', 'N7', true, 'Détails', 'Note']
    );
  });

  it('un segment VINCI donne le libellé de la liaison comme gare ; la somme est arrondie au centime', () => {
    const tables: TablesTarifs = {
      gares: [{ ...GARE_TEST, classe1: 0.1 }, { ...GARE_TEST, entree: 'GARE DEUX', sortie: 'GARE TROIS', classe1: 0.2 }],
      liaisonsVinci: TABLES_TEST.liaisonsVinci,
      portiquesSapn: TABLES_TEST.portiquesSapn,
    };
    const [trajet] = construireTrajets(
      [itineraireTest({ segments: [
        { reseau: 'APRR', entree: 'GARE UN', sortie: 'GARE DEUX' },
        { reseau: 'APRR', entree: 'GARE DEUX', sortie: 'GARE TROIS' },
      ] })],
      tables,
      VILLES_TEST
    );
    assert.equal(trajet.peageClasse1, 0.3);
    const [vinci] = construireTrajets([itineraireTest({ segments: [{ reseau: 'VINCI', liaison: 'Ville A / Ville B' }] })], tables, VILLES_TEST);
    assert.deepEqual(vinci.garesPeage, ['Ville A / Ville B']);
    assert.equal(vinci.distanceTarifaireKm, null);
  });

  it('estimation : prix saisis, résumé « Tarifs estimés », aucune source', () => {
    const estimation = { peageClasse1: 9, peageClasse2: 14, peageClasse5: 5, motif: 'Grille absente' };
    const [trajet] = construireTrajets([itineraireTest({ segments: [], estimation })], TABLES_TEST, VILLES_TEST);
    assert.equal(trajet.tarifOfficiel, false);
    assert.deepEqual([trajet.peageClasse1, trajet.peageClasse2, trajet.peageClasse5], [9, 14, 5]);
    assert.equal(trajet.motifEstimation, 'Grille absente');
    assert.match(trajet.resume, /Tarifs estimés\.$/);
    assert.deepEqual(trajet.sources, []);
    assert.deepEqual(trajet.concessionnaires, []);
    assert.deepEqual(trajet.garesPeage, []);
  });
});

describe('construireTrajets : ordre et sens des segments', () => {
  it('trie les trajets par id quel que soit l’ordre d’entrée', () => {
    const villes: Ville[] = [...VILLES_TEST, { ...VILLES_TEST[0], id: 'cc', nom: 'Ville C' }];
    const premier = itineraireTest({ id: 'cc-bb', departId: 'cc' });
    const second = itineraireTest();
    assert.deepEqual(construireTrajets([premier, second], TABLES_TEST, villes).map((t) => t.id), ['aa-bb', 'cc-bb']);
    assert.deepEqual(construireTrajets([second, premier], TABLES_TEST, villes).map((t) => t.id), ['aa-bb', 'cc-bb']);
  });

  it('segment trouvé dans le sens inverse : bon prix, libellé dans le sens du trajet', () => {
    const inverse: Itineraire['segments'] = [{ reseau: 'APRR', entree: 'GARE DEUX', sortie: 'GARE UN' }];
    const [trajet] = construireTrajets([itineraireTest({ segments: inverse })], TABLES_TEST, VILLES_TEST);
    assert.equal(trajet.peageClasse1, 1.1);
    assert.deepEqual(trajet.garesPeage, ['GARE DEUX', 'GARE UN']);
    assert.equal(trajet.segments[0].libelle, 'GARE DEUX → GARE UN');
  });
});

describe('construireTrajets : erreurs explicites', () => {
  it('ville inconnue', () => {
    assert.throws(() => construireTrajets([itineraireTest({ arriveeId: 'zz', id: 'aa-zz' })], TABLES_TEST, VILLES_TEST), /ville d'arrivée inconnue « zz »/);
    assert.throws(() => construireTrajets([itineraireTest({ departId: 'zz', id: 'zz-bb' })], TABLES_TEST, VILLES_TEST), /ville de départ inconnue « zz »/);
  });

  it('segment introuvable : le message cite le trajet', () => {
    const segments: Itineraire['segments'] = [{ reseau: 'APRR', entree: 'GARE UN', sortie: 'GARE INCONNUE' }];
    assert.throws(() => construireTrajets([itineraireTest({ segments })], TABLES_TEST, VILLES_TEST), /Trajet « aa-bb » : segment introuvable/);
    const liaison: Itineraire['segments'] = [{ reseau: 'VINCI', liaison: 'Inconnue / Inconnue' }];
    assert.throws(() => construireTrajets([itineraireTest({ segments: liaison })], TABLES_TEST, VILLES_TEST), /segment introuvable/);
  });

  it('identifiant incohérent', () => {
    assert.throws(() => construireTrajets([itineraireTest({ id: 'bb-aa' })], TABLES_TEST, VILLES_TEST), /doit valoir « aa-bb »/);
  });

  it('identifiant en double', () => {
    assert.throws(() => construireTrajets([itineraireTest(), itineraireTest()], TABLES_TEST, VILLES_TEST), /en double/);
  });

  it('couple déjà présent dans l’autre sens', () => {
    const inverse = itineraireTest({ id: 'bb-aa', departId: 'bb', arriveeId: 'aa' });
    assert.throws(() => construireTrajets([itineraireTest(), inverse], TABLES_TEST, VILLES_TEST), /autre sens/);
  });

  it('ni segment ni estimation', () => {
    assert.throws(() => construireTrajets([itineraireTest({ segments: [] })], TABLES_TEST, VILLES_TEST), /aucun segment et aucune estimation/);
  });

  it('segments et estimation ensemble', () => {
    const estimation = { peageClasse1: 1, peageClasse2: 2, peageClasse5: 1, motif: 'x' };
    assert.throws(() => construireTrajets([itineraireTest({ estimation })], TABLES_TEST, VILLES_TEST), /exclusifs/);
  });
});
