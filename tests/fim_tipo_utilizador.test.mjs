/**
 * Fim da transição do tipo_utilizador (migração 20261213_fim_tipo_utilizador.sql):
 * a tabela antiga deixa de mexer nas funções (atribuicoes) e as funções
 * deixam de mexer na tabela antiga. O que já foi passado fica como está.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';

const ADMIN = u(1), PROF = u(2), ALUNA = u(3), NOVA = u(4);
const ESCOLA = 1, P1 = 1, M1 = 1, M2 = 2;

let db, como, todos, valor;

const funcoesDe = uid => todos(
  `select f.slug as funcao, a.id_modulo, a.id_legado from atribuicoes a join funcoes f using (id_funcao)
    where a.id_utilizador = $1 order by a.id_modulo`, [uid]);

let legadoDoProf;

before(async () => {
  db = await criarAmbiente();
  ({ como, todos, valor } = ajudantes(db));
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (${ESCOLA}, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (${P1}, 'ECGM', ${ESCOLA});
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', ${P1}), (${M2}, 'Animação', ${P1});
    insert into utilizadores (id_utilizadores, nome) values
      ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${ALUNA}', 'Ana'), ('${NOVA}', 'Nova');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
    insert into tipo_utilizador (id_utilizador, role, id_modulo) values ('${PROF}', 'gestor_disciplina', ${M1});
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));

  // Antes: o professor veio da tabela antiga pelo espelho
  legadoDoProf = await valor(`select id_tipo_utilizador from tipo_utilizador where id_utilizador = $1`, [PROF]);
  assert.deepEqual(await funcoesDe(PROF), [{ funcao: 'professor', id_modulo: M1, id_legado: legadoDoProf }]);

  await db.exec(sql('20261213_fim_tipo_utilizador.sql'));
  await db.exec(sql('20261213_fim_tipo_utilizador.sql')); // pode ser corrida mais do que uma vez
});

describe('Fim da transição do tipo_utilizador', () => {
  it('o que já tinha passado fica: o administrador e o professor', async () => {
    assert.equal(await valor(`select count(*)::int from administradores_plataforma where id_utilizador = $1`, [ADMIN]), 1);
    assert.deepEqual(await funcoesDe(PROF), [{ funcao: 'professor', id_modulo: M1, id_legado: legadoDoProf }]);
  });

  it('escrever na tabela antiga já não dá funções a ninguém', async () => {
    await db.query(`insert into tipo_utilizador (id_utilizador, role, id_modulo) values ($1, 'utilizador', ${M2})`, [NOVA]);
    await db.query(`insert into tipo_utilizador (id_utilizador, role) values ($1, 'superadmin')`, [NOVA]);
    assert.deepEqual(await funcoesDe(NOVA), []);
    assert.equal(await valor(`select count(*)::int from administradores_plataforma where id_utilizador = $1`, [NOVA]), 0);
  });

  it('apagar a linha antiga já não tira a função a ninguém', async () => {
    await db.query(`delete from tipo_utilizador where id_tipo_utilizador = $1`, [legadoDoProf]);
    assert.deepEqual((await funcoesDe(PROF)).map(f => f.funcao), ['professor']);
  });

  it('e tirar a função já não mexe na tabela antiga', async () => {
    const funcao = slug => valor(
      `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
    // Uma atribuição antiga, como as que o espelho criou (o painel não escreve id_legado)
    await db.query(`insert into tipo_utilizador (id_tipo_utilizador, id_utilizador, role, id_modulo) values (999, $1, 'utilizador', ${M1})`, [ALUNA]);
    await db.query(`insert into atribuicoes (id_utilizador, id_funcao, id_modulo, id_legado) values ($1, $2, ${M1}, 999)`,
      [ALUNA, await funcao('aluno')]);
    await como(ADMIN, `delete from atribuicoes where id_utilizador = $1`, [ALUNA]);
    assert.equal(await valor(`select count(*)::int from tipo_utilizador where id_tipo_utilizador = 999`), 1);
  });

  it('as funções da transição saem da base de dados', async () => {
    const { rows } = await db.query(
      `select proname from pg_proc where proname in ('espelhar_tipo_utilizador', 'atribuicao_removida', 'espelhar_cargo')`);
    assert.deepEqual(rows, []);
  });

  it('o registo de conta já não escreve na tabela antiga', () => {
    const registo = readFileSync(join(import.meta.dirname, '..', 'src', 'app', 'admin', 'login', 'page.js'), 'utf8');
    assert.doesNotMatch(registo, /tipo_utilizador/);
  });
});
