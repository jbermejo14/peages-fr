import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { calculateToll, getTrajetById } from '../lib/peages';
import { SourcesTarifs, formatDateTarifs, formatKm, mentionTarifCalculateur } from '../components/SourcesTarifs';
import { BandeauEstimation } from '../components/BandeauEstimation';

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
    const res = calculateToll('paris', 'rouen', 'classe1');
    assert.ok(res);
    const mention = mentionTarifCalculateur(res);
    assert.match(mention.texte, /^Tarif estimé : /);
    assert.doesNotMatch(mention.texte, /€\/km/);
  });
});
