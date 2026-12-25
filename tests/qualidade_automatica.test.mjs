/**
 * A qualidade do 3D em aparelhos fracos (src/lib/qualidadeAutomatica.js).
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEGRAUS, criarMedidor, degrauAtual, densidade } from '../src/lib/qualidadeAutomatica.js';

/** Passa `segundos` a tantas imagens por segundo e devolve os degraus a que desceu */
function correr(partes, degrau = 0) {
  const descidas = [];
  const medir = criarMedidor(d => descidas.push(d), degrau);
  for (const [ips, segundos] of partes) for (let i = 0; i < ips * segundos; i++) medir(1 / ips);
  return descidas;
}

describe('criarMedidor', () => {
  it('num aparelho que aguenta, não mexe', () => {
    assert.deepEqual(correr([[60, 20]]), []);
    assert.deepEqual(correr([[30, 20]]), []);
  });

  it('um engasgo curto não conta', () => {
    assert.deepEqual(correr([[60, 5], [10, 1.4], [60, 5], [10, 1.4], [60, 5]]), []);
  });

  it('se continua lento, desce um degrau de cada vez, até ao último', () => {
    assert.deepEqual(correr([[15, 4]]), [1]);
    assert.deepEqual(correr([[15, 60]]), [1, 2, 3]);
    assert.equal(degrauAtual(), DEGRAUS.length - 1); // vale para o resto da visita
  });

  it('com o separador escondido (imagens muito espaçadas) não desce', () => {
    assert.deepEqual(correr([[1, 60]]), []);
  });

  it('sem a página em foco, a contagem recomeça', () => {
    const descidas = [];
    const medir = criarMedidor(d => descidas.push(d), 0);
    for (let i = 0; i < 200; i++) medir(i % 20 ? 1 / 15 : 0);
    assert.deepEqual(descidas, []);
  });
});

describe('densidade', () => {
  it('é a do ecrã até ao máximo, e baixa com o degrau', () => {
    assert.equal(densidade(3, 1.5, 0), 1.5);
    assert.equal(densidade(1, 2, 0), 1);
    assert.equal(densidade(2, 2, 1), 1.5);
    assert.equal(densidade(undefined, 2, 0), 1);
  });

  it('nunca fica abaixo de metade', () => {
    assert.equal(densidade(1, 2, 3), 0.5);
    assert.equal(densidade(1, 2, 99), 0.5);
  });
});
