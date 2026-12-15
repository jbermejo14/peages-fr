import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateToll,
  getAllTrajets,
  getAllAutoroutes,
  getAllVilles,
  getTrajetById,
  getAutorouteByCode,
  formatDurationHours,
  formatPrice,
  formatPeage,
  estSansPeage,
  LIBELLE_GRATUIT
} from '../lib/peages';

describe('Calculateur de Péages Français', () => {
  it('charge la liste des villes, autoroutes et trajets sans erreur', () => {
    const villes = getAllVilles();
    const autoroutes = getAllAutoroutes();
    const trajets = getAllTrajets();

    assert.ok(villes.length >= 30);
    assert.ok(autoroutes.length >= 15);
    assert.ok(trajets.length >= 20);
  });

  it('calcule exactement le péage Paris - Lyon pour la Classe 1', () => {
    const res = calculateToll('paris', 'lyon', 'classe1', false);
    assert.ok(res);
    assert.equal(res?.peageTotal, 41.30);
    assert.equal(res?.distanceKm, 489);
    assert.equal(res?.allerRetour, false);
    assert.equal(res?.vehicleClass, 'classe1');
    assert.ok(res?.autoroutes.includes('A6'));
  });

  it('calcule le péage Paris - Lyon pour la Classe 2 (Van / Camping-car)', () => {
    const res = calculateToll('paris', 'lyon', 'classe2', false);
    assert.ok(res);
    assert.equal(res?.peageTotal, 64.30);
    assert.ok(res.peageTotal > 41.30);
  });

  it('calcule le péage Paris - Lyon pour la Classe 5 (Moto)', () => {
    const res = calculateToll('paris', 'lyon', 'classe5', false);
    assert.ok(res);
    assert.equal(res?.peageTotal, 24.80);
    assert.ok(res.peageTotal < 41.30);
  });

  it('gère le sens inverse Lyon - Paris automatiquement', () => {
    const res = calculateToll('lyon', 'paris', 'classe1', false);
    assert.ok(res);
    assert.equal(res?.departNom, 'Lyon');
    assert.equal(res?.arriveeNom, 'Paris');
    assert.equal(res?.peageTotal, 41.30);
  });

  it('double le montant du péage et du carburant en cas d’Aller-Retour', () => {
    const simple = calculateToll('paris', 'bordeaux', 'classe1', false);
    const ar = calculateToll('paris', 'bordeaux', 'classe1', true);

    assert.ok(simple && ar);
    assert.equal(ar.peageTotal, Number((simple.peageTotal * 2).toFixed(2)));
    assert.equal(ar.carburantTotalLitres, Number((simple.carburantTotalLitres * 2).toFixed(1)));
  });

  it('identifie un trajet en flux libre (Paris - Deauville sur A13)', () => {
    const res = calculateToll('paris', 'deauville', 'classe1', false);
    assert.ok(res);
    assert.equal(res?.fluxLibre, true);
    assert.ok(res?.fluxLibreDetails && res.fluxLibreDetails.length > 0);
  });

  it('estime un trajet non directement enregistré via coordonnées GPS', () => {
    const res = calculateToll('rouen', 'nice', 'classe1', false);
    assert.ok(res);
    assert.ok(res.distanceKm > 800);
    assert.ok(res.peageTotal > 50);
    assert.equal(res.isDirectRoute, false);
    assert.equal(res.tarifOfficiel, false);
    assert.deepEqual(res.sources, []);
  });

  it('renvoie l’id du trajet enregistré quel que soit le sens', () => {
    assert.equal(calculateToll('lyon', 'paris', 'classe1')?.trajetId, 'paris-lyon');
    assert.equal(calculateToll('paris', 'lyon', 'classe1')?.trajetId, 'paris-lyon');
    assert.equal(calculateToll('rouen', 'nice', 'classe1')?.trajetId, undefined);
  });

  it('propage tarif officiel et sources pour un trajet enregistré', () => {
    const res = calculateToll('paris', 'lyon', 'classe1', false);
    assert.ok(res);
    assert.equal(res.tarifOfficiel, true);
    assert.equal(res.sources[0]?.reseau, 'APRR');
    assert.equal(res.sources[0]?.dateTarifs, '2026-02-01');
    assert.equal(res.motifEstimation, undefined);
  });

  it('propage le motif d’estimation d’un trajet enregistré sans grille', () => {
    const res = calculateToll('paris', 'toulouse', 'classe1', false);
    assert.ok(res);
    assert.equal(res.isDirectRoute, true);
    assert.equal(res.tarifOfficiel, false);
    assert.ok(res.motifEstimation);
  });

  it('trajet enregistré sans péage : prix nul, motif propagé, jamais estimé', () => {
    const res = calculateToll('brest', 'rennes', 'classe1', true);
    assert.ok(res);
    assert.equal(res.isDirectRoute, true);
    assert.equal(res.trajetId, 'rennes-brest');
    assert.equal(res.peageTotal, 0);
    assert.equal(res.tarifOfficiel, true);
    assert.equal(res.sansPeage, 'N12, voie express gratuite');
    assert.equal(calculateToll('paris', 'lyon')?.sansPeage, undefined);
  });

  it('formatPeage affiche « Gratuit » seulement pour un trajet sans péage', () => {
    const sansPeage = getTrajetById('rennes-brest');
    const avecPeage = getTrajetById('paris-lyon');
    assert.ok(sansPeage && avecPeage);
    assert.equal(estSansPeage(sansPeage), true);
    assert.equal(estSansPeage(avecPeage), false);
    assert.equal(formatPeage(sansPeage.peageClasse1, sansPeage), LIBELLE_GRATUIT);
    assert.equal(formatPeage(avecPeage.peageClasse1, avecPeage), formatPrice(41.3));
  });

  it('formate correctement les durées et les prix', () => {
    assert.equal(formatDurationHours(90), '1 h 30 min');
    assert.equal(formatDurationHours(120), '2 h');
    assert.equal(formatDurationHours(45), '45 min');

    const priceStr = formatPrice(38.7);
    assert.ok(priceStr.includes('38,70') || priceStr.includes('38.70'));
    assert.ok(priceStr.includes('€'));
  });

  it('récupère une autoroute spécifique par son code', () => {
    const a10 = getAutorouteByCode('a10');
    assert.ok(a10);
    assert.equal(a10?.code, 'a10');
    assert.ok(a10?.longueurKm > 500);

    const a13 = getAutorouteByCode('a13');
    assert.ok(a13);
    assert.equal(a13?.fluxLibre, true);
  });
});
