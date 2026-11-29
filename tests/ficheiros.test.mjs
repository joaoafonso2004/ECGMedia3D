/**
 * Testes de quem pode apagar um ficheiro do armazenamento (rotas
 * /api/delete-file e /api/delete-model, regra em src/lib/ficheiros.js).
 * As consultas são as mesmas que as rotas fazem, aqui na base de dados de teste.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { chaveDoUrl, chaveValida, padraoDoFicheiro, podeApagarFicheiro } from '../src/lib/ficheiros.js';

const ADMIN = u(1), PROF = u(2), OUTRO_PROF = u(3), ALUNA = u(4), COLEGA = u(5);
const ESCOLA = 1, P1 = 1, M1 = 1, M2 = 2;
const R2 = 'https://pub-teste.r2.dev';

let db, como, valor;

/** A regra, com as mesmas consultas que src/lib/servidor.js faz ao Supabase */
const pode = (uid, chave) => podeApagarFicheiro({
  idUtilizador: uid,
  souSuperadmin: async () => (await como(uid, 'select public.e_superadmin() as v')).rows[0].v === true,
  conteudos: async () => (await db.query(
    `select id_media_items, id_autor, id_modulo, id_programa, id_entidade, id_projetos
       from media_items where url like $1`, [padraoDoFicheiro(chave)])).rows,
  possoGerir: async l => (await como(uid, 'select public.pode_gerir_media($1, $2, $3, $4, $5) as v',
    [l.id_media_items, l.id_modulo, l.id_programa, l.id_entidade, l.id_projetos])).rows[0].v === true,
});

before(async () => {
  db = await criarAmbiente();
  ({ como, valor } = ajudantes(db));
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (${ESCOLA}, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (${P1}, 'ECGM', ${ESCOLA});
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', ${P1}), (${M2}, 'Animação', ${P1});
    insert into utilizadores (id_utilizadores, nome) values
      ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${OUTRO_PROF}', 'Outro'), ('${ALUNA}', 'Ana'), ('${COLEGA}', 'Rui');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));

  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  const professor = await funcao('professor'), aluno = await funcao('aluno');
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, ${M1}), ($3, $2, ${M2}), ($4, $5, ${M1}), ($6, $5, ${M1})`,
    [PROF, professor, OUTRO_PROF, ALUNA, aluno, COLEGA]);

  // Um modelo oficial do módulo 1 (ligado por modulo_media), o trabalho pessoal da aluna,
  // e dois ficheiros com nomes quase iguais ("a_b" e "aXb": o _ não pode servir de curinga)
  await db.exec(`
    insert into media_items (id_media_items, titulo, url, tipo, id_programa) values
      (1, 'Robô', '${R2}/1700-robo.glb', 'modelo3d', ${P1}),
      (3, 'A b', '${R2}/1700-a_b.glb', 'modelo3d', ${P1});
    insert into modulo_media (id_modulo, id_media_items) values (${M1}, 1), (${M2}, 3);
    insert into media_items (id_media_items, titulo, url, tipo, status, id_autor) values
      (2, 'Trabalho', '${R2}/1700-trabalho.png', 'imagem_externa', 'pessoal', '${ALUNA}');
    insert into media_items (id_media_items, titulo, url, tipo, id_programa) values
      (4, 'A x b', '${R2}/1700-aXb.glb', 'modelo3d', ${P1});
    insert into modulo_media (id_modulo, id_media_items) values (${M1}, 4);
  `);
});

describe('Apagar ficheiros: quem pode', () => {
  it('sem sessão, ninguém apaga', async () => {
    assert.equal(await pode(null, '1700-robo.glb'), false);
  });

  it('o modelo de um módulo: só quem gere o conteúdo desse módulo (e o superadmin)', async () => {
    assert.equal(await pode(PROF, '1700-robo.glb'), true);
    assert.equal(await pode(OUTRO_PROF, '1700-robo.glb'), false, 'professor de outro módulo');
    assert.equal(await pode(ALUNA, '1700-robo.glb'), false);
    assert.equal(await pode(ADMIN, '1700-robo.glb'), true);
  });

  it('o trabalho pessoal: só a autora (o professor não apaga os ficheiros pessoais dela)', async () => {
    assert.equal(await pode(ALUNA, '1700-trabalho.png'), true);
    assert.equal(await pode(COLEGA, '1700-trabalho.png'), false);
    assert.equal(await pode(PROF, '1700-trabalho.png'), false);
  });

  it('um ficheiro que não pertence a nenhum conteúdo: só o superadmin', async () => {
    assert.equal(await pode(PROF, '1700-sem-dono.glb'), false);
    assert.equal(await pode(ADMIN, '1700-sem-dono.glb'), true);
  });

  it('o _ do nome não serve de curinga: "a_b" não apanha "aXb"', async () => {
    // a_b é do módulo 2 (outro professor); aXb é do módulo 1 (este professor)
    assert.equal(await pode(PROF, '1700-a_b.glb'), false);
    assert.equal(await pode(OUTRO_PROF, '1700-a_b.glb'), true);
    assert.equal(await pode(PROF, '1700-aXb.glb'), true);
  });
});

describe('Apagar ficheiros: o nome do ficheiro', () => {
  it('sai do endereço público', () => {
    assert.equal(chaveDoUrl(`${R2}/1700-robo.glb`), '1700-robo.glb');
    assert.equal(chaveDoUrl(`${R2}/1700-robo.glb?v=2#x`), '1700-robo.glb');
    assert.equal(chaveDoUrl(`${R2}/`), null);
    assert.equal(chaveDoUrl(undefined), null);
  });

  it('só aceita um nome simples, sem pastas', () => {
    assert.equal(chaveValida('1700-robo.glb'), true);
    for (const mau of ['', '..', 'pasta/robo.glb', '..\\robo.glb', 42, null]) assert.equal(chaveValida(mau), false, String(mau));
  });
});
