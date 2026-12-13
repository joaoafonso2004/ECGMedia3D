/**
 * Dividir um modelo em peças (src/lib/pecas.js), para o "abrir em peças" do
 * criador de vídeo.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { centrosDasPecas, encontrarPecas, partirEmCacos } from '../src/lib/pecas.js';

/** Um quadrado (dois triângulos) com o canto em (x, 0, 0) */
const quadrado = x => [x, 0, 0, x + 1, 0, 0, x + 1, 1, 0, x, 1, 0];
const DOIS = { posicoes: [...quadrado(0), ...quadrado(5)], indices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] };

describe('Peças de um modelo', () => {
  it('dois quadrados afastados são duas peças', () => {
    const { peca, total } = encontrarPecas(DOIS.posicoes, DOIS.indices);
    assert.equal(total, 2);
    assert.deepEqual([...peca], [0, 0, 0, 0, 1, 1, 1, 1]);
  });

  it('vértices repetidos no mesmo sítio não separam a peça', () => {
    // O mesmo quadrado, sem índices: os dois triângulos trazem cada um os seus vértices
    const [a, b, c, d] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
    assert.equal(encontrarPecas([a, b, c, a, c, d].flat()).total, 1);
  });

  it('o centro de cada peça é a média dos vértices', () => {
    const c = centrosDasPecas(DOIS.posicoes, encontrarPecas(DOIS.posicoes, DOIS.indices));
    assert.deepEqual([...c], [0.5, 0.5, 0, 5.5, 0.5, 0]);
  });

  it('uma peça só parte-se em cacos, sem cortar triângulos ao meio', () => {
    const tira = Array.from({ length: 40 }, (_, i) => [i, 0, 0, i + 1, 0, 0, i, 1, 0]).flat();
    const { peca, total } = partirEmCacos(tira, 8);
    assert.equal(total, 8);
    assert.equal(peca.length, 120);
    for (let k = 0; k < 40; k++) assert.equal(new Set(peca.slice(k * 3, k * 3 + 3)).size, 1);
  });

  it('um modelo com poucos triângulos dá no máximo um caco por triângulo', () => {
    assert.equal(partirEmCacos([0, 0, 0, 1, 0, 0, 0, 1, 0], 60).total, 1);
    assert.equal(partirEmCacos([], 60).total, 0);
  });
});
