/**
 * Fórmulas do criador de vídeo (src/lib/formula.js): as contas, os erros em
 * português e a garantia de que uma fórmula nunca corre como código.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FORMULA, calcular, erroDaFormula, lerFormula } from '../src/lib/formula.js';

const conta = (f, t = 0, d = 10) => lerFormula(f)({ t, d });
const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

describe('Fórmulas: as contas', () => {
  it('respeita a ordem das operações e os parênteses', () => {
    perto(conta('2 + 3 * 4'), 14);
    perto(conta('(2 + 3) * 4'), 20);
    perto(conta('10 - 4 - 3'), 3);
    perto(conta('12 / 4 / 3'), 1);
    perto(conta('2 ^ 3 ^ 2'), 512);
    perto(conta('-2 ^ 2'), -4);
    perto(conta('2 * -3'), -6);
    perto(conta('-1 % 4'), 3);
    perto(conta('.5 + 1.25'), 1.75);
  });

  it('conhece o tempo (t), a duração (d) e a parte do vídeo que já passou (p)', () => {
    perto(conta('t', 3), 3);
    perto(conta('d - t', 3, 8), 5);
    perto(conta('p', 2, 8), 0.25);
    perto(conta('p', 2, 0), 0);
    perto(lerFormula('1 + som')({ t: 1, d: 2, som: 0.5 }), 1.5);
  });

  it('tem as funções da matemática, também com os nomes portugueses', () => {
    perto(conta('sin(pi / 2) + cos(0)'), 2);
    perto(conta('sen(t)', 1), Math.sin(1));
    perto(conta('raiz(9) + abs(-2)'), 5);
    perto(conta('max(1, 5, 3) - min(4, 2)'), 3);
    perto(conta('clamp(t, 0, 2)', 9), 2);
    perto(conta('step(2, t)', 1.9), 0);
    perto(conta('step(2, t)', 2), 1);
    perto(conta('suave(0, 4, t)', 2), 0.5);
  });

  it('uma conta impossível dá zero, para não estragar o vídeo', () => {
    assert.equal(conta('1 / t', 0), 0);
    assert.equal(conta('0 / 0'), 0);
    assert.equal(conta('(0 - 8) ^ 0.5'), 0);
  });
});

describe('Fórmulas: o que não serve', () => {
  it('diz o que está errado, em português', () => {
    assert.match(erroDaFormula(''), /Falta a fórmula/);
    assert.match(erroDaFormula('sin(t'), /parêntese/);
    assert.match(erroDaFormula('2 *'), /incompleta/);
    assert.match(erroDaFormula('banana(t)'), /Não conheço "banana"/);
    assert.match(erroDaFormula('2 t'), /Não esperava "t"/);
    assert.match(erroDaFormula('sin(1, 2)'), /leva 1 valor\./);
    assert.match(erroDaFormula('t $ 2'), /Não percebo "\$"/);
    assert.match(erroDaFormula(`t${' + 1'.repeat(MAX_FORMULA)}`), /no máximo/);
    assert.equal(erroDaFormula('3 * cos(2 * t)'), null);
  });

  it('não corre código nem chega a nada fora da lista', () => {
    for (const f of [
      'alert(1)', 'constructor', 'toString(1)', '__proto__', 'this', 'window.location', 't.constructor', 'hasOwnProperty(1)',
      'fetch("x")', 't = 2', 't; t', '`t`', '[1]', '{}', 'sin.constructor(1)', '() => 1',
    ]) {
      assert.ok(erroDaFormula(f), f);
      assert.equal(calcular(f, { t: 1, d: 1 }), null, f);
    }
  });
});
