/**
 * As imagens que representam os projetos (capaDoProjeto.js) e os destaques da página inicial (destaques.js).
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { imagemDoProjeto, modeloDoProjeto, mosaicoDoPrograma, projetosSemImagem } from '../src/lib/capaDoProjeto.js';
import { escolherDestaques, getDestaques } from '../src/lib/destaques.js';

const F = 'https://ficheiros.test/';
const modelo = nome => ({ tipo: 'modelo3d', url: `${F}${nome}.glb` });
const imagem = nome => ({ tipo: 'imagem', url: `${F}${nome}.webp?v=1` });
const media = (...itens) => itens.map(media_items => ({ media_items }));

describe('A imagem e o modelo de um projeto', () => {
  it('usa o ficheiro do projeto e, se não servir, os anexos', () => {
    const p = { projeto_url: `${F}capa.webp`, media_items: [modelo('a'), imagem('outra')] };
    assert.equal(imagemDoProjeto(p), `${F}capa.webp`);
    assert.equal(modeloDoProjeto(p), `${F}a.glb`);
    const q = { projeto_url: `${F}b.glb`, media_items: [modelo('a'), imagem('anexada')] };
    assert.equal(imagemDoProjeto(q), `${F}anexada.webp?v=1`);
    assert.equal(modeloDoProjeto(q), `${F}b.glb`);
  });

  it('a capa do módulo só serve se for do mesmo modelo', () => {
    const modulo = { modulo_media: media(modelo('Fox'), imagem('raposa')) };
    assert.equal(imagemDoProjeto({ projeto_url: 'https://outro.test/x/fox.glb' }, modulo), `${F}raposa.webp?v=1`);
    assert.equal(imagemDoProjeto({ projeto_url: `${F}lanterna.glb` }, modulo), null);
  });

  it('sem ficheiros, não há imagem nem modelo', () => {
    for (const p of [null, {}, { projeto_url: null, media_items: [] }, { projeto_url: `${F}filme.mp4` }]) {
      assert.equal(imagemDoProjeto(p), null);
      assert.equal(modeloDoProjeto(p), null);
    }
  });
});

describe('Os resultados da pesquisa sem imagem', () => {
  it('só procura a capa dos projetos que vieram sem ela', () => {
    assert.deepEqual(projetosSemImagem([
      { tipo: 'projeto', imagem: null, caminho: '/ipvc/ecgm/2/21' },
      { tipo: 'projeto', imagem: `${F}a.webp`, caminho: '/ipvc/ecgm/2/22' },
      { tipo: 'trabalho', imagem: null, caminho: '/ipvc/ecgm/2?ver=9' },
      { tipo: 'disciplina', imagem: null, caminho: '/ipvc/ecgm/2' },
      { tipo: 'projeto', imagem: null, caminho: null },
    ]), [21]);
    assert.deepEqual(projetosSemImagem(), []);
  });
});

describe('O mosaico do cartão de um programa', () => {
  const projeto = (id, img = `p${id}`) => ({ id_projetos: id, titulo: `P${id}`, projeto_url: img && `${F}${img}.webp` });

  it('mostra um projeto de cada módulo antes de repetir', () => {
    const modulos = [{ projetos: [projeto(1), projeto(2)] }, { projetos: [projeto(3)] }];
    assert.deepEqual(mosaicoDoPrograma(modulos).map(p => p.id), [1, 3, 2]);
    assert.equal(mosaicoDoPrograma(modulos, 2).length, 2);
  });

  it('salta os projetos sem imagem e as imagens repetidas', () => {
    assert.deepEqual(mosaicoDoPrograma([{ projetos: [projeto(1, null), projeto(2, 'x')] }, { projetos: [projeto(3, 'x')] }]).map(p => p.id), [2]);
    assert.deepEqual(mosaicoDoPrograma([]), []);
    assert.deepEqual(mosaicoDoPrograma([{}]), []);
  });
});

describe('Os destaques da página inicial', () => {
  const linha = (id, slug = 'ipvc', extra = {}) => ({
    id_projetos: id, titulo: `Projeto ${id}`, projeto_url: `${F}${id}.webp`, media_items: [modelo(id)],
    modulo: { id_modulo: 7, nome: 'Animação', programa: { codigo: 'ECGM', entidade: { nome: slug, slug } } }, ...extra,
  });
  const ids = lista => lista.map(p => p.id);

  it('mostra os escolhidos, pela ordem em que foram escolhidos', () => {
    const { palco, cartoes } = escolherDestaques([60, 54, 50, 46, 33, 28, 22, 21].map(id => linha(id)));
    assert.deepEqual(ids(palco), [21, 50, 28]);
    assert.deepEqual(ids(cartoes), [22, 54, 33, 46]);
    assert.equal(palco[0].caminho, '/ipvc/ecgm/7/21');
    assert.equal(palco[0].onde, 'Animação · ipvc');
  });

  it('completa com projetos recentes de outras entidades, sem repetir', () => {
    const { palco, cartoes } = escolherDestaques([linha(90), linha(89), linha(88, 'hospital'), linha(87, 'empresa'), linha(21)]);
    assert.deepEqual(ids(palco), [21, 88, 87]);
    assert.deepEqual(ids(cartoes), [90, 89]);
  });

  it('deixa de fora quem não tem modelo ou caminho; no palco, também quem não tem imagem', () => {
    const { palco, cartoes } = escolherDestaques([
      linha(70, 'ipvc', { media_items: [] }),
      linha(71, 'ipvc', { modulo: null }),
      linha(72, 'ipvc', { projeto_url: `${F}72.glb`, media_items: [] }),
    ]);
    assert.deepEqual(ids(palco), []);
    assert.deepEqual(ids(cartoes), [72]);
    assert.deepEqual(escolherDestaques(), { palco: [], cartoes: [] });
  });

  it('se a consulta falhar, a página fica só sem destaques', async t => {
    t.mock.method(console, 'error', () => {});
    const sb = { from: () => ({ select: () => ({ order: async () => ({ data: null, error: { message: 'falhou' } }) }) }) };
    assert.deepEqual(await getDestaques(sb), { palco: [], cartoes: [] });
  });
});
