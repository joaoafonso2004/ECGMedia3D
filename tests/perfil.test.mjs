/**
 * Testes do Perfil no painel: o número do membro na entidade (migração
 * 20261201_numero_membro.sql) e as funções da página (src/lib/perfil.js).
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { tradutor } from './mensagens.mjs';
import * as perfil from '../src/lib/perfil.js';

const { normalizarNumero, estadoDoNumero, numeroEParaMim, membroNaEntidade, MIN_PALAVRA_PASSE } = perfil;
const validar = tradutor('painel.perfil.validar');
const validarNumero = escrito => perfil.validarNumero(escrito, validar);
const validarDados = dados => perfil.validarDados(dados, validar);
const validarPalavraPasse = dados => perfil.validarPalavraPasse(dados, validar);
const erroDoNumero = (erro, termo, idioma = 'pt') =>
  perfil.erroDoNumero(erro, termo ?? { singular: 'Número', genero: 'm' }, tradutor('painel.perfil.validar', idioma), tradutor('painel.erros', idioma));

const ADMIN = u(1), DIRETOR = u(2), PROF = u(3), ALUNA = u(4), COLEGA = u(5);
const ESCOLA = 1, OUTRA = 2, P1 = 1, M1 = 1, P2 = 2, M2 = 2;

let db, como, valor;

const numero = (uid, entidade = ESCOLA) => valor(
  `select identificador from membros_entidade where id_utilizador = $1 and id_entidade = $2`, [uid, entidade]);
const porNumero = (uid, quem, n, entidade = ESCOLA) => como(uid,
  `update membros_entidade set identificador = $3 where id_utilizador = $1 and id_entidade = $2`, [quem, entidade, n]);

before(async () => {
  db = await criarAmbiente();
  ({ como, valor } = ajudantes(db));
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values
      (${ESCOLA}, 'IPVC', 'escola', 'ipvc'), (${OUTRA}, 'Outra Escola', 'escola', 'outra');
    insert into programa (id_programa, nome, id_entidade) values (${P1}, 'ECGM', ${ESCOLA}), (${P2}, 'Design', ${OUTRA});
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', ${P1}), (${M2}, 'Desenho', ${P2});
    insert into utilizadores (id_utilizadores, nome) values
      ('${ADMIN}', 'Admin'), ('${DIRETOR}', 'Diretora'), ('${PROF}', 'Prof'), ('${ALUNA}', 'Ana'), ('${COLEGA}', 'Rui');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));
  await db.exec(sql('20261201_numero_membro.sql'));
  await db.exec(sql('20261201_numero_membro.sql')); // pode ser corrida mais do que uma vez

  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  const aluno = await funcao('aluno');
  // Dar uma função também liga a pessoa à entidade (membros_entidade)
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_entidade) values ($1, $2, ${ESCOLA})`,
    [DIRETOR, await funcao('diretor')]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, ${M1}), ($3, $4, ${M1}), ($5, $4, ${M1}), ($3, $4, ${M2})`,
    [PROF, await funcao('professor'), ALUNA, aluno, COLEGA]);
});

describe('Perfil: o número do membro na entidade', () => {
  it('dar uma função liga a pessoa à entidade, ainda sem número', async () => {
    assert.equal(await valor(`select count(*)::int from membros_entidade where id_utilizador = $1`, [ALUNA]), 2);
    assert.equal(await numero(ALUNA), null);
  });

  it('a própria pessoa escreve o seu número quando ainda não o tem', async () => {
    await porNumero(ALUNA, ALUNA, '29899');
    assert.equal(await numero(ALUNA), '29899');
  });

  it('depois de registado, a pessoa já não o troca nem o apaga', async () => {
    await assert.rejects(porNumero(ALUNA, ALUNA, '11111'), /já está registado/);
    await assert.rejects(porNumero(ALUNA, ALUNA, null), /já está registado/);
    assert.equal(await numero(ALUNA), '29899');
  });

  it('o número é único dentro da entidade, mas pode repetir-se noutra', async () => {
    await assert.rejects(porNumero(COLEGA, COLEGA, '29899'), e => e.code === '23505');
    assert.equal(await numero(COLEGA), null);
    await porNumero(ALUNA, ALUNA, '29899', OUTRA);
    assert.equal(await numero(ALUNA, OUTRA), '29899');
  });

  it('ninguém muda o número de outra pessoa sem gerir os membros (nem o professor do módulo)', async () => {
    await porNumero(COLEGA, ALUNA, '12345');
    await porNumero(PROF, ALUNA, '12345');
    assert.equal(await numero(ALUNA), '29899');
  });

  it('a pessoa não passa a sua ligação para outra entidade', async () => {
    await assert.rejects(
      como(COLEGA, `update membros_entidade set id_entidade = ${OUTRA} where id_utilizador = $1 and id_entidade = ${ESCOLA}`, [COLEGA]),
      /outra entidade/);
    assert.equal(await valor(`select count(*)::int from membros_entidade where id_utilizador = $1`, [COLEGA]), 1);
  });

  it('quem gere os membros da entidade corrige o número', async () => {
    await porNumero(DIRETOR, ALUNA, '29900');
    assert.equal(await numero(ALUNA), '29900');
  });

  it('o administrador da plataforma e o SQL Editor também', async () => {
    await porNumero(ADMIN, ALUNA, '29901');
    assert.equal(await numero(ALUNA), '29901');
    await db.query(`update membros_entidade set identificador = '29899' where id_utilizador = $1 and id_entidade = ${ESCOLA}`, [ALUNA]);
    assert.equal(await numero(ALUNA), '29899');
  });
});

describe('Perfil: as funções da página', () => {
  it('o número guarda-se sem espaços à volta; vazio é nenhum', () => {
    assert.equal(normalizarNumero('  29899 '), '29899');
    assert.equal(normalizarNumero('   '), null);
    assert.equal(normalizarNumero(null), null);
    assert.equal(validarNumero(' '), 'Escreve o número.');
    assert.match(validarNumero('x'.repeat(41)), /40 caracteres/);
    assert.equal(validarNumero('A-29899'), '');
  });

  it('o nome e o email', () => {
    assert.deepEqual(validarDados({ nome: 'Ana', email: 'ana@exemplo.pt' }), {});
    assert.deepEqual(Object.keys(validarDados({ nome: '  ', email: 'ana' })).sort(), ['email', 'nome']);
    assert.match(validarDados({ nome: 'Ana', email: '' }).email, /Escreve/);
  });

  it('a palavra-passe: a atual, o mínimo, diferente da atual e confirmada', () => {
    const nova = 'x'.repeat(MIN_PALAVRA_PASSE);
    assert.match(validarPalavraPasse({ atual: '', nova, confirmar: nova }), /atual/);
    assert.match(validarPalavraPasse({ atual: 'velha123', nova: 'curta', confirmar: 'curta' }), /pelo menos 8/);
    assert.match(validarPalavraPasse({ atual: nova, nova, confirmar: nova }), /diferente/);
    assert.match(validarPalavraPasse({ atual: 'velha123', nova, confirmar: nova + '!' }), /confirmação/);
    assert.equal(validarPalavraPasse({ atual: 'velha123', nova, confirmar: nova }), '');
  });

  it('o estado do número: sem ligação, registado, em falta (o tipo pede-o) ou opcional', () => {
    assert.deepEqual(estadoDoNumero(null, true), { estado: 'sem_ligacao', numero: null });
    assert.deepEqual(estadoDoNumero({ identificador: '29899' }, true), { estado: 'registado', numero: '29899' });
    assert.deepEqual(estadoDoNumero({ identificador: null }, true), { estado: 'em_falta', numero: null });
    assert.deepEqual(estadoDoNumero({ identificador: ' ' }, false), { estado: 'opcional', numero: null });
  });

  it('o número de aluno só se pede a quem é aluno; o mecanográfico, a todos', () => {
    const deAluno = { singular: 'Número de aluno' }, aluno = { singular: 'Aluno' };
    assert.equal(numeroEParaMim(deAluno, aluno, true), true);
    assert.equal(numeroEParaMim(deAluno, aluno, false), false, 'um professor não tem número de aluno');
    assert.equal(numeroEParaMim({ singular: 'Student number' }, { singular: 'Student' }, false), false);
    assert.equal(numeroEParaMim({ singular: 'Número mecanográfico' }, { singular: 'Profissional de saúde' }, false), true);
    assert.equal(numeroEParaMim(deAluno, null, false), true, 'sem função base no tipo, pede-se a todos');
  });

  it('a ligação da pessoa à entidade escolhida', () => {
    const membros = [{ id_entidade: '1', identificador: 'A' }, { id_entidade: 2, identificador: null }];
    assert.equal(membroNaEntidade(membros, 1).identificador, 'A');
    assert.equal(membroNaEntidade(membros, '2').identificador, null);
    assert.equal(membroNaEntidade(membros, 3), null);
    assert.equal(membroNaEntidade(membros, null), null);
  });

  it('os erros da base de dados em português, com o termo e o género do tipo', () => {
    const repetido = { code: '23505', message: 'duplicate key value violates unique constraint' };
    assert.equal(erroDoNumero(repetido, { singular: 'Número de aluno', genero: 'm' }),
      'Este número de aluno já está registado por outra pessoa. Confirma se o escreveste bem.');
    assert.equal(erroDoNumero(repetido, { singular: 'Matrícula', genero: 'f' }),
      'Esta matrícula já está registada por outra pessoa. Confirma se a escreveste bem.');
    assert.match(erroDoNumero({ code: '42501', message: 'O teu número já está registado.' }), /já está registado/);
    assert.equal(erroDoNumero(null), '');
    assert.equal(erroDoNumero(repetido, { singular: 'Student number', genero: 'm' }, 'en'),
      'This student number is already registered to someone else. Check that you typed it correctly.');
    assert.match(erroDoNumero({ code: '42501', message: 'O teu número já está registado: para o mudares, fala com quem gere os membros.' }, null, 'en'), /^Your number is already registered/);
  });
});
