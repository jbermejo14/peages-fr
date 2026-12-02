import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FooterReseau } from '../components/FooterReseau';
import { RESEAU_ENV, getLiensReseau, getSectionsReseau } from '../lib/reseau';
import { BASE_PATH } from '../lib/site';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reseau-test-'));
const previousEnv = process.env[RESEAU_ENV];
let fileCounter = 0;

/** Escribe un fichero en el directorio temporal (ruta distinta cada vez: el módulo cachea por ruta) y lo activa. */
function useFile(content: string): string {
  fileCounter += 1;
  const filePath = path.join(tmpDir, `red-${fileCounter}.json`);
  fs.writeFileSync(filePath, content);
  process.env[RESEAU_ENV] = filePath;
  return filePath;
}

const SAMPLE = {
  version: 1,
  generado: '2026-12-02',
  secciones: [
    { ruta: BASE_PATH, nombre: 'Propre', descripcion: 'Section propre' },
    { ruta: '/fr/autre', nombre: 'Autre', descripcion: 'Autre section' },
  ],
  enlaces: { '/fr/exemple/page': [{ seccion: '/fr/autre', texto: 'Autre page', href: '/fr/autre/page' }] },
};

describe('réseau Ododex', () => {
  after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  afterEach(() => {
    if (previousEnv === undefined) delete process.env[RESEAU_ENV];
    else process.env[RESEAU_ENV] = previousEnv;
  });

  it('sans variable : listes vides', () => {
    delete process.env[RESEAU_ENV];
    assert.deepEqual(getLiensReseau('/fr/exemple/page'), []);
    assert.deepEqual(getSectionsReseau(), []);
  });

  it('fichier absent : listes vides', () => {
    process.env[RESEAU_ENV] = path.join(tmpDir, 'absent.json');
    assert.deepEqual(getLiensReseau('/fr/exemple/page'), []);
    assert.deepEqual(getSectionsReseau(), []);
  });

  it('JSON invalide : erreur en français', () => {
    useFile('{pas du json');
    assert.throws(() => getSectionsReseau(), /n'est pas un JSON valide .*npm run red:fr/);
  });

  it('version différente : erreur en français', () => {
    useFile(JSON.stringify({ ...SAMPLE, version: 2 }));
    assert.throws(() => getLiensReseau('/fr/exemple/page'), /a la version 2 ; version attendue : 1\./);
  });

  it('clé avec et sans barre finale', () => {
    useFile(JSON.stringify(SAMPLE));
    assert.equal(getLiensReseau('/fr/exemple/page').length, 1);
    assert.equal(getLiensReseau('/fr/exemple/page/').length, 1);
    assert.deepEqual(getLiensReseau('/fr/inconnue'), []);
  });

  it('exclut la section propre', () => {
    useFile(JSON.stringify(SAMPLE));
    assert.deepEqual(getSectionsReseau().map((section) => section.ruta), ['/fr/autre']);
  });

  it('FooterReseau : liste des autres outils sans la section propre', () => {
    useFile(JSON.stringify(SAMPLE));
    const html = renderToStaticMarkup(createElement(FooterReseau));
    assert.match(html, /Les autres outils Ododex/);
    assert.match(html, /<a href="\/fr\/autre"[^>]*>Autre<\/a>/);
    assert.match(html, /: Autre section/);
    assert.doesNotMatch(html, /Section propre/);
  });

  it('FooterReseau : rien sans réseau', () => {
    delete process.env[RESEAU_ENV];
    assert.equal(renderToStaticMarkup(createElement(FooterReseau)), '');
  });
});
