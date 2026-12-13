/**
 * A força da música em cada instante (src/lib/ritmoMusica.js), para os
 * objetos do criador de vídeo dançarem com ela.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { forcaDoSom } from '../src/lib/ritmoMusica.js';

const TAXA = 8000;
/** Um som grave de 0,1 s a cada segundo, durante 4 segundos */
const batida = Float32Array.from({ length: TAXA * 4 }, (_, i) => ((i / TAXA) % 1 < 0.1 ? Math.sin((2 * Math.PI * 80 * i) / TAXA) : 0));

describe('Ritmo da música', () => {
  it('é forte na batida e fraca entre batidas', () => {
    const f = forcaDoSom(batida, TAXA);
    for (const t of [0.08, 1.08, 2.08, 3.08]) assert.ok(f(t) > 0.8, `batida aos ${t}`);
    for (const t of [0.8, 1.8, 2.8]) assert.ok(f(t) < 0.1, `silêncio aos ${t}`);
  });

  it('fica sempre entre 0 e 1, mesmo fora da música', () => {
    const f = forcaDoSom(batida, TAXA);
    for (let t = -1; t < 6; t += 0.017) assert.ok(f(t) >= 0 && f(t) <= 1);
    assert.equal(f(100), 0);
  });

  it('o silêncio é zero', () => {
    assert.equal(forcaDoSom(new Float32Array(TAXA), TAXA)(0.5), 0);
    assert.equal(forcaDoSom(new Float32Array(0), TAXA)(0), 0);
  });

  it('um som baixo conta tanto como um alto: o que interessa é o ritmo', () => {
    const baixo = forcaDoSom(batida.map(x => x * 0.05), TAXA);
    assert.ok(baixo(1.08) > 0.8);
  });
});
