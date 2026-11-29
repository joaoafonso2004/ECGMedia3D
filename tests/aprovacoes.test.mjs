/**
 * Testes das aprovações no painel: motivo da rejeição obrigatório, quem
 * decidiu e quando (migração 20261129_motivo_rejeicao.sql) e os módulos
 * onde a pessoa aprova (modulosOndePode, em src/lib/painel.js).
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { modulosOndePode } from '../src/lib/painel.js';

const ADMIN = u(1), PROF = u(2), ALUNA = u(3), OUTRO_PROF = u(4);
const ESCOLA = 1, P1 = 1, M1 = 1, M2 = 2;

let db, como, todos, valor, trabalho;

const notificacoesDe = async (uid) => todos(
  `select titulo, mensagem from notificacoes where id_destinatario = $1 order by id_notificacao`, [uid]);
const estado = () => db.query(
  `select status, motivo_rejeicao, decidido_por, decidido_em is not null as com_data from media_items where id_media_items = $1`,
  [trabalho]).then(r => r.rows[0]);

before(async () => {
  db = await criarAmbiente();
  ({ como, todos, valor } = ajudantes(db));
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (${ESCOLA}, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (${P1}, 'ECGM', ${ESCOLA});
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', ${P1}), (${M2}, 'Animação', ${P1});
    insert into utilizadores (id_utilizadores, nome) values
      ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${ALUNA}', 'Ana'), ('${OUTRO_PROF}', 'Outro');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));
  await db.exec(sql('20261129_motivo_rejeicao.sql'));
  await db.exec(sql('20261129_motivo_rejeicao.sql')); // pode ser corrida mais do que uma vez

  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, ${M1}), ($3, $4, ${M1}), ($5, $2, ${M2})`,
    [PROF, await funcao('professor'), ALUNA, await funcao('aluno'), OUTRO_PROF]);

  trabalho = (await como(ALUNA,
    `insert into media_items (titulo, status, id_autor, id_modulo) values ('Robô', 'pendente', $1, ${M1}) returning id_media_items`,
    [ALUNA])).rows[0].id_media_items;
});

describe('Aprovações: motivo da rejeição', () => {
  it('rejeitar sem motivo não passa', async () => {
    await assert.rejects(
      como(PROF, `update media_items set status = 'rejeitado' where id_media_items = $1`, [trabalho]),
      /motivo da rejeição/);
    await assert.rejects(
      como(PROF, `update media_items set status = 'rejeitado', motivo_rejeicao = '   ' where id_media_items = $1`, [trabalho]),
      /motivo da rejeição/);
    assert.equal((await estado()).status, 'pendente');
  });

  it('rejeitar com motivo guarda quem decidiu e quando, e a aluna recebe o motivo', async () => {
    await como(PROF, `update media_items set status = 'rejeitado', motivo_rejeicao = '  Falta a textura.  ' where id_media_items = $1`,
      [trabalho]);
    const e = await estado();
    assert.equal(e.status, 'rejeitado');
    assert.equal(e.motivo_rejeicao, 'Falta a textura.');
    assert.equal(e.decidido_por, PROF);
    assert.equal(e.com_data, true);
    const [n] = await notificacoesDe(ALUNA);
    assert.equal(n.titulo, 'Conteúdo não aprovado');
    assert.match(n.mensagem, /Motivo: Falta a textura\. Podes rever/);
  });

  it('ninguém muda o motivo nem a decisão sem mudar o estado', async () => {
    await como(ALUNA, `update media_items set motivo_rejeicao = 'Afinal estava bem', decidido_por = $2
                        where id_media_items = $1`, [trabalho, ALUNA]).catch(() => {});
    const e = await estado();
    assert.equal(e.motivo_rejeicao, 'Falta a textura.');
    assert.equal(e.decidido_por, PROF);
  });

  it('ao voltar a submeter, o motivo e a decisão anterior saem', async () => {
    await como(ALUNA, `update media_items set status = 'pendente' where id_media_items = $1`, [trabalho]);
    const e = await estado();
    assert.deepEqual([e.status, e.motivo_rejeicao, e.decidido_por, e.com_data], ['pendente', null, null, false]);
  });

  it('aprovar regista a decisão e não leva motivo', async () => {
    await como(PROF, `update media_items set status = 'aprovado', motivo_rejeicao = 'não devia ficar' where id_media_items = $1`,
      [trabalho]);
    const e = await estado();
    assert.deepEqual([e.status, e.motivo_rejeicao, e.decidido_por, e.com_data], ['aprovado', null, PROF, true]);
  });

  it('um trabalho novo não traz motivo nem decisão de fora', async () => {
    const id = (await como(ALUNA, `insert into media_items (titulo, status, id_autor, id_modulo, motivo_rejeicao, decidido_por)
      values ('Outro', 'pendente', $1, ${M1}, 'inventado', $2) returning id_media_items`, [ALUNA, PROF])).rows[0].id_media_items;
    const r = await db.query(`select motivo_rejeicao, decidido_por from media_items where id_media_items = $1`, [id]);
    assert.deepEqual(r.rows[0], { motivo_rejeicao: null, decidido_por: null });
  });
});

describe('Aprovações: onde a pessoa aprova', () => {
  const modulos = [
    { id_modulo: 1, id_programa: 10 }, { id_modulo: 2, id_programa: 10 }, { id_modulo: 3, id_programa: 20 },
  ];
  const professor = { permissoes: ['aprovar_trabalhos'] };
  const aluno = { permissoes: ['submeter_trabalhos'] };

  it('no seu módulo, nos módulos do seu programa, ou em todos se for da entidade', () => {
    const ids = atribuicoes => modulosOndePode('aprovar_trabalhos', { atribuicoes }, modulos).sort();
    assert.deepEqual(ids([{ id_modulo: 2, funcao: professor }]), [2]);
    assert.deepEqual(ids([{ id_programa: 10, funcao: professor }]), [1, 2]);
    assert.deepEqual(ids([{ id_entidade: 1, funcao: professor }]), [1, 2, 3]);
    assert.deepEqual(ids([{ id_modulo: 1, funcao: aluno }]), [], 'sem a permissão, nenhum');
  });

  it('o superadmin aprova em todos', () => {
    assert.deepEqual(modulosOndePode('aprovar_trabalhos', { atribuicoes: [] }, modulos, true).sort(), [1, 2, 3]);
  });
});
