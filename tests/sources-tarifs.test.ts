import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  lireCsvAprr,
  lireCsvArea,
  lireGrilleSanef,
  lireLiaisonsVinci,
  lirePortiquesSapn,
  trouverLiaisonVinci,
  trouverTarifGare,
  type PrixClasses,
  type TablesTarifs,
} from '../lib/sources-tarifs';

const DOSSIER_SOURCES = join('data', 'sources');
const ENTETE_CSV_APRR =
  'gare_entree,gare_sortie,distance_tarifaire_km,tarif_classe_1,tarif_classe_2,tarif_classe_3,tarif_classe_4,tarif_classe_5\n';

function lireSource(nom: string): string {
  return readFileSync(join(DOSSIER_SOURCES, nom), 'utf8');
}

function classes(prix: PrixClasses): number[] {
  return [prix.classe1, prix.classe2, prix.classe3, prix.classe4, prix.classe5];
}

const aprr = lireCsvAprr(lireSource('aprr-2026-02.csv'));
const area = lireCsvArea(lireSource('area-2026-02.csv'));
const vinci = lireLiaisonsVinci(lireSource('vinci-liaisons-2026-02.txt'));
const sanef = lireGrilleSanef(lireSource('sanef-2026-02.txt'));
const portiquesSapn = lirePortiquesSapn(JSON.parse(lireSource('sapn-portiques-2026-02.json')));
const tables: TablesTarifs = { gares: [...aprr, ...area, ...sanef.tarifs], liaisonsVinci: vinci, portiquesSapn };

const SANEF_PARIS = 'PARIS / NOISY-LE-GRAND (péage de Coutevroult)';
const SANEF_STRASBOURG = 'STRASBOURG (péage de Schwindratzheim)';
const SANEF_BOULOGNE_EST = "BOULOGNE EST (péage d'Herquelingue)";

describe('lireCsvAprr', () => {
  it('lit FLEURY-EN-BIERE -> VILLEFRANCHE-LIMAS', () => {
    const tarif = trouverTarifGare(tables, 'APRR', 'FLEURY-EN-BIERE', 'VILLEFRANCHE-LIMAS');
    assert.deepEqual(classes(tarif), [41.3, 64.3, 101.0, 139.1, 24.8]);
    assert.equal(tarif.distanceKm, 430.28);
    assert.equal(tarif.reseau, 'APRR');
  });

  it('refuse une ligne tronquée avec son numéro', () => {
    const csv = `${ENTETE_CSV_APRR}A,B,1.0,1,2,3,4,5\nA,C,1.0,1,2`;
    assert.throws(() => lireCsvAprr(csv), /ligne 3/);
  });

  it('refuse un prix non numérique ou négatif', () => {
    assert.throws(() => lireCsvAprr(`${ENTETE_CSV_APRR}A,B,1.0,x,2,3,4,5`), /ligne 2.*tarif_classe_1/);
    assert.throws(() => lireCsvAprr(`${ENTETE_CSV_APRR}A,B,1.0,-1,2,3,4,5`), /ligne 2.*tarif_classe_1/);
  });

  it('repère les colonnes par nom et signale une colonne absente', () => {
    const csv =
      'gare_sortie,gare_entree,distance_tarifaire_km,tarif_classe_1,tarif_classe_2,tarif_classe_3,tarif_classe_4,tarif_classe_5\nB,A,2.5,1,2,3,4,5';
    const [tarif] = lireCsvAprr(csv);
    assert.equal(tarif.entree, 'A');
    assert.equal(tarif.sortie, 'B');
    assert.throws(() => lireCsvAprr('gare_entree,gare_sortie\nA,B'), /colonne\(s\) absente\(s\)/);
  });
});

describe('lireCsvArea', () => {
  it('lit AIGUEBELETTE -> AIX NORD', () => {
    const tarif = trouverTarifGare(tables, 'AREA', 'AIGUEBELETTE', 'AIX NORD');
    assert.deepEqual(classes(tarif), [3.5, 5.5, 7.6, 10.2, 1.6]);
    assert.equal(tarif.distanceKm, 24);
  });

  it('refuse un fichier vide', () => {
    assert.throws(() => lireCsvArea(''), /vide/);
  });

  it("refuse un en-tête auquel il manque une colonne requise", () => {
    const entete = 'id_gare_entree,libelle_gare_entree,id_gare_sortie,libelle_gare_sortie,distance_tarifaire_km,tarif_classe_1,tarif_classe_2,tarif_classe_3,tarif_classe_4';
    assert.throws(() => lireCsvArea(`${entete}\n1,A,2,B,1.0,1,2,3,4`), /absente.*tarif_classe_5/);
  });
});

describe('lireLiaisonsVinci', () => {
  it('lit les 30 liaisons de la source', () => {
    assert.equal(vinci.length, 30);
  });

  it('lit les valeurs de référence', () => {
    assert.deepEqual(classes(trouverLiaisonVinci(tables, 'Lyon / Marseille - Aix')), [28.1, 45.7, 60.3, 81.7, 17.0]);
    assert.deepEqual(classes(trouverLiaisonVinci(tables, 'Angers / Tours')), [12.7, 18.5, 26.9, 36.3, 7.5]);
    assert.deepEqual(
      classes(trouverLiaisonVinci(tables, 'Paris (La Folie-Bessin) / Bordeaux (Virsac)')),
      [60.9, 93.6, 146.1, 187.6, 37.7],
    );
    assert.deepEqual(trouverLiaisonVinci(tables, 'Lyon / Marseille - Aix').autoroutes, ['A7', 'A8']);
  });

  it('cite le libellé fautif quand il manque un prix', () => {
    const texte =
      'AUTOROUTES & LIAISONS CLASSE 1\nA7\nLyon / Test\n28,10 € 45,70 €\nVINCI AUTOROUTES - TARIFS DES PRINCIPALES LIAISONS';
    assert.throws(() => lireLiaisonsVinci(texte), /Lyon \/ Test/);
  });

  it("refuse un nombre de lignes qui n'est pas un multiple de 3", () => {
    const texte = 'AUTOROUTES & LIAISONS CLASSE 1\nA7\nLyon / Test\nVINCI AUTOROUTES - TARIFS DES PRINCIPALES LIAISONS';
    assert.throws(() => lireLiaisonsVinci(texte), /multiple de 3/);
  });

  it("refuse une ligne d'autoroutes invalide en citant le libellé", () => {
    const texte =
      'AUTOROUTES & LIAISONS CLASSE 1\nLyon / Test\nLyon / Autre\n28,10 € 45,70 € 60,30 € 81,70 € 17,00 €\nVINCI AUTOROUTES - TARIFS DES PRINCIPALES LIAISONS';
    assert.throws(() => lireLiaisonsVinci(texte), /Lyon \/ Autre.*autoroutes invalide/);
  });

  it('refuse un texte tronqué (nombre de liaisons ou titre final absent)', () => {
    const lignes = lireSource('vinci-liaisons-2026-02.txt').split(/\r?\n/);
    const sansUneLiaison = [...lignes.slice(0, 1), ...lignes.slice(1 + 3), ...lignes.slice(-2)].join('\n');
    assert.throws(() => lireLiaisonsVinci(sansUneLiaison), /29 liaison\(s\).*30/);
    assert.throws(() => lireLiaisonsVinci(lignes.slice(0, 20).join('\n')), /introuvable/);
  });
});

describe('lireGrilleSanef (fichier réel)', () => {
  it('lit les valeurs de référence', () => {
    const paris = trouverTarifGare(tables, 'SANEF', SANEF_PARIS, SANEF_STRASBOURG);
    assert.deepEqual(classes(paris).slice(0, 3), [44.7, 68.8, 103.8]);
    const boulogne = trouverTarifGare(tables, 'SANEF', SANEF_BOULOGNE_EST, 'BOULOGNE SUD N°28');
    assert.equal(boulogne.classe1, 1.1);
    assert.equal(boulogne.distanceKm, null);
  });

  it('respecte classe 2 >= classe 1 >= classe 5 pour chaque couple', () => {
    for (const tarif of sanef.tarifs) {
      const couple = `${tarif.entree} -> ${tarif.sortie}`;
      assert.ok(tarif.classe2 >= tarif.classe1, `classe 2 < classe 1 : ${couple}`);
      assert.ok(tarif.classe1 >= tarif.classe5, `classe 1 < classe 5 : ${couple}`);
      assert.ok(tarif.classe5 > 0, `classe 5 nulle : ${couple}`);
    }
  });

  it('produit chaque couple une seule fois, avec des libellés normalisés', () => {
    const cles = sanef.tarifs.map((tarif) => `${tarif.entree}|${tarif.sortie}`);
    assert.equal(new Set(cles).size, cles.length);
    for (const tarif of sanef.tarifs) {
      assert.doesNotMatch(tarif.sortie, /\s{2,}|\s$|^\s|\sA\d+$/);
    }
  });

  it('range les barrières de système ouvert dans les lignes ignorées, pas dans les tarifs', () => {
    assert.ok(sanef.lignesIgnorees.some((ligne) => ligne.startsWith('VALLÉE DE LA HEM N°2 1,3')));
    assert.ok(sanef.tarifs.every((tarif) => !tarif.sortie.includes('LA NEUVILLETTE')));
  });

  it('complète le nom de la gare avec la ligne « (péage de ... ) »', () => {
    const tarif = trouverTarifGare(tables, 'SANEF', SANEF_BOULOGNE_EST, "NEUFCHÂTEL-EN-BRAY (A28) (péage d'Haudricourt)");
    assert.equal(tarif.sortie, "NEUFCHÂTEL-EN-BRAY (A28) (péage d'Haudricourt)");
  });

  it("lit les colonnes non initiales d'une ligne complète (classe 1)", () => {
    const prix = (entree: string, sortie: string): number => trouverTarifGare(tables, 'SANEF', entree, sortie).classe1;
    assert.equal(prix('ETAPLES / LE TOUQUET N°26', 'BERCK N°25'), 1.2);
    assert.equal(prix('AUMALE N°12', "NEUFCHÂTEL-EN-BRAY (A28) (péage d'Haudricourt)"), 1.2);
    assert.equal(prix('GUIGNICOURT N°14', 'REIMS (péage de Courcy)'), 2.4);
    assert.equal(prix('CALAIS (péage de Setques)', 'REIMS (péage de Courcy)'), 26.6);
    assert.equal(prix(SANEF_BOULOGNE_EST, 'AMIENS SUD (péage de Dury)'), 15.8);
    assert.equal(prix(SANEF_PARIS, 'METZ (A31)'), 29.5);
  });
});

describe('lireGrilleSanef (petits textes)', () => {
  const ENTETE = 'TARIFS DE PEAGE TTC AU 01/02/2026 - TAUX DE TVA : 20%                  ';
  const TITRE_PARIS = 'PARIS / NOISY-LE-GRAND (péage de X)';
  const TITRE_AUTRE = 'LILLE (péage de X)';
  const SUITE_TITRE = '                                           AUTOROUTES A1 - A2';
  const SAUT_DE_PAGE = '\f';
  const MULTIPLICATEURS_CLASSES = [1, 2, 3, 4, 0.5];
  // Prix de base distincts par cellule : B = départ -> B ; C1 = départ -> C ; C2 = B -> C ; D = départ -> D.
  const PRIX_B = 1;
  const PRIX_C1 = 2;
  const PRIX_C2 = 3;
  const PRIX_D = 4;

  function formaterPrix(valeur: number): string {
    return valeur.toFixed(1).replace('.', ',');
  }

  function page(classe: number, titre: string): string {
    const m = MULTIPLICATEURS_CLASSES[classe - 1];
    const [b, c1, c2, d] = [PRIX_B, PRIX_C1, PRIX_C2, PRIX_D].map((prix) => formaterPrix(prix * m));
    return [
      `${ENTETE}${classe} CLASSE`,
      '',
      `${titre}${SUITE_TITRE}`,
      `${b} GARE B N°1                                                      A1`,
      `${c1} ${c2} GARE C N°2`,
      `${d} GARE D N°3`,
      '          (péage de Y)',
      'GARE E N°4 1,0                                      GARE F N°5 2,0',
      '          (péage de Z)',
      '',
    ].join('\n');
  }

  function texteCinqClasses(titre: string): string {
    return MULTIPLICATEURS_CLASSES.map((_, indice) => page(indice + 1, titre)).join(SAUT_DE_PAGE);
  }

  function multiplier(base: number): number[] {
    return MULTIPLICATEURS_CLASSES.map((m) => base * m);
  }

  it("lit chaque colonne d'une ligne complète, sans l'annotation de section", () => {
    const { tarifs } = lireGrilleSanef(texteCinqClasses(TITRE_PARIS));
    const trouver = (entree: string, sortie: string) => tarifs.find((t) => t.entree === entree && t.sortie === sortie);
    assert.deepEqual(classes(trouver(TITRE_PARIS, 'GARE B N°1') as PrixClasses), multiplier(PRIX_B));
    assert.deepEqual(classes(trouver(TITRE_PARIS, 'GARE C N°2') as PrixClasses), multiplier(PRIX_C1));
    assert.deepEqual(classes(trouver('GARE B N°1', 'GARE C N°2') as PrixClasses), multiplier(PRIX_C2));
  });

  it("ne lit que la première colonne d'une ligne à cases vides du bloc Paris et la signale", () => {
    const { tarifs, lignesIgnorees } = lireGrilleSanef(texteCinqClasses(TITRE_PARIS));
    const sortie = 'GARE D N°3 (péage de Y)';
    const depart = tarifs.find((t) => t.entree === TITRE_PARIS && t.sortie === sortie);
    assert.deepEqual(classes(depart as PrixClasses), multiplier(PRIX_D));
    assert.ok(tarifs.every((t) => !(t.entree === 'GARE B N°1' && t.sortie === sortie)));
    assert.equal(lignesIgnorees.filter((ligne) => ligne === `${formaterPrix(PRIX_D)} GARE D N°3`).length, 1);
  });

  it('ne produit aucun tarif pour une ligne incomplète hors du bloc Paris', () => {
    const { tarifs, lignesIgnorees } = lireGrilleSanef(texteCinqClasses(TITRE_AUTRE));
    assert.ok(tarifs.every((t) => !t.sortie.startsWith('GARE D')));
    assert.ok(lignesIgnorees.includes(`${formaterPrix(PRIX_D)} GARE D N°3`));
  });

  it('rattache la continuation à la ligne ignorée qui la précède, pas à la gare précédente', () => {
    const { tarifs, lignesIgnorees } = lireGrilleSanef(texteCinqClasses(TITRE_PARIS));
    assert.equal(lignesIgnorees.filter((l) => l === 'GARE E N°4 1,0 GARE F N°5 2,0 (péage de Z)').length, 5);
    assert.ok(tarifs.every((t) => !t.sortie.includes('(péage de Z)') && !t.entree.includes('(péage de Z)')));
    assert.ok(tarifs.some((t) => t.sortie === 'GARE D N°3 (péage de Y)'));
  });

  it('refuse un texte sans les 5 pages de classe', () => {
    assert.throws(() => lireGrilleSanef(page(1, TITRE_PARIS)), /pages de classe/);
  });
});

describe('trouverTarifGare / trouverLiaisonVinci', () => {
  it('cherche dans les deux sens', () => {
    const direct = trouverTarifGare(tables, 'APRR', 'FLEURY-EN-BIERE', 'VILLEFRANCHE-LIMAS');
    const inverse = trouverTarifGare(tables, 'APRR', 'VILLEFRANCHE-LIMAS', 'FLEURY-EN-BIERE');
    assert.deepEqual(classes(inverse), classes(direct));
    const sanefInverse = trouverTarifGare(tables, 'SANEF', SANEF_STRASBOURG, SANEF_PARIS);
    assert.equal(sanefInverse.classe1, 44.7);
  });

  it('normalise les espaces du libellé demandé', () => {
    assert.equal(trouverLiaisonVinci(tables, '  Angers  /  Tours ').libelle, 'Angers / Tours');
  });

  it('signale le couple manquant et propose des libellés proches', () => {
    assert.throws(
      () => trouverTarifGare(tables, 'APRR', 'FLEURY-EN-BIERE', 'VILLEFRANCHE-INCONNUE'),
      /FLEURY-EN-BIERE.*VILLEFRANCHE-INCONNUE.*Libellés proches : .*VILLEFRANCHE/,
    );
    assert.throws(() => trouverTarifGare(tables, 'AREA', 'ZZZ', 'YYY'), /Aucun libellé proche/);
    assert.throws(() => trouverLiaisonVinci(tables, 'Lyon / Nulle part'), /aucune liaison.*Libellés proches : .*Lyon \/ Marseille - Aix/);
  });
});

describe('lirePortiquesSapn', () => {
  const portique = { id: 'a', nom: 'A', autoroute: 'A13', classe1: 1, classe2: 2, classe3: 3, classe4: 4, classe5: 0.5 };
  const fichier = (portiques: unknown[]) => ({ dateTarifs: '2026-02-01', url: 'https://exemple.test', portiques });

  it('lit le fichier réel : 4 portiques A13 et 2 A14, Montesson avec tarif réduit', () => {
    assert.equal(portiquesSapn.dateTarifs, '2026-02-01');
    assert.deepEqual(portiquesSapn.portiques.map((p) => p.autoroute), ['A13', 'A13', 'A13', 'A13', 'A14', 'A14']);
    const montesson = portiquesSapn.portiques.find((p) => p.id === 'montesson');
    assert.equal(montesson?.tarifReduitClasse1, 6.6);
    assert.match(montesson?.tarifReduitHoraires ?? '', /10 h à 16 h/);
    assert.equal(portiquesSapn.portiques.find((p) => p.id === 'beuzeville')?.classe1, 6.3);
  });

  it('refuse un identifiant en double', () => {
    assert.throws(() => lirePortiquesSapn(fichier([portique, portique])), /« a » en double/);
  });

  it('refuse un prix manquant', () => {
    const { classe3: _ignore, ...sansClasse3 } = portique;
    assert.throws(() => lirePortiquesSapn(fichier([sansClasse3])), /« classe3 »/);
  });

  it('refuse un prix négatif ou nul', () => {
    assert.throws(() => lirePortiquesSapn(fichier([{ ...portique, classe2: -1 }])), /« classe2 »/);
    assert.throws(() => lirePortiquesSapn(fichier([{ ...portique, classe5: 0 }])), /« classe5 »/);
  });

  it('refuse un fichier sans liste de portiques ou une autoroute inconnue', () => {
    assert.throws(() => lirePortiquesSapn({ dateTarifs: 'x', url: 'y' }), /liste « portiques »/);
    assert.throws(() => lirePortiquesSapn(fichier([{ ...portique, autoroute: 'A1' }])), /attendu A13 ou A14/);
  });
});
