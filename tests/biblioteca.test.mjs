/**
 * Testes da biblioteca no painel: os módulos da pessoa, os filtros e o
 * endereço de cada trabalho no site (src/lib/painel.js e src/lib/trabalhos.js).
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { modulosDaPessoa } from '../src/lib/painel.js';
import { filtrarBiblioteca, linkNoSite, normalizar } from '../src/lib/trabalhos.js';

const modulos = [
  { id_modulo: 1, id_programa: 10 }, { id_modulo: 2, id_programa: 10 }, { id_modulo: 3, id_programa: 20 },
];
const programas = [{ id_programa: 10, codigo: 'ECGM' }, { id_programa: 20, codigo: null }];

describe('Biblioteca: os módulos da pessoa', () => {
  it('o módulo da função, os do programa, ou todos se a função for da entidade', () => {
    const ids = atribuicoes => modulosDaPessoa({ atribuicoes }, modulos).sort();
    assert.deepEqual(ids([{ id_modulo: 2 }]), [2]);
    assert.deepEqual(ids([{ id_programa: 10 }]), [1, 2]);
    assert.deepEqual(ids([{ id_modulo: 3 }, { id_programa: 10 }]), [1, 2, 3]);
    assert.deepEqual(ids([{ id_entidade: 1 }]), [1, 2, 3]);
    assert.deepEqual(ids([]), [], 'sem funções nesta entidade (superadmin, por exemplo)');
    assert.deepEqual(modulosDaPessoa(null, modulos), []);
  });
});

describe('Biblioteca: filtros', () => {
  const itens = [
    { id: 1, id_modulo: 1, titulo: 'Robô industrial', autor: { nome: 'Ana Martins' }, t: 'modelo' },
    { id: 2, id_modulo: 2, titulo: 'Cartaz', autor: { nome: 'Rui Sá' }, t: 'imagem' },
    { id: 3, id_modulo: '3', titulo: 'Animação final', autor: null, t: 'video' },
  ];
  const ids = filtros => filtrarBiblioteca(itens, { tipoDe: i => i.t, ...filtros }).map(i => i.id);

  it('sem filtros, mostra todos', () => assert.deepEqual(ids({}), [1, 2, 3]));
  it('por módulo', () => assert.deepEqual(ids({ idsModulos: [1, 3] }), [1, 3]));
  it('por tipo', () => assert.deepEqual(ids({ tipo: 'video' }), [3]));

  it('procura no título e no autor, sem ligar a acentos nem maiúsculas', () => {
    assert.deepEqual(ids({ texto: 'robo' }), [1]);
    assert.deepEqual(ids({ texto: '  ANIMAÇÃO ' }), [3]);
    assert.deepEqual(ids({ texto: 'sá' }), [2]);
    assert.deepEqual(ids({ texto: 'nada disto' }), []);
  });

  it('os filtros juntam-se', () => assert.deepEqual(ids({ idsModulos: [1, 2], tipo: 'imagem', texto: 'rui' }), [2]));

  it('normalizar', () => assert.equal(normalizar(' Ação Órgão '), 'acao orgao'));
});

describe('Biblioteca: o trabalho no site', () => {
  it('abre a página do módulo com o trabalho aberto', () => {
    assert.equal(linkNoSite({ id_media_items: 34, id_modulo: 2 }, { slugEntidade: 'ipvc', modulos, programas }),
      '/ipvc/ecgm/2?ver=34');
  });

  it('sem módulo, sem programa com código ou sem entidade, não há endereço', () => {
    assert.equal(linkNoSite({ id_media_items: 1, id_modulo: null }, { slugEntidade: 'ipvc', modulos, programas }), null);
    assert.equal(linkNoSite({ id_media_items: 1, id_modulo: 3 }, { slugEntidade: 'ipvc', modulos, programas }), null);
    assert.equal(linkNoSite({ id_media_items: 1, id_modulo: 1 }, { slugEntidade: null, modulos, programas }), null);
    assert.equal(linkNoSite({ id_media_items: 1, id_modulo: 1 }, { slugEntidade: 'ipvc' }), null);
  });
});
