/**
 * O contraste das cores de globals.css: o texto pequeno passa o mínimo de 4,5:1 (WCAG 2.1, nível AA)
 * nos dois modos.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(import.meta.dirname, '..', 'src', 'app', 'globals.css'), 'utf8');
const cores = bloco => Object.fromEntries([...bloco.matchAll(/--((?:text-)?color-[\w-]+):\s*(#[0-9a-f]{6});/g)].map(m => [m[1], m[2]]));
const claro = cores(css.match(/@theme \{[^}]*\}/)[0]);
const escuro = { ...claro, ...cores(css.match(/html\.dark \{[^}]*\}/)[0]) };

const luminancia = cor => [1, 3, 5].map(i => parseInt(cor.slice(i, i + 2), 16) / 255)
  .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((soma, c, i) => soma + c * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (a, b) => {
  const [maior, menor] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
};

for (const [modo, c] of Object.entries({ claro, escuro })) {
  describe(`Contraste no modo ${modo}`, () => {
    for (const texto of ['color-tinta', 'color-tinta-2', 'color-cinza', 'text-color-acao']) {
      for (const fundo of ['color-papel', 'color-superficie', 'color-mosaico']) {
        it(`${texto} sobre ${fundo}`, () => {
          const r = contraste(c[texto], c[fundo]);
          assert.ok(r >= 4.5, `${r.toFixed(2)}:1`);
        });
      }
    }
    for (const fundo of ['color-acao', 'color-acao-escuro']) {
      it(`texto branco sobre ${fundo}`, () => {
        const r = contraste('#ffffff', c[fundo]);
        assert.ok(r >= 4.5, `${r.toFixed(2)}:1`);
      });
    }
  });
}
