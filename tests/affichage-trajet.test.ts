import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { calculateToll, formatPeage, getTrajetById } from '../lib/peages';
import { SourcesTarifs, formatDateTarifs, formatKm, mentionTarifCalculateur } from '../components/SourcesTarifs';
import { BandeauEstimation } from '../components/BandeauEstimation';
import { EncadreSansPeage, mentionSansPeage } from '../components/EncadreSansPeage';
import TrajetPage from '../app/trajet/[slug]/page';

function trajetOuEchec(id: string) {
  const trajet = getTrajetById(id);
  assert.ok(trajet, `trajet « ${id} » absent`);
  return trajet;
}

describe('Formats d’affichage', () => {
  it('formate la date des tarifs avec « 1er »', () => {
    assert.equal(formatDateTarifs('2026-02-01'), '1er février 2026');
    assert.equal(formatDateTarifs('2026-03-15'), '15 mars 2026');
  });

  it('arrondit les kilomètres au format français', () => {
    assert.equal(formatKm(430.28), '430');
    assert.match(formatKm(1234.6), /^1\s?235$/u);
  });
});

describe('Rendu des sources et du bandeau', () => {
  it('SourcesTarifs affiche réseau, lien sûr, date et segment de paris-lyon', () => {
    const trajet = trajetOuEchec('paris-lyon');
    const html = renderToStaticMarkup(
      React.createElement(SourcesTarifs, { sources: trajet.sources, segments: trajet.segments, noteSegments: trajet.noteSegments })
    );
    assert.match(html, /Source des tarifs/);
    assert.match(html, /APRR/);
    assert.match(html, /rel="nofollow noopener"/);
    assert.match(html, /target="_blank"/);
    assert.match(html, /1er février 2026/);
    assert.ok(html.includes(trajet.segments[0].libelle.replace(/&/g, '&amp;').replace(/'/g, '&#x27;')) || html.includes(trajet.segments[0].libelle));
    assert.match(html, /41,30/);
  });

  it('BandeauEstimation affiche « Tarif estimé » et le motif', () => {
    const html = renderToStaticMarkup(React.createElement(BandeauEstimation, { motif: 'Grille SAPN (A13) non intégrée' }));
    assert.match(html, /Tarif estimé/);
    assert.match(html, /Grille SAPN \(A13\) non intégrée/);
  });
});

describe('Trajet sans péage', () => {
  it('EncadreSansPeage affiche le titre et le motif', () => {
    const html = renderToStaticMarkup(React.createElement(EncadreSansPeage, { motif: 'N12, voie express gratuite' }));
    assert.match(html, /Trajet sans péage/);
    assert.match(html, /N12, voie express gratuite/);
  });

  it('la page de rennes-brest affiche « Gratuit », l’encadré et ni sources ni comparatif', async () => {
    const page = await TrajetPage({ params: Promise.resolve({ slug: 'rennes-brest' }) });
    const html = renderToStaticMarkup(page);
    assert.match(html, /Gratuit/);
    assert.match(html, /Trajet sans péage/);
    assert.doesNotMatch(html, /0,00 €\s*<\/strong>/);
    assert.doesNotMatch(html, /Source des tarifs/);
    assert.doesNotMatch(html, /L’alternative gratuite sans péage/);
  });

  it('la page de paris-brest garde les sources et le comparatif', async () => {
    const page = await TrajetPage({ params: Promise.resolve({ slug: 'paris-brest' }) });
    const html = renderToStaticMarkup(page);
    assert.match(html, /Source des tarifs/);
    assert.match(html, /32,30/);
    assert.doesNotMatch(html, /Gratuit/);
  });

  it('le calculateur annonce « Trajet sans péage » avec le motif, comme une mention officielle', () => {
    const res = calculateToll('rennes', 'brest', 'classe1');
    assert.ok(res);
    assert.deepEqual(mentionTarifCalculateur(res), { officiel: true, texte: 'Trajet sans péage : N12, voie express gratuite' });
    assert.equal(mentionSansPeage('x'), 'Trajet sans péage : x');
  });

  it('le calculateur et la carte de la page d’accueil affichent « Gratuit » au lieu du prix', () => {
    const res = calculateToll('nantes', 'rennes', 'classe2');
    const trajet = trajetOuEchec('nantes-rennes');
    assert.ok(res);
    assert.equal(formatPeage(res.peageTotal, res), 'Gratuit');
    assert.equal(formatPeage(trajet.peageClasse1, trajet), 'Gratuit');
  });

  it('le H1 et l’introduction d’un trajet sans péage ne parlent ni de gares ni d’alternative gratuite', async () => {
    const html = renderToStaticMarkup(await TrajetPage({ params: Promise.resolve({ slug: 'rennes-brest' }) }));
    assert.match(html, /Péage Rennes ↔ Brest : trajet gratuit \(2026\)/);
    assert.match(html, /Retrouvez la voie empruntée, la distance et le coût en carburant estimés\./);
    assert.doesNotMatch(html, /gares de péage traversées/);
    assert.doesNotMatch(html, /Informations sur l’axe autoroutier/);
  });
});

describe('Mention de tarif du calculateur', () => {
  it('trajet officiel : source et date', () => {
    const res = calculateToll('paris', 'lyon', 'classe1');
    assert.ok(res);
    const mention = mentionTarifCalculateur(res);
    assert.equal(mention.officiel, true);
    assert.match(mention.texte, /APRR, tarifs au 1er février 2026/);
  });

  it('couple non enregistré : tarif au km de la classe choisie', () => {
    const res = calculateToll('rouen', 'nice', 'classe2');
    assert.ok(res);
    const mention = mentionTarifCalculateur(res);
    assert.equal(mention.officiel, false);
    assert.equal(mention.texte, 'Estimation (≈ 0,137 €/km en classe 2), pas un tarif officiel');
  });

  it('trajet enregistré estimé : motif, sans mention €/km', () => {
    const res = calculateToll('paris', 'toulouse', 'classe1');
    assert.ok(res);
    const mention = mentionTarifCalculateur(res);
    assert.match(mention.texte, /^Tarif estimé : /);
    assert.doesNotMatch(mention.texte, /€\/km/);
  });
});
