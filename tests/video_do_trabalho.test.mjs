/**
 * O vídeo de um trabalho (migração 20261224_video_do_trabalho.sql): a quem
 * pertence, quando vai com o trabalho e quando pede aprovação sozinho, quem
 * o vê, e os avisos que gera.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';

const ADMIN = u(1), PROF = u(2), ALUNA = u(3), COLEGA = u(4), PROF2 = u(5);
const M1 = 1, M2 = 2;
const MIGRACAO = '20261224_video_do_trabalho.sql';

let db, como, tenta, um, todos, valor, n = 0;

/** Um trabalho com modelo 3D no estado pedido, criado como o site o faz */
async function trabalho(estado = 'pessoal', { autor = ALUNA, titulo = `Robô ${++n}`, modulo = M1 } = {}) {
  const id = (await como(autor,
    `insert into media_items (titulo, url, tipo, status, id_autor) values ($1, 'https://f.exemplo/a.glb', 'modelo3d', 'pessoal', $2)
     returning id_media_items`, [titulo, autor])).rows[0].id_media_items;
  if (estado !== 'pessoal') await enviar(autor, id, modulo);
  if (estado === 'aprovado') await decidir(PROF, id, 'aprovado');
  if (estado === 'rejeitado') await decidir(PROF, id, 'rejeitado');
  return id;
}
const enviar = (quem, id, modulo = M1) =>
  como(quem, `update media_items set status = 'pendente', id_modulo = $2 where id_media_items = $1`, [id, modulo]);
const decidir = (quem, id, estado, motivo = estado === 'rejeitado' ? 'Falta a luz.' : null) =>
  como(quem, `update media_items set status = $2, motivo_rejeicao = $3 where id_media_items = $1`, [id, estado, motivo]);
const mudarEstado = (quem, id, estado) => como(quem, `update media_items set status = $2 where id_media_items = $1`, [id, estado]);

/** Junta um vídeo ao trabalho; devolve o id do vídeo */
const juntar = async (quem, idTrabalho, mais = {}) => {
  const linha = { url: 'https://f.exemplo/v1.mp4', url_pequeno: 'https://f.exemplo/v1p.mp4', tipo: 'video_gerado',
    status: 'pessoal', id_autor: quem, id_trabalho: idTrabalho, ...mais };
  const colunas = Object.keys(linha);
  return (await como(quem, `insert into media_items (${colunas}) values (${colunas.map((_, i) => `$${i + 1}`)}) returning id_media_items`,
    Object.values(linha))).rows[0].id_media_items;
};
const trocar = (quem, id, url = 'https://f.exemplo/v2.mp4') => como(quem, `update media_items set url = $2 where id_media_items = $1`, [id, url]);

const linha = id => um(`select * from media_items where id_media_items = $1`, [id]);
const estado = async id => (await linha(id)).status;
/** [trabalho, vídeo] */
const estados = async (t, v) => [await estado(t), await estado(v)];
const publico = async id => (await como(null, `select 1 from media_items where id_media_items = $1`, [id])).rows.length === 1;
const avisos = id => todos(`select id_destinatario as para, tipo, mensagem, lida, dados from notificacoes
  where id_media_items = $1 order by id_notificacao`, [id]);

before(async () => {
  db = await criarAmbiente();
  ({ como, tenta, um, todos, valor } = ajudantes(db));
  await db.exec(`
    create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    insert into entidade (id_entidade, nome, tipo, slug) values (1, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (1, 'ECGM', 1);
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', 1), (${M2}, 'Animação', 1);
    insert into utilizadores (id_utilizadores, nome) values
      ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${ALUNA}', 'Ana'), ('${COLEGA}', 'Rui'), ('${PROF2}', 'Prof de Animação');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  for (const f of ['20261128_tipos_funcoes.sql', '20261129_motivo_rejeicao.sql', '20261129_trabalhos_autor.sql', '20261206_armazenamento.sql',
    '20261213_links_do_painel.sql', '20261214_avisos_traduzidos.sql', '20261215_capas_estudio.sql', '20261216_perspetiva_generica.sql']) {
    await db.exec(sql(f));
  }
  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  const [professor, aluno] = [await funcao('professor'), await funcao('aluno')];
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, ${M1}), ($3, $4, ${M1}), ($3, $4, ${M2}), ($5, $4, ${M1}), ($6, $2, ${M2})`, [PROF, professor, ALUNA, aluno, COLEGA, PROF2]);

  await db.exec(sql(MIGRACAO));
  await db.exec(sql(MIGRACAO)); // pode ser corrida mais do que uma vez
});

describe('O vídeo de um trabalho: a ligação', () => {
  it('fica com o autor e o módulo do trabalho, sem título nem capa seus', async () => {
    const t = await trabalho('aprovado');
    const v = await linha(await juntar(ALUNA, t, { titulo: 'Outro nome', descricao: 'x', capa_url: 'https://f.exemplo/c.jpg', id_modulo: M2 }));
    assert.deepEqual([v.id_autor, v.id_modulo, v.titulo, v.descricao, v.capa_url], [ALUNA, M1, null, null, null]);
    assert.equal(v.url_pequeno, 'https://f.exemplo/v1p.mp4');
  });

  it('há um só vídeo por trabalho', async () => {
    const t = await trabalho();
    await juntar(ALUNA, t);
    await assert.rejects(juntar(ALUNA, t), /media_items_um_video_por_trabalho/);
  });

  it('apagar o trabalho apaga o vídeo; apagar o vídeo deixa o trabalho', async () => {
    const [t1, t2] = [await trabalho('aprovado'), await trabalho('aprovado')];
    const [v1, v2] = [await juntar(ALUNA, t1), await juntar(ALUNA, t2)];
    await como(ALUNA, `delete from media_items where id_media_items = $1`, [t1]);
    assert.equal(await linha(v1), undefined);
    await como(ALUNA, `delete from media_items where id_media_items = $1`, [v2]);
    assert.deepEqual([await linha(v2), await estado(t2)], [undefined, 'aprovado']);
  });

  it('só o autor do trabalho lhe junta ou troca o vídeo', async () => {
    const t = await trabalho('aprovado');
    await assert.rejects(juntar(COLEGA, t), /a um trabalho teu/);
    await assert.rejects(juntar(COLEGA, t, { id_autor: ALUNA }), /a um trabalho teu/);
    await assert.rejects(juntar(PROF, t), /a um trabalho teu/);
    await assert.rejects(juntar(ALUNA, 999999), /a um trabalho teu/);
    const v = await juntar(ALUNA, t);
    await assert.rejects(trocar(PROF, v), /Só o autor/, 'quem aprova decide, mas não troca o ficheiro');
    assert.equal(await tenta(COLEGA, `delete from media_items where id_media_items = $1`, [v]), false);
    assert.equal(await tenta(null, `delete from media_items where id_media_items = $1`, [v]), false);
  });

  it('não se liga ao conteúdo oficial, a outro vídeo, nem muda de trabalho', async () => {
    const oficial = await valor(`insert into media_items (titulo, tipo, id_autor, id_modulo) values ('Oficial', 'modelo3d', $1, ${M1}) returning id_media_items`, [ALUNA]);
    await assert.rejects(juntar(ALUNA, oficial), /a um trabalho teu/);
    const [t, outro] = [await trabalho(), await trabalho()];
    const v = await juntar(ALUNA, t);
    await assert.rejects(juntar(ALUNA, v), /a um trabalho teu/);
    for (const novo of [outro, null]) {
      await assert.rejects(como(ALUNA, `update media_items set id_trabalho = $2 where id_media_items = $1`, [v, novo]), /não muda de trabalho/);
    }
    await assert.rejects(como(ALUNA, `update media_items set id_trabalho = $2 where id_media_items = $1`, [outro, t]), /não muda de trabalho/);
  });

  it('tem de ser um vídeo com ficheiro, e a versão pequena só existe nos vídeos dos trabalhos', async () => {
    const t = await trabalho();
    for (const mau of [{ tipo: 'gif_gerado' }, { tipo: 'modelo3d' }, { tipo: null }, { url: null }]) {
      await assert.rejects(juntar(ALUNA, t, mau), /media_items_video_do_trabalho/, JSON.stringify(mau));
    }
    await assert.rejects(como(ALUNA, `update media_items set url_pequeno = 'https://f.exemplo/x.mp4' where id_media_items = $1`, [t]),
      /media_items_video_do_trabalho/);
    const v = await juntar(ALUNA, t);
    await assert.rejects(como(ADMIN, `update media_items set status = null where id_media_items = $1`, [v]));
  });
});

describe('O vídeo feito antes de enviar vai com o trabalho', () => {
  it('um só pedido e um só aviso; aprovar o trabalho aprova o vídeo', async () => {
    const t = await trabalho();
    const v = await juntar(ALUNA, t, { status: 'aprovado' });
    assert.equal(await estado(v), 'pessoal', 'o estado pedido não conta');
    assert.equal(await tenta(PROF, `select 1 from media_items where id_media_items = $1`, [v]), false, 'ainda só a autora o vê');

    await enviar(ALUNA, t);
    assert.deepEqual(await estados(t, v), ['pendente', 'pendente']);
    assert.deepEqual([(await linha(v)).id_modulo, await publico(v)], [M1, false]);
    assert.equal(await tenta(PROF, `select 1 from media_items where id_media_items = $1`, [v]), true, 'quem aprova vê-o');
    assert.deepEqual([(await avisos(t)).length, (await avisos(v)).length], [1, 0]);

    await decidir(PROF, t, 'aprovado');
    assert.deepEqual(await estados(t, v), ['aprovado', 'aprovado']);
    assert.equal(await publico(v), true);
    assert.equal((await linha(v)).decidido_por, PROF);
    assert.deepEqual([(await avisos(t)).map(a => a.tipo), await avisos(v)], [['submissao_pendente', 'conteudo_aprovado'], []]);
  });

  it('rejeitar o trabalho devolve os dois; corrigido e reenviado, vão outra vez juntos', async () => {
    const t = await trabalho();
    const v = await juntar(ALUNA, t);
    await enviar(ALUNA, t);
    await decidir(PROF, t, 'rejeitado');
    assert.deepEqual(await estados(t, v), ['rejeitado', 'pessoal']);
    await trocar(ALUNA, v);
    assert.equal(await estado(v), 'pessoal');
    await enviar(ALUNA, t);
    assert.deepEqual(await estados(t, v), ['pendente', 'pendente']);
  });

  it('quem aprova pode rejeitar só o vídeo, e aprovar o trabalho a seguir não o publica', async () => {
    const t = await trabalho('pessoal', { titulo: 'Farol' });
    const v = await juntar(ALUNA, t);
    await enviar(ALUNA, t);
    await assert.rejects(decidir(PROF, v, 'rejeitado', ''), /motivo/);
    await decidir(PROF, v, 'rejeitado', 'Está muito escuro.');
    await decidir(PROF, t, 'aprovado');
    assert.deepEqual(await estados(t, v), ['aprovado', 'rejeitado']);
    assert.deepEqual([(await linha(v)).motivo_rejeicao, await publico(t), await publico(v)], ['Está muito escuro.', true, false]);
    assert.deepEqual((await avisos(v)).map(a => [a.para, a.tipo, a.mensagem]), [[ALUNA, 'conteudo_rejeitado',
      'O vídeo de "Farol" não foi aprovado em Modelação 3D. Motivo: Está muito escuro. Podes refazer o vídeo e voltar a submeter.']]);
  });

  it('um vídeo rejeitado não volta com o trabalho sem ser refeito', async () => {
    const t = await trabalho();
    const v = await juntar(ALUNA, t);
    await enviar(ALUNA, t);
    await decidir(PROF, v, 'rejeitado');
    await decidir(PROF, t, 'rejeitado');
    await enviar(ALUNA, t);
    assert.deepEqual(await estados(t, v), ['pendente', 'rejeitado']);
  });

  it('o vídeo não se aprova nem se envia sem o trabalho', async () => {
    const t = await trabalho();
    const v = await juntar(ALUNA, t);
    for (const e of ['pendente', 'aprovado']) await assert.rejects(mudarEstado(ALUNA, v, e), /com o trabalho/);
    await enviar(ALUNA, t);
    await assert.rejects(decidir(PROF, v, 'aprovado'), /com o trabalho/);
    await assert.rejects(decidir(ADMIN, v, 'aprovado'), /com o trabalho/);
    assert.equal(await publico(v), false);
  });

  it('com o pedido à espera, não se junta nem se troca o vídeo; cancelado, já se pode', async () => {
    const [t, semVideo] = [await trabalho(), await trabalho('pendente')];
    const v = await juntar(ALUNA, t);
    await enviar(ALUNA, t);
    await assert.rejects(trocar(ALUNA, v), /cancela primeiro/);
    await assert.rejects(juntar(ALUNA, semVideo), /cancela primeiro/);
    await assert.rejects(como(ALUNA, `update media_items set url_pequeno = 'https://f.exemplo/outro.mp4' where id_media_items = $1`, [v]), /cancela primeiro/);
    await mudarEstado(ALUNA, t, 'pessoal');
    assert.deepEqual(await estados(t, v), ['pessoal', 'pessoal']);
    await trocar(ALUNA, v);
    assert.equal((await linha(v)).url, 'https://f.exemplo/v2.mp4');
  });

  it('a autora pode tirar o vídeo do pedido, e então não é aprovado com o trabalho', async () => {
    const t = await trabalho();
    const v = await juntar(ALUNA, t);
    await enviar(ALUNA, t);
    await mudarEstado(ALUNA, v, 'pessoal');
    await assert.rejects(mudarEstado(ALUNA, v, 'pendente'), /com o trabalho/);
    await decidir(PROF, t, 'aprovado');
    assert.deepEqual(await estados(t, v), ['aprovado', 'pessoal']);
  });
});

describe('O vídeo feito depois, num trabalho publicado', () => {
  it('só o vídeo espera, e o trabalho continua público', async () => {
    const t = await trabalho('aprovado', { titulo: 'Moinho' });
    const v = await juntar(ALUNA, t);
    assert.deepEqual(await estados(t, v), ['aprovado', 'pendente']);
    assert.deepEqual([await publico(t), await publico(v)], [true, false]);
    const [pedido] = await avisos(v);
    assert.deepEqual(pedido, { para: PROF, tipo: 'submissao_pendente', mensagem: 'Ana submeteu o vídeo de "Moinho" em Modelação 3D.', lida: false,
      dados: { autor: 'Ana', trabalho: 'Moinho', modulo: 'Modelação 3D', video: true } });

    await decidir(PROF, v, 'aprovado');
    assert.equal(await publico(v), true);
    const [lido, aprovado] = await avisos(v);
    assert.equal(lido.lida, true);
    assert.deepEqual([aprovado.para, aprovado.mensagem],
      [ALUNA, 'O vídeo de "Moinho" foi aprovado em Modelação 3D e já está visível na galeria.']);
  });

  it('rejeitado: a autora vê o motivo, refaz, e volta a pedir', async () => {
    const t = await trabalho('aprovado');
    const v = await juntar(ALUNA, t);
    await decidir(PROF, v, 'rejeitado', 'Muito rápido.');
    assert.equal(await estado(t), 'aprovado');
    await trocar(ALUNA, v);
    const depois = await linha(v);
    assert.deepEqual([depois.status, depois.motivo_rejeicao, depois.decidido_por], ['pendente', null, null]);
    assert.equal((await avisos(v)).filter(a => a.tipo === 'submissao_pendente').length, 2);
  });

  it('trocar um vídeo aprovado tira-o do site até ser aprovado; a versão pequena também conta', async () => {
    for (const coluna of ['url', 'url_pequeno']) {
      const t = await trabalho('aprovado');
      const v = await juntar(ALUNA, t);
      await decidir(PROF, v, 'aprovado');
      await como(ALUNA, `update media_items set ${coluna} = 'https://f.exemplo/v3.mp4', status = 'aprovado' where id_media_items = $1`, [v]);
      assert.deepEqual([await estado(v), await publico(v), await publico(t)], ['pendente', false, true], coluna);
      assert.deepEqual((await avisos(v)).map(x => [x.para, x.tipo, x.lida]), [[PROF, 'submissao_pendente', true],
        [ALUNA, 'conteudo_aprovado', false], [PROF, 'submissao_pendente', false]], 'quem aprova é avisado outra vez');
    }
  });

  it('com o vídeo à espera, troca-se depois de cancelar', async () => {
    const t = await trabalho('aprovado');
    const v = await juntar(ALUNA, t);
    await assert.rejects(trocar(ALUNA, v), /cancela primeiro/);
    await mudarEstado(ALUNA, v, 'pessoal');
    assert.equal((await avisos(v))[0].lida, true, 'o pedido deixa de estar por ler');
    await trocar(ALUNA, v);
    assert.equal(await estado(v), 'pendente');
  });

  it('só quem aprova neste módulo decide', async () => {
    const t = await trabalho('aprovado');
    const v = await juntar(ALUNA, t);
    for (const quem of [ALUNA, COLEGA, PROF2, null]) {
      assert.equal(await tenta(quem, `update media_items set status = 'aprovado' where id_media_items = $1`, [v]), false);
    }
    assert.equal(await tenta(PROF, `update media_items set status = 'aprovado' where id_media_items = $1`, [v]), true);
  });

  it('quem aprova no módulo publica logo o vídeo de um trabalho seu', async () => {
    const t = await trabalho('pessoal', { autor: PROF });
    const v = await juntar(PROF, t);
    await como(PROF, `update media_items set status = 'aprovado', id_modulo = ${M1} where id_media_items = $1`, [t]);
    assert.deepEqual(await estados(t, v), ['aprovado', 'aprovado'], 'feito antes');
    await trocar(PROF, v);
    assert.equal(await estado(v), 'aprovado', 'trocado');
    const t2 = await trabalho('pessoal', { autor: PROF });
    await como(PROF, `update media_items set status = 'aprovado', id_modulo = ${M1} where id_media_items = $1`, [t2]);
    assert.equal(await estado(await juntar(PROF, t2)), 'aprovado', 'feito depois');
    assert.deepEqual([...await avisos(t), ...await avisos(v), ...await avisos(t2)], []);
  });
});

describe('Um vídeo nunca fica público sem o trabalho', () => {
  it('retirar, voltar a enviar ou rejeitar o trabalho leva o vídeo', async () => {
    const publicados = async () => {
      const t = await trabalho('aprovado');
      const v = await juntar(ALUNA, t);
      await decidir(PROF, v, 'aprovado');
      return [t, v];
    };
    let [t, v] = await publicados();
    await mudarEstado(ALUNA, t, 'pessoal');
    assert.deepEqual(await estados(t, v), ['pessoal', 'pessoal']);
    await enviar(ALUNA, t);
    assert.deepEqual(await estados(t, v), ['pendente', 'pendente']);

    [t, v] = await publicados();
    await mudarEstado(ALUNA, t, 'pendente');
    assert.deepEqual([...await estados(t, v), await publico(v)], ['pendente', 'pendente', false]);

    [t, v] = await publicados();
    await decidir(PROF, t, 'rejeitado');
    assert.deepEqual([...await estados(t, v), await publico(v)], ['rejeitado', 'pessoal', false]);
  });

  it('retirar o trabalho com o vídeo à espera fecha o pedido do vídeo', async () => {
    const t = await trabalho('aprovado');
    const v = await juntar(ALUNA, t);
    await mudarEstado(ALUNA, t, 'pessoal');
    assert.deepEqual([await estado(v), (await avisos(v)).map(a => a.lida)], ['pessoal', [true]]);
  });

  it('o vídeo muda de módulo com o trabalho', async () => {
    const t = await trabalho();
    const v = await juntar(ALUNA, t);
    await enviar(ALUNA, t, M2);
    assert.equal((await linha(v)).id_modulo, M2);
    assert.equal(await tenta(PROF, `select 1 from media_items where id_media_items = $1`, [v]), false);
    await decidir(PROF2, t, 'aprovado');
    assert.equal(await estado(v), 'aprovado');
  });

  it('corrigir o título do trabalho não mexe no vídeo', async () => {
    const t = await trabalho('aprovado');
    const v = await juntar(ALUNA, t);
    await decidir(PROF, v, 'aprovado');
    const antes = await linha(v);
    await como(PROF, `update media_items set titulo = 'Corrigido' where id_media_items = $1`, [t]);
    assert.deepEqual(await linha(v), antes);
  });

  it('ninguém chama diretamente as funções das regras', async () => {
    for (const f of ['acertar_video_do_trabalho', 'video_acompanha_trabalho', 'bloquear_trabalho_em_decisao', 'notificar_estado_media']) {
      assert.equal(await valor(`select has_function_privilege('authenticated', 'public.${f}()', 'execute')`), false, f);
    }
  });
});

describe('O resto fica como estava', () => {
  it('as regras e os avisos dos trabalhos sem vídeo não mudam', async () => {
    const t = await trabalho('pendente', { titulo: 'Vaso' });
    await assert.rejects(como(ALUNA, `update media_items set titulo = 'Outro' where id_media_items = $1`, [t]), /retira-o primeiro/);
    await decidir(PROF, t, 'rejeitado', 'Falta a textura.');
    assert.deepEqual((await avisos(t)).map(a => [a.mensagem, a.dados]), [
      ['Ana submeteu "Vaso" em Modelação 3D.', { autor: 'Ana', trabalho: 'Vaso', modulo: 'Modelação 3D' }],
      ['"Vaso" não foi aprovado em Modelação 3D. Motivo: Falta a textura. Podes rever o trabalho e voltar a submeter.',
        { trabalho: 'Vaso', modulo: 'Modelação 3D', motivo: 'Falta a textura' }]]);
  });

  it('os vídeos soltos continuam a guardar-se nos trabalhos da pessoa', async () => {
    const v = (await como(ALUNA, `insert into media_items (titulo, tipo, url, id_autor, status)
      values ('Solto', 'video_gerado', 'https://f.exemplo/s.mp4', $1, 'pessoal') returning id_media_items`, [ALUNA])).rows[0].id_media_items;
    assert.deepEqual([(await linha(v)).titulo, await estado(v)], ['Solto', 'pessoal']);
    await enviar(ALUNA, v);
    assert.equal(await estado(v), 'pendente');
  });
});
