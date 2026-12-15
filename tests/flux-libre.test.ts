import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { GRATUITE_A14, PAIEMENT_FLUX_LIBRE, gratuiteA14Active, paiementFluxLibrePour } from '../lib/flux-libre';
import { getAllAutoroutes, getTrajetById } from '../lib/peages';
import { getGuideBySlug } from '../lib/guides';
import { EncadrePaiementFluxLibre } from '../components/EncadrePaiementFluxLibre';
import { TableauPortiques } from '../components/TableauPortiques';
import AutoroutePage from '../app/autoroute/[code]/page';
import GuidePage from '../app/guide/[slug]/page';

const HOTES_OFFICIELS = /(^|\.)(sanef\.com|aliae\.com)$/;
const DESCRIPTION_SEO_MIN = 120;
const DESCRIPTION_SEO_MAX = 160;

describe('PAIEMENT_FLUX_LIBRE', () => {
  it('toutes les URL sont en https, sur sanef.com ou aliae.com', () => {
    for (const [code, paiement] of Object.entries(PAIEMENT_FLUX_LIBRE)) {
      for (const adresse of [paiement.urlPaiement, paiement.urlAide]) {
        const url = new URL(adresse);
        assert.equal(url.protocol, 'https:', `${code} ${adresse}`);
        assert.match(url.hostname, HOTES_OFFICIELS, `${code} ${adresse}`);
      }
      assert.equal(paiement.delaiHeures, 72);
      assert.equal(paiement.indemniteEuros, 90);
      assert.ok(paiement.autresMoyens.length > 0);
    }
  });

  it('paiementFluxLibrePour ne reconnaît que les codes connus', () => {
    assert.equal(paiementFluxLibrePour('a13'), 'a13');
    assert.equal(paiementFluxLibrePour('a6'), undefined);
    assert.equal(paiementFluxLibrePour('constructor'), undefined);
  });
});

describe('gratuiteA14Active', () => {
  it('est fausse avant le 16/11/2026, vraie du 16/11/2026 au 31/08/2027, fausse ensuite', () => {
    assert.equal(gratuiteA14Active(new Date('2026-11-15T12:00:00Z')), false);
    assert.equal(gratuiteA14Active(new Date('2026-11-16T00:00:00Z')), true);
    assert.equal(gratuiteA14Active(new Date('2027-08-31T21:59:00Z')), true);
    assert.equal(gratuiteA14Active(new Date('2027-09-01T00:00:00Z')), false);
  });

  it('compare le jour calendaire à Paris, pas en UTC', () => {
    assert.equal(gratuiteA14Active(new Date('2026-11-15T23:30:00Z')), true);
    assert.equal(gratuiteA14Active(new Date('2026-11-15T22:30:00Z')), false);
  });
});

describe('EncadrePaiementFluxLibre', () => {
  it('a13 : lien officiel Sanef, 72 h, 90 €, avertissement et gratuité de l’A14', () => {
    const html = renderToStaticMarkup(React.createElement(EncadrePaiementFluxLibre, { code: 'a13' }));
    assert.match(html, /Payer le péage A13/);
    assert.match(html, /href="https:\/\/www\.sanef\.com\/"/);
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="noopener"/);
    assert.match(html, /72\sh/);
    assert.match(html, /90\s€/);
    assert.match(html, /Ododex n’encaisse aucun paiement/);
    assert.match(html, /Aide officielle/);
  });

  it('a13 : texte de gratuité de l’A14 présent le 15/12/2026, absent le 01/09/2027', () => {
    const pendant = renderToStaticMarkup(React.createElement(EncadrePaiementFluxLibre, { code: 'a13', date: new Date('2026-12-15T12:00:00Z') }));
    const apres = renderToStaticMarkup(React.createElement(EncadrePaiementFluxLibre, { code: 'a13', date: new Date('2027-09-01T12:00:00Z') }));
    assert.match(pendant, /Travaux du tunnel de Saint-Cloud/);
    assert.doesNotMatch(apres, /Travaux du tunnel de Saint-Cloud/);
  });

  it('a79 : lien ALIAE, 72 h, 90 €, avertissement, sans mention de l’A14', () => {
    const html = renderToStaticMarkup(React.createElement(EncadrePaiementFluxLibre, { code: 'a79' }));
    assert.match(html, /Payer le péage A79/);
    assert.match(html, /href="https:\/\/paiement\.aliae\.com\/fr\/"/);
    assert.match(html, /72\sh/);
    assert.match(html, /90\s€/);
    assert.match(html, /Ododex n’encaisse aucun paiement/);
    assert.doesNotMatch(html, /Saint-Cloud/);
  });

  it('GRATUITE_A14 pointe vers une page Sanef', () => {
    assert.match(GRATUITE_A14.url, /^https:\/\/www\.autoroutes\.sanef\.com\//);
  });
});

describe('TableauPortiques', () => {
  it('A13 : 4 portiques, prix au format français, pas de tarif réduit', () => {
    const html = renderToStaticMarkup(React.createElement(TableauPortiques, { autoroute: 'A13' }));
    assert.equal(html.match(/<tbody>[\s\S]*<\/tbody>/)?.[0].match(/<tr/g)?.length, 4);
    assert.match(html, /6,30 €/);
    assert.match(html, /Dozulé/);
    assert.doesNotMatch(html, /tarif réduit/);
    assert.match(html, /1er février 2026/);
  });

  it('A14 : Montesson avec sa ligne de tarif réduit et ses horaires', () => {
    const html = renderToStaticMarkup(React.createElement(TableauPortiques, { autoroute: 'A14' }));
    assert.match(html, /Montesson/);
    assert.match(html, /Montesson, tarif réduit/);
    assert.match(html, /6,60 €/);
    assert.match(html, /de 10 h à 16 h/);
  });
});

describe('Page autoroute et guide du flux libre', () => {
  async function rendreAutoroute(code: string): Promise<string> {
    const element = await AutoroutePage({ params: Promise.resolve({ code }) });
    return renderToStaticMarkup(element);
  }

  it('a13 : encadré avant la fiche, tableau des portiques, prix officiel Paris → Caen', async () => {
    const html = await rendreAutoroute('a13');
    const trajet = getTrajetById('paris-caen');
    assert.ok(trajet?.tarifOfficiel);
    assert.ok(html.indexOf('Payer le péage A13') > 0);
    assert.ok(html.indexOf('Payer le péage A13') < html.indexOf('Longueur'));
    assert.match(html, /Tarifs des portiques A13 et A14 en 2026/);
    assert.match(html, /Paris → Caen/);
    assert.match(html, /18,00 €/);
    assert.match(html, /Trajet complet, classe 1, tarif officiel/);
    assert.doesNotMatch(html, /voies réservées « t 30 »/);
    assert.doesNotMatch(html, /Toutes les gares de péage/);
  });

  it('a79 : encadré ALIAE, pas de tableau de portiques', async () => {
    const html = await rendreAutoroute('a79');
    assert.match(html, /Payer le péage A79/);
    assert.doesNotMatch(html, /Tarifs des portiques/);
    assert.doesNotMatch(html, /Toutes les gares de péage/);
  });

  it('une autoroute à barrières garde la phrase « t 30 » et n’affiche pas d’encadré', async () => {
    const html = await rendreAutoroute('a6');
    assert.match(html, /voies réservées « t 30 »/);
    assert.doesNotMatch(html, /Payer le péage/);
  });

  it('a79 : nom, concessionnaire et description SEO corrigés', () => {
    const a79 = getAllAutoroutes().find((a) => a.code === 'a79');
    assert.equal(a79?.nom, 'A79 - Route Centre-Europe Atlantique (RCEA)');
    assert.equal(a79?.concessionnaire, 'ALIAE (groupe Eiffage)');
    const longueur = a79?.descriptionSeo.length ?? 0;
    assert.ok(longueur >= DESCRIPTION_SEO_MIN && longueur <= DESCRIPTION_SEO_MAX);
    assert.equal(getAllAutoroutes().find((a) => a.code === 'a13')?.tarifMoyenClasse1, 18);
  });

  it('le guide du flux libre affiche les encadrés a13 et a79 ; les autres guides non', async () => {
    const slug = 'peage-flux-libre-sans-barriere-comment-payer';
    const guide = getGuideBySlug(slug);
    assert.deepEqual(guide?.encadresPaiement, ['a13', 'a79']);
    assert.equal(guide?.sections[0].heading, 'Payer maintenant');
    const html = renderToStaticMarkup(await GuidePage({ params: Promise.resolve({ slug }) }));
    assert.match(html, /Payer le péage A13/);
    assert.match(html, /Payer le péage A79/);
    const autre = renderToStaticMarkup(await GuidePage({ params: Promise.resolve({ slug: 'badge-telepeage-ulys-bipandgo-comparatif' }) }));
    assert.doesNotMatch(autre, /Payer le péage/);
  });
});
