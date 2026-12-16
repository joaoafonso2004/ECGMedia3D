/**
 * A luz no modelo nos estúdios (src/lib/estudios/luz.js): quanto se baixa a luz a partir da
 * medição com o cartão cinzento, e o que muda no shader dos materiais do modelo.
 * A medição em si precisa de WebGL e vê-se no browser.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { LUZ_CERTA, LUZ_MINIMA, comLuzDoModelo, fatorDaLuz } from '../src/lib/estudios/luz.js';

const muitos = (valor, n = 1000) => Array.from({ length: n }, () => valor);
const quase = (a, b, nome) => assert.ok(Math.abs(a - b) < 1e-9, `${nome ?? ''} ${a} ≠ ${b}`);

describe('fatorDaLuz: quanta luz fica no modelo', () => {
  it('com luz a mais, baixa até ao valor certo', () => {
    quase(fatorDaLuz(muitos(LUZ_CERTA * 10)), 0.1);
  });

  it('com a luz certa ou a menos, não mexe', () => {
    assert.equal(fatorDaLuz(muitos(LUZ_CERTA)), 1);
    assert.equal(fatorDaLuz(muitos(LUZ_CERTA / 4)), 1);
  });

  it('mede a parte mais iluminada (90 %), sem contar os brilhos', () => {
    // 85 % na sombra, 10 % do lado da luz e 5 % de brilhos muito fortes
    const valores = [...muitos(0.05, 850), ...muitos(1.1, 100), ...muitos(50, 50)];
    quase(fatorDaLuz(valores), LUZ_CERTA / 1.1);
  });

  it('não depende da ordem dos píxeis nem os reordena', () => {
    const valores = [3, ...muitos(0.1, 99), 2];
    const copia = [...valores];
    assert.equal(fatorDaLuz(valores), fatorDaLuz([...valores].reverse()));
    assert.deepEqual(valores, copia);
  });

  it('nunca baixa abaixo do mínimo', () => {
    assert.equal(fatorDaLuz(muitos(1e6)), LUZ_MINIMA);
  });

  it('com poucos píxeis do modelo, ou sem luz nenhuma, não mexe', () => {
    assert.equal(fatorDaLuz(muitos(100, 49)), 1);
    assert.equal(fatorDaLuz(muitos(0)), 1);
    assert.equal(fatorDaLuz([]), 1);
  });

  it('cada estúdio pode pedir outro valor', () => {
    quase(fatorDaLuz(muitos(4), 0.4), 0.1);
  });
});

/** Compila o shader como o three.js faz: chama onBeforeCompile com o código do material */
function compilar(material, tipo) {
  const sh = { uniforms: {}, fragmentShader: THREE.ShaderLib[tipo].fragmentShader };
  material.onBeforeCompile(sh, null);
  return sh;
}

describe('comLuzDoModelo: o shader dos materiais do modelo', () => {
  it('multiplica a luz recebida depois da oclusão e antes do vidro', () => {
    const uniforme = { value: 0.3 };
    const m = new THREE.MeshPhysicalMaterial();
    comLuzDoModelo(m, uniforme);
    const sh = compilar(m, 'physical');
    assert.equal(sh.uniforms.luzDoModelo, uniforme);
    assert.match(sh.fragmentShader, /^uniform float luzDoModelo;/);
    const fs = sh.fragmentShader;
    const ao = fs.indexOf('#include <aomap_fragment>');
    const vidro = fs.indexOf('#include <transmission_fragment>');
    for (const termo of ['directDiffuse', 'indirectDiffuse', 'directSpecular', 'indirectSpecular']) {
      const i = fs.indexOf(`reflectedLight.${termo} *= luzDoModelo;`);
      assert.ok(i > ao && i < vidro, termo);
    }
    // O verniz e o veludo só existem com USE_CLEARCOAT e USE_SHEEN
    assert.match(fs, /#ifdef USE_CLEARCOAT\s+clearcoatSpecularDirect \*= luzDoModelo;/);
    assert.match(fs, /#ifdef USE_SHEEN\s+sheenSpecularDirect \*= luzDoModelo;/);
    // A emissão não muda
    assert.doesNotMatch(fs, /totalEmissiveRadiance \*= luzDoModelo/);
  });

  it('não mexe nos materiais sem luz', () => {
    const m = new THREE.MeshBasicMaterial();
    comLuzDoModelo(m, { value: 0.3 });
    const sh = compilar(m, 'basic');
    assert.equal(sh.uniforms.luzDoModelo, undefined);
    assert.equal(sh.fragmentShader, THREE.ShaderLib.basic.fragmentShader);
  });

  it('mantém o que o material já fazia e só se aplica uma vez', () => {
    const m = new THREE.MeshStandardMaterial();
    let antes = 0;
    m.onBeforeCompile = () => { antes++; };
    m.customProgramCacheKey = () => 'penumbra';
    comLuzDoModelo(m, { value: 0.5 });
    comLuzDoModelo(m, { value: 0.5 });
    const sh = compilar(m, 'standard');
    assert.equal(antes, 1);
    assert.equal(sh.fragmentShader.split('reflectedLight.directDiffuse *= luzDoModelo;').length, 2);
    assert.equal(m.customProgramCacheKey(), 'penumbra-luzDoModelo');
  });
});

describe('estudio.json: valores da luz no modelo', () => {
  const ler = nome => JSON.parse(readFileSync(new URL(`../public/estudios/${nome}/estudio.json`, import.meta.url), 'utf8'));

  it('o Vidro escuro deixa um pouco mais de luz (é um estúdio de contraste)', () => {
    assert.ok(ler('escuro').luz_certa > LUZ_CERTA);
  });

  it('os outros usam o valor de base', () => {
    for (const nome of ['claro', 'betao', 'cor', 'foco', 'post']) assert.equal(ler(nome).luz_certa, undefined, nome);
  });
});
