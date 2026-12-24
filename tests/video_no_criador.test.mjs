/**
 * Guardar no trabalho o vídeo feito no criador (src/lib/videoDoTrabalho.js):
 * o que fica na base de dados e o que as páginas oferecem em cada estado.
 * As regras da base de dados estão em video_do_trabalho.test.mjs.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { MENSAGENS } from './mensagens.mjs';
import { cenaDoTrabalho } from '../src/lib/cenasProntas.js';
import { normalizarCena } from '../src/lib/cenaVideo.js';
import {
  acoesDoVideo, bloqueioDoVideo, ficheirosDoTrabalho, guardarVideo, idDoEndereco, juntarVideos, situacaoDoVideo, trabalhoDaCena,
} from '../src/lib/videoDoTrabalho.js';

const ESTADOS = ['pessoal', 'pendente', 'aprovado', 'rejeitado'];
const ADMIN = u(1), PROF = u(2), ALUNA = u(3);

let db, como, um, valor;

before(async () => {
  db = await criarAmbiente();
  ({ como, um, valor } = ajudantes(db));
  await db.exec(`
    create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    insert into entidade (id_entidade, nome, tipo, slug) values (1, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (1, 'ECGM', 1);
    insert into modulo (id_modulo, nome, id_programa) values (1, 'Modelação 3D', 1);
    insert into utilizadores (id_utilizadores, nome) values ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${ALUNA}', 'Ana');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  for (const f of ['20261128_tipos_funcoes.sql', '20261129_motivo_rejeicao.sql', '20261129_trabalhos_autor.sql', '20261206_armazenamento.sql',
    '20261213_links_do_painel.sql', '20261214_avisos_traduzidos.sql', '20261215_capas_estudio.sql', '20261216_perspetiva_generica.sql',
    '20261224_video_do_trabalho.sql']) {
    await db.exec(sql(f));
  }
  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values ($1, $2, 1), ($3, $4, 1)`,
    [PROF, await funcao('professor'), ALUNA, await funcao('aluno')]);
});

/** Um trabalho da aluna com modelo 3D, no estado pedido */
async function trabalho(estado = 'pessoal') {
  const id = (await como(ALUNA, `insert into media_items (titulo, url, tipo, status, id_autor)
    values ('Raposa', 'https://f.exemplo/a.glb', 'modelo3d', 'pessoal', $1) returning id_media_items`, [ALUNA])).rows[0].id_media_items;
  if (estado !== 'pessoal') await como(ALUNA, `update media_items set status = 'pendente', id_modulo = 1 where id_media_items = $1`, [id]);
  if (estado === 'aprovado' || estado === 'rejeitado') {
    await como(PROF, `update media_items set status = $2, motivo_rejeicao = 'Falta a luz.' where id_media_items = $1`, [id, estado]);
  }
  return id;
}
const mudarEstado = (id, estado) => como(ALUNA, `update media_items set status = $2 where id_media_items = $1`, [id, estado]);
const estadoDe = async id => (await um(`select status from media_items where id_media_items = $1`, [id])).status;
const comVideo = async id => ({
  ...await um(`select * from media_items where id_media_items = $1`, [id]),
  video: await um(`select * from media_items where id_trabalho = $1`, [id]) ?? null,
});

/** Um cliente do Supabase ligado à base de dados de teste, só com o que o guardarVideo usa */
function clienteDaAluna() {
  async function correr(texto, valores) {
    try {
      return { data: (await como(ALUNA, texto, valores)).rows, error: null };
    } catch (error) {
      return { data: null, error };
    }
  }
  const insert = linha => {
    const campos = Object.keys(linha);
    return { select: colunas => correr(
      `insert into media_items (${campos.join(', ')}) values (${campos.map((_, i) => `$${i + 1}`).join(', ')}) returning ${colunas}`,
      Object.values(linha)) };
  };
  const update = linha => ({ eq: (coluna, id) => ({ select: colunas => correr(
    `update media_items set ${Object.keys(linha).map((c, i) => `${c} = $${i + 2}`).join(', ')} where ${coluna} = $1 returning ${colunas}`,
    [id, ...Object.values(linha)]) }) });
  return { from: () => ({ insert, update }) };
}
const guardar = async (id, url) => guardarVideo(clienteDaAluna(), { trabalho: await comVideo(id), idUtilizador: ALUNA, url });

describe('Guardar no trabalho o vídeo do criador', () => {
  it('num trabalho pessoal junta o vídeo, e guardar outra vez troca o ficheiro sem criar outro', async () => {
    const t = await trabalho();
    const v = await guardar(t, 'https://f.exemplo/x1.mp4');
    assert.equal(v.status, 'pessoal');
    const outra = await guardar(t, 'https://f.exemplo/x2.mp4');
    assert.equal(outra.id_media_items, v.id_media_items);
    assert.deepEqual([outra.url, outra.url_pequeno], ['https://f.exemplo/x2.mp4', null]);
  });

  it('num trabalho público, o vídeo fica à espera; depois de cancelado, envia-se outra vez', async () => {
    const t = await trabalho('aprovado');
    const v = await guardar(t, 'https://f.exemplo/x1.mp4');
    assert.equal(v.status, 'pendente');
    await assert.rejects(guardar(t, 'https://f.exemplo/x2.mp4'), /cancela primeiro o pedido/);
    await mudarEstado(v.id_media_items, 'pessoal');
    await mudarEstado(v.id_media_items, 'pendente');
    assert.deepEqual([await estadoDe(t), await estadoDe(v.id_media_items)], ['aprovado', 'pendente']);
  });

  it('o que a página bloqueia é o que a base de dados recusa', async () => {
    for (const estado of ESTADOS) {
      const t = await trabalho(estado);
      for (const vez of ['juntar', 'trocar']) {
        const bloqueado = bloqueioDoVideo(await comVideo(t)) !== null;
        const recusado = await guardar(t, `https://f.exemplo/${vez}.mp4`).then(() => false, () => true);
        assert.equal(bloqueado, recusado, `${vez} num trabalho ${estado}`);
      }
    }
  });
});

describe('O vídeo nas páginas do painel', () => {
  const item = (status, video = null, mais = {}) => ({ id_media_items: 1, tipo: 'modelo3d', status, video: video && { id_media_items: 9, status: video }, ...mais });

  it('o vídeo vai com o seu trabalho e não aparece à parte', () => {
    const lista = juntarVideos([
      { id_media_items: 9, id_trabalho: 1 }, { id_media_items: 1, id_trabalho: null }, { id_media_items: 2 }, { id_media_items: 8, id_trabalho: 7 },
    ]);
    assert.deepEqual(lista.map(i => [i.id_media_items, i.video?.id_media_items ?? null]), [[1, 9], [2, null]]);
  });

  it('as ações seguem o estado do trabalho e o do vídeo', () => {
    const acoes = (...a) => acoesDoVideo(item(...a), { podeCriar: true });
    assert.deepEqual(acoes('pessoal'), ['fazer']);
    assert.deepEqual(acoes('pendente'), []);
    assert.deepEqual(acoes('pessoal', 'pessoal'), ['fazer', 'apagar']);
    assert.deepEqual(acoes('pendente', 'pendente'), []);
    assert.deepEqual(acoes('aprovado', 'pendente'), ['cancelar']);
    assert.deepEqual(acoes('aprovado', 'pessoal'), ['enviar', 'fazer', 'apagar']);
    assert.deepEqual(acoes('aprovado', 'rejeitado'), ['fazer', 'apagar']);
    assert.deepEqual(acoesDoVideo(item('pessoal')), [], 'sem a permissão do criador');
    assert.deepEqual(acoes('pessoal', null, { tipo: 'imagem_externa' }), [], 'só com um modelo 3D');
  });

  it('há uma explicação para cada situação, em todos os idiomas, e nenhuma a mais', () => {
    const usadas = new Set(ESTADOS.flatMap(s => [null, ...ESTADOS].map(v => situacaoDoVideo(item(s, v)))));
    for (const idioma of ['pt', 'en']) {
      assert.deepEqual(Object.keys(MENSAGENS[idioma].painel.trabalhos.video.explicacao).sort(), [...usadas].sort());
    }
  });

  it('um trabalho traz todos os seus ficheiros, com os do vídeo', () => {
    assert.deepEqual(ficheirosDoTrabalho({ url: 'a.glb', capa_url: null, video: { url: 'v.mp4', url_pequeno: 'p.mp4' } }), ['a.glb', 'v.mp4', 'p.mp4']);
    assert.deepEqual(ficheirosDoTrabalho({ url: 'a.glb', capa_url: 'c.jpg', video: null }), ['a.glb', 'c.jpg']);
  });

  it('o vídeo guarda-se no trabalho pedido, ou no que tem o modelo da cena', () => {
    const lista = [{ id_media_items: 1 }, { id_media_items: 2 }];
    assert.equal(trabalhoDaCena(lista, { idPedido: 2, idsDoModelo: [1] }).id_media_items, 2);
    assert.equal(trabalhoDaCena(lista, { idsDoModelo: [5, 1] }).id_media_items, 1);
    assert.equal(trabalhoDaCena(lista, { idsDoModelo: [5] }), null);
    assert.equal(trabalhoDaCena(lista), null);
  });

  it('o endereço só aceita um número', () => {
    assert.deepEqual(['12', '0', '-1', '1.5', 'x', '', undefined, ['1', '2']].map(idDoEndereco), [12, null, null, null, null, null, null, null]);
  });

  it('o criador abre com o modelo no estúdio da capa, ou no claro se não houver', () => {
    const cena = cenaDoTrabalho({ id_media_items: 7, titulo: 'Raposa', estudio: 'foco' });
    assert.deepEqual([cena.estudio.id, cena.objetos.length, cena.objetos[0].nome, cena.objetos[0].fonte], ['foco', 1, 'Raposa', { origem: 'biblioteca', id: 7 }]);
    assert.equal(cenaDoTrabalho({ id_media_items: 7, titulo: null, estudio: null }).estudio.id, 'claro');
    assert.deepEqual(normalizarCena(JSON.parse(JSON.stringify(cena))), JSON.parse(JSON.stringify(cena)), 'a cena guarda-se e abre igual');
  });
});
