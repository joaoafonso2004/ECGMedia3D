/**
 * Notificações com links para o painel único (migração 20261213_links_do_painel.sql):
 * as novas apontam para /painel/aprovacoes e /painel/trabalhos, e as que
 * já estavam guardadas com os links das páginas antigas passam também.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { PAGINAS_DA_GESTAO, PAGINAS_DO_ALUNO } from '../next.config.mjs';

const ADMIN = u(1), PROF = u(2), ALUNA = u(3);
const ESCOLA = 1, P1 = 1, M1 = 1, M_SEM_PROF = 2;

let db, como, todos, valor;

const linksDe = async (uid, id) => (await todos(
  `select tipo, link from notificacoes where id_destinatario = $1 and id_media_items = $2 order by id_notificacao`,
  [uid, id]));

async function novoTrabalho(titulo, modulo = M1) {
  return (await como(ALUNA,
    `insert into media_items (titulo, status, id_autor, id_modulo) values ($1, 'pessoal', $2, $3) returning id_media_items`,
    [titulo, ALUNA, modulo])).rows[0].id_media_items;
}
const mudar = (quem, id, mais) => como(quem, `update media_items set ${mais} where id_media_items = $1`, [id]);

before(async () => {
  db = await criarAmbiente();
  ({ como, todos, valor } = ajudantes(db));
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (${ESCOLA}, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (${P1}, 'ECGM', ${ESCOLA});
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', ${P1}), (${M_SEM_PROF}, 'Animação', ${P1});
    insert into utilizadores (id_utilizadores, nome) values ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${ALUNA}', 'Ana');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));
  await db.exec(sql('20261129_motivo_rejeicao.sql'));

  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values ($1, $2, ${M1}), ($3, $4, ${M1}), ($3, $4, ${M_SEM_PROF})`,
    [PROF, await funcao('professor'), ALUNA, await funcao('aluno')]);

  // Notificações guardadas antes da migração, com os links antigos
  const antigo = await novoTrabalho('Antigo');
  await mudar(ALUNA, antigo, `status = 'pendente'`);
  await mudar(PROF, antigo, `status = 'aprovado'`);
  assert.deepEqual((await linksDe(PROF, antigo)).map(n => n.link), ['/gestor/aprovacoes']);
  assert.deepEqual((await linksDe(ALUNA, antigo)).map(n => n.link), ['/utilizador/biblioteca']);

  await db.exec(sql('20261213_links_do_painel.sql'));
  await db.exec(sql('20261213_links_do_painel.sql')); // pode ser corrida mais do que uma vez
});

describe('Notificações: links para o painel único', () => {
  it('as notificações já guardadas passam para as páginas do painel', async () => {
    const { rows } = await db.query(`select distinct link from notificacoes order by link`);
    assert.deepEqual(rows.map(r => r.link), ['/painel/aprovacoes', '/painel/trabalhos']);
  });

  it('o pedido de aprovação aponta para as Aprovações', async () => {
    const id = await novoTrabalho('Robô');
    await mudar(ALUNA, id, `status = 'pendente'`);
    assert.deepEqual(await linksDe(PROF, id), [{ tipo: 'submissao_pendente', link: '/painel/aprovacoes' }]);
  });

  it('sem ninguém que aprove, o aviso ao administrador também', async () => {
    const id = await novoTrabalho('Sem professor', M_SEM_PROF);
    await mudar(ALUNA, id, `status = 'pendente'`);
    assert.deepEqual(await linksDe(ADMIN, id), [{ tipo: 'submissao_pendente', link: '/painel/aprovacoes' }]);
  });

  it('aprovado, rejeitado e retirado apontam para os trabalhos de quem submeteu', async () => {
    const aprovado = await novoTrabalho('Aprovado');
    await mudar(ALUNA, aprovado, `status = 'pendente'`);
    await mudar(PROF, aprovado, `status = 'aprovado'`);
    await mudar(PROF, aprovado, `status = 'pessoal'`);

    const rejeitado = await novoTrabalho('Rejeitado');
    await mudar(ALUNA, rejeitado, `status = 'pendente'`);
    await mudar(PROF, rejeitado, `status = 'rejeitado', motivo_rejeicao = 'Falta a textura.'`);

    assert.deepEqual(await linksDe(ALUNA, aprovado), [
      { tipo: 'conteudo_aprovado', link: '/painel/trabalhos' },
      { tipo: 'conteudo_removido', link: '/painel/trabalhos' },
    ]);
    assert.deepEqual(await linksDe(ALUNA, rejeitado), [{ tipo: 'conteudo_rejeitado', link: '/painel/trabalhos' }]);
  });

  it('o resto da função ficou igual: a mensagem leva o motivo', async () => {
    const { rows } = await db.query(`select mensagem from notificacoes where tipo = 'conteudo_rejeitado'`);
    assert.match(rows[0].mensagem, /"Rejeitado" não foi aprovado em Modelação 3D\. Motivo: Falta a textura\. Podes rever/);
  });

  it('os links novos são páginas do painel, e não páginas antigas que só redirecionam', () => {
    const antigas = [...PAGINAS_DA_GESTAO, ...PAGINAS_DO_ALUNO].map(r => r.source);
    for (const link of ['/painel/aprovacoes', '/painel/trabalhos']) assert.ok(!antigas.includes(link));
  });
});
