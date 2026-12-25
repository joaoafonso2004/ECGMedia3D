/**
 * Várias animações do ficheiro no mesmo vídeo (src/lib/sequenciaAnimacao.js).
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SEGUINTES, PASSAGEM, animacoesEm, clipesUsados, juntarSeguinte, normalizarSeguintes,
} from '../src/lib/sequenciaAnimacao.js';

const numero = v => (Number.isInteger(v) && v >= -1 ? v : null);
const limpar = lista => normalizarSeguintes(lista, numero, 60);

describe('normalizarSeguintes', () => {
  it('põe por ordem e tira o que não serve', () => {
    assert.deepEqual(limpar([{ t: 4, clipe: 0 }, { t: 2, clipe: 1 }, { t: 0, clipe: 2 }, { t: 3, clipe: 'x' }, null, { clipe: 1 }, { t: 2, clipe: 5 }]),
      [{ t: 2, clipe: 1 }, { t: 4, clipe: 0 }]);
    assert.deepEqual(limpar('andar'), []);
    assert.deepEqual(limpar(undefined), []);
  });

  it('não passa do máximo', () => {
    assert.equal(limpar(Array.from({ length: 30 }, (_, i) => ({ t: i + 1, clipe: 0 }))).length, MAX_SEGUINTES);
  });
});

describe('animacoesEm', () => {
  const seguintes = [{ t: 2, clipe: 1 }, { t: 5, clipe: 2 }];

  it('cada uma começa do princípio no seu instante', () => {
    assert.deepEqual(animacoesEm(0, [], 7), [{ clipe: 0, tempo: 7, peso: 1 }]);
    assert.deepEqual(animacoesEm(0, seguintes, 1.5), [{ clipe: 0, tempo: 1.5, peso: 1 }]);
    assert.deepEqual(animacoesEm(0, seguintes, 4), [{ clipe: 1, tempo: 2, peso: 1 }]);
    assert.deepEqual(animacoesEm(0, seguintes, 6), [{ clipe: 2, tempo: 1, peso: 1 }]);
  });

  it('na passagem são duas, os pesos somam 1 e não há saltos', () => {
    const [antes, depois] = animacoesEm(0, seguintes, 2);
    assert.deepEqual([antes.clipe, antes.tempo, antes.peso], [0, 2, 1]);
    assert.deepEqual([depois.clipe, depois.tempo, depois.peso], [1, 0, 0]);
    let ultimo = 0;
    for (let i = 1; i < 20; i++) {
      const lista = animacoesEm(0, seguintes, 2 + PASSAGEM * i / 20);
      assert.ok(Math.abs(lista.reduce((n, a) => n + a.peso, 0) - 1) < 1e-9);
      assert.ok(lista[1].peso > ultimo && lista[1].peso - ultimo < 0.1);
      ultimo = lista[1].peso;
    }
  });

  it('uma animação mais curta do que a passagem chega a ver-se por inteiro', () => {
    const lista = animacoesEm(0, [{ t: 1, clipe: 1 }, { t: 1.2, clipe: 2 }], 1.1999);
    assert.ok(lista.at(-1).clipe === 1 && lista.at(-1).peso > 0.99);
  });

  it('a mesma animação outra vez recomeça, sem passagem', () => {
    assert.deepEqual(animacoesEm(0, [{ t: 1, clipe: 0 }], 1), [{ clipe: 0, tempo: 0, peso: 1 }]);
  });
});

describe('clipesUsados e juntarSeguinte', () => {
  it('diz quais se usam, sem repetir e sem a "nenhuma"', () => {
    assert.deepEqual(clipesUsados(2, [{ t: 1, clipe: -1 }, { t: 2, clipe: 0 }, { t: 3, clipe: 2 }]), [0, 2]);
    assert.deepEqual(clipesUsados(-1), []);
  });

  it('junta no instante em que o vídeo está, ou no meio do que sobra', () => {
    assert.deepEqual(juntarSeguinte([], 2, 5, 1), [{ t: 2, clipe: 1 }]);
    assert.deepEqual(juntarSeguinte([], 0, 5, 1), [{ t: 2.5, clipe: 1 }]);
    assert.deepEqual(juntarSeguinte([{ t: 3, clipe: 1 }], 3, 5, 2), [{ t: 3, clipe: 1 }, { t: 4, clipe: 2 }]);
    assert.deepEqual(juntarSeguinte([{ t: 3, clipe: 1 }], 1, 5, 2), [{ t: 1, clipe: 2 }, { t: 3, clipe: 1 }]);
  });

  it('sem espaço, fica como está', () => {
    const cheia = [{ t: 4.95, clipe: 1 }];
    assert.equal(juntarSeguinte(cheia, 4.95, 5, 0), cheia);
  });
});
