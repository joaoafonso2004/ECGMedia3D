import { it } from 'node:test';
import assert from 'node:assert/strict';
import { CENA_INICIAL, normalizarCena } from '../src/lib/cenaVideo.js';
import { intervaloDaMusica } from '../src/lib/excertoMusica.js';

it('limita o excerto à faixa original e dá a duração selecionada', () => {
  assert.deepEqual(intervaloDaMusica(4, 7, 9), { inicio: 4, fim: 7, duracao: 3, minimo: 0.05 });
  assert.equal(intervaloDaMusica(4, null, 9).fim, 9);
  assert.equal(intervaloDaMusica(18, 30, 9).inicio, 8.95);
  assert.equal(intervaloDaMusica(0.01, 0.02, 0.03).duracao, 0.03);
});

it('guarda o excerto e a preferência de repetição com a cena', () => {
  const nova = { ...CENA_INICIAL, musica: 'ficheiro', musicaInicio: 12.35, musicaFim: 24, musicaRepete: false };
  assert.deepEqual(normalizarCena(JSON.parse(JSON.stringify(nova))), nova);
});
