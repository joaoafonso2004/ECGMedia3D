// Presets guardados: os que só estão neste navegador passam para a conta.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { presetsPorMover } from '../src/lib/estudios/presets.js';

describe('presets guardados: do navegador para a conta', () => {
  const locais = [
    { nome: 'Volta lenta', opcoes: { a: 1 } },
    { nome: 'Zoom', opcoes: { a: 2 } },
  ];

  it('passa os que ainda não estão na conta', () => {
    assert.deepEqual(presetsPorMover(locais, []).map(p => p.nome), ['Volta lenta', 'Zoom']);
  });

  it('deixa no navegador os que têm um nome que já existe na conta', () => {
    assert.deepEqual(presetsPorMover(locais, ['Zoom']).map(p => p.nome), ['Volta lenta']);
  });

  it('sem presets no navegador, não há nada para passar', () => {
    assert.deepEqual(presetsPorMover([], ['Zoom']), []);
  });
});
