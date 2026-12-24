/**
 * O vídeo de um trabalho nas páginas: não conta como um trabalho à parte,
 * vai no pedido certo das aprovações e os avisos dizem que são do vídeo
 * (src/lib/videoDoTrabalho.js e textoDaNotificacao).
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { tradutor } from './mensagens.mjs';
import { textoDaNotificacao } from '../src/lib/notificacoes.js';
import {
  chaveDoPedido, consultarComVideos, contarPedidos, juntarVideos, pedidosDeAprovacao, videoDoPedido,
} from '../src/lib/videoDoTrabalho.js';

const trabalho = (id, status) => ({ id_media_items: id, titulo: `T${id}`, tipo: 'modelo3d', status, id_trabalho: null });
const video = (id, idTrabalho, status, mais) => ({ id_media_items: id, titulo: null, tipo: 'video_gerado', status, id_trabalho: idTrabalho, ...mais });
const pedidos = linhas => pedidosDeAprovacao(juntarVideos(linhas));
const resumo = lista => lista.map(i => [chaveDoPedido(i), i.status, videoDoPedido(i)?.id_media_items ?? null]);

describe('O vídeo de um trabalho nas páginas', () => {
  it('a consulta junta os vídeos aos trabalhos', async () => {
    const pedidas = [];
    const r = await consultarComVideos(async colunas => {
      pedidas.push(colunas);
      return { data: [trabalho(1, 'aprovado'), video(2, 1, 'aprovado'), trabalho(3, 'aprovado')], error: null };
    }, 'titulo');
    assert.deepEqual(pedidas, ['titulo, id_trabalho, url_pequeno']);
    assert.deepEqual(r.data.map(i => [i.id_media_items, i.video?.id_media_items ?? null]), [[1, 2], [3, null]]);
  });

  it('sem a migração, repete sem as colunas do vídeo; outro erro passa para a página', async () => {
    const semMigracao = await consultarComVideos(async colunas => (/id_trabalho/.test(colunas)
      ? { data: null, error: { message: 'column media_items.id_trabalho does not exist' } }
      : { data: [{ id_media_items: 1 }], error: null }), 'titulo');
    assert.deepEqual([semMigracao.error, semMigracao.data.length, semMigracao.data[0].video], [null, 1, null]);

    let vezes = 0;
    const falhou = await consultarComVideos(async () => { vezes += 1; return { data: null, error: { message: 'sem rede' } }; }, 'titulo');
    assert.deepEqual([falhou.error.message, falhou.data, vezes], ['sem rede', [], 1]);
  });
});

describe('Aprovações: o trabalho e o vídeo', () => {
  it('enviados juntos, são um só pedido com o vídeo', () => {
    assert.deepEqual(resumo(pedidos([trabalho(1, 'pendente'), video(2, 1, 'pendente')])), [[1, 'pendente', 2]]);
    assert.deepEqual(resumo(pedidos([trabalho(1, 'aprovado'), video(2, 1, 'aprovado')])), [[1, 'aprovado', 2]]);
  });

  it('o vídeo rejeitado sozinho sai do pedido do trabalho', () => {
    assert.deepEqual(resumo(pedidos([trabalho(1, 'pendente'), video(2, 1, 'rejeitado')])), [[1, 'pendente', null]]);
  });

  it('o vídeo de um trabalho público é um pedido à parte, com o seu estado, data e motivo', () => {
    const lista = pedidos([trabalho(1, 'aprovado'), video(2, 1, 'pendente', { created_at: '2026-12-24' })]);
    assert.deepEqual(resumo(lista), [[1, 'aprovado', null], [2, 'pendente', 2]]);
    assert.deepEqual([lista[1].soVideo, lista[1].titulo, lista[1].created_at], [true, 'T1', '2026-12-24']);
    const [, rejeitado] = pedidos([trabalho(1, 'aprovado'), video(2, 1, 'rejeitado', { motivo_rejeicao: 'Escuro' })]);
    assert.deepEqual([rejeitado.status, rejeitado.motivo_rejeicao], ['rejeitado', 'Escuro']);
  });

  it('os números do início contam pedidos, e não linhas', () => {
    assert.equal(contarPedidos([trabalho(1, 'pendente'), video(2, 1, 'pendente'), video(3, 9, 'pendente'), trabalho(4, 'pendente')]), 3);
    assert.equal(contarPedidos([{ id_media_items: 1 }, { id_media_items: 2 }]), 2, 'sem a migração');
    assert.equal(contarPedidos([]), 0);
  });
});

describe('Avisos sobre o vídeo', () => {
  const dados = { trabalho: 'Robô', modulo: 'Animação', autor: 'Ana', video: true };
  const texto = (tipo, idioma, mais) => textoDaNotificacao({ tipo, dados: { ...dados, ...mais } },
    tradutor('painel.notificacoes', idioma), 'Sem título').mensagem;

  it('dizem que são do vídeo, nos dois idiomas', () => {
    assert.equal(texto('submissao_pendente', 'pt'), 'Ana submeteu o vídeo de "Robô" em Animação.');
    assert.equal(texto('conteudo_aprovado', 'pt'), 'O vídeo de "Robô" foi aprovado em Animação e já está visível na galeria.');
    assert.equal(texto('conteudo_rejeitado', 'pt', { motivo: 'Escuro' }),
      'O vídeo de "Robô" não foi aprovado em Animação. Motivo: Escuro. Podes refazer o vídeo e voltar a submeter.');
    assert.equal(texto('submissao_pendente', 'en'), 'Ana submitted the video of "Robô" in Animação.');
    assert.match(texto('conteudo_rejeitado', 'en', { motivo: 'Dark' }), /^The video of "Robô" was not approved.*make the video again/);
  });
  it('os do trabalho ficam como estavam', () => {
    assert.equal(texto('conteudo_aprovado', 'pt', { video: undefined }), '"Robô" foi aprovado em Animação e já está visível na galeria.');
  });
});
