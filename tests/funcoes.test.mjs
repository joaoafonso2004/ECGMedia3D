/**
 * Testes dos tipos de entidade, presets, funções e permissões
 * (migração 20261128_tipos_funcoes.sql).
 *
 * Corre num PostgreSQL em memória (PGlite) com um ambiente semelhante ao
 * do Supabase: roles anon e authenticated, auth.uid() e RLS ativo.
 * Primeiro cria o esquema antigo (com as regras antigas, que davam tudo
 * a qualquer gestor) e as migrações anteriores, depois os dados antigos
 * em tipo_utilizador, e só no fim a migração nova (duas vezes).
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVES_PERMISSOES } from '../src/lib/permissoes.js';
import { CHAVES, PADRAO } from '../src/lib/terminologia.js';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';

const NOVA = '20261128_tipos_funcoes.sql';
const GENERICA = '20261216_perspetiva_generica.sql';

// Pessoas (uuid curtos para ler melhor)
const ADMIN = u(1);          // superadmin antigo
const GESTOR_ANTIGO = u(2);  // 'gestor' + 'gestor_disciplina' em M1
const ALUNO_ANTIGO = u(3);   // 'utilizador' em M1 e M2
const REGISTADO = u(4);      // 'utilizador' sem disciplina, com utilizadores.id_entidade
const SEM_FUNCAO = u(5);
const AUTOR = u(6);
const P_TOPO = u(11), P_SEGUNDO = u(12), P_TERCEIRO = u(13), P_BASE = u(14);
const PROF_M3 = u(21);

// Estrutura antiga: IPVC (escola) com P1 = {M1, M2} e P2 = {M3}
const IPVC = 1, HOSPITAL = 2, MUSEU = 3, ASSOCIACAO = 4;
const P1 = 1, P2 = 2, M1 = 1, M2 = 2, M3 = 3;

let db, como, tenta, um, todos, valor;

const idFuncao = (tipo, slug) => valor(
  `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = $1 and f.slug = $2`, [tipo, slug]);

const funcoesDe = async (uid) => (await todos(
  `select t.slug as tipo, f.slug as funcao, a.id_entidade, a.id_programa, a.id_modulo, a.id_legado is not null as legado
     from atribuicoes a join funcoes f using (id_funcao) join tipos_entidade t using (id_tipo)
    where a.id_utilizador = $1 order by f.nivel desc, a.id_modulo`, [uid]));

let proximoId = 100;
const novoId = () => ++proximoId;

before(async () => {
  db = await criarAmbiente();
  ({ como, tenta, um, todos, valor } = ajudantes(db));

  // Dados antigos
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values
      (${IPVC}, 'IPVC', 'escola', 'ipvc'),
      (${HOSPITAL}, 'Hospital de Santa Luzia', 'hospital', 'hsl'),
      (${MUSEU}, 'Museu do Traje', ' Museu ', 'museu-traje'),
      (${ASSOCIACAO}, 'Associação Ao Norte', 'Associação Cultural', 'ao-norte');
    insert into programa (id_programa, nome, id_entidade) values
      (${P1}, 'Design do Produto', ${IPVC}), (${P2}, 'Engenharia Informática', ${IPVC});
    insert into modulo (id_modulo, nome, id_programa) values
      (${M1}, 'Modelação 3D', ${P1}), (${M2}, 'Animação', ${P1}), (${M3}, 'Bases de Dados', ${P2});

    insert into utilizadores (id_utilizadores, nome, id_entidade) values
      ('${ADMIN}', 'Sara Admin', ${IPVC}), ('${GESTOR_ANTIGO}', 'Gil Gestor', ${IPVC}),
      ('${ALUNO_ANTIGO}', 'Ana Aluna', null), ('${REGISTADO}', 'Rui Registado', ${IPVC}),
      ('${SEM_FUNCAO}', 'Sem Função', null), ('${AUTOR}', 'Alex Autor', null),
      ('${P_TOPO}', 'Topo', null), ('${P_SEGUNDO}', 'Segundo', null),
      ('${P_TERCEIRO}', 'Terceiro', null), ('${P_BASE}', 'Base', null),
      ('${PROF_M3}', 'Paula Professora', null);

    insert into tipo_utilizador (id_utilizador, role, id_entidade, id_programa, id_modulo) values
      ('${ADMIN}', 'superadmin', ${IPVC}, null, null),
      ('${GESTOR_ANTIGO}', 'gestor', ${IPVC}, null, null),
      ('${GESTOR_ANTIGO}', 'gestor_disciplina', ${IPVC}, ${P1}, ${M1}),
      ('${ALUNO_ANTIGO}', 'utilizador', null, null, ${M1}),
      ('${ALUNO_ANTIGO}', 'utilizador', null, null, ${M2}),
      ('${REGISTADO}', 'utilizador', null, null, null);

    -- Os ids acima foram escritos à mão: os automáticos começam mais à frente
    alter table entidade     alter column id_entidade    restart with 100000;
    alter table programa     alter column id_programa    restart with 100000;
    alter table modulo       alter column id_modulo      restart with 100000;
    alter table projetos     alter column id_projetos    restart with 100000;
    alter table media_items  alter column id_media_items restart with 100000;
  `);

  await db.exec(sql(NOVA));
});

/* ─── Migração ──────────────────────────────────────────────────── */

describe('Migração', () => {
  it('pode ser corrida mais do que uma vez, sem duplicar nada', async () => {
    const antes = await valor(`select count(*) from atribuicoes`);
    await db.exec(sql(NOVA));
    assert.equal(await valor(`select count(*) from atribuicoes`), antes);
    assert.equal(await valor(`select count(*) from presets`), 6);
  });

  it('cria um tipo por cada valor de texto que já existia', async () => {
    const tipos = await todos(`select slug, nome from tipos_entidade order by slug`);
    assert.deepEqual(tipos, [
      { slug: 'associacao-cultural', nome: 'Associacao Cultural' },
      { slug: 'empresa', nome: 'Empresa' },
      { slug: 'escola', nome: 'Escola' },
      { slug: 'hospital', nome: 'Hospital' },
      { slug: 'museu', nome: 'Museu' },
    ]);
    assert.equal(await valor(`select tipo from entidade where id_entidade = ${MUSEU}`), 'museu');
    assert.equal(await valor(`select tipo from entidade where id_entidade = ${ASSOCIACAO}`), 'associacao-cultural');
  });

  it('dá a cada tipo as funções do preset com o mesmo nome (ou do vazio)', async () => {
    const funcoes = async (tipo) => (await todos(
      `select f.slug from funcoes f join tipos_entidade t using (id_tipo) where t.slug = $1 order by f.nivel desc`, [tipo]))
      .map(f => f.slug);
    assert.deepEqual(await funcoes('escola'), ['diretor', 'coordenador', 'professor', 'aluno']);
    assert.deepEqual(await funcoes('hospital'), ['administrador', 'diretor_departamento', 'diretor_servico', 'profissional']);
    assert.deepEqual(await funcoes('associacao-cultural'), ['membro']);
  });

  it('mantém os termos que já existiam e acrescenta os que faltavam', async () => {
    const termo = (tipo, chave) => valor(
      `select singular from terminologia where tipo_entidade = $1 and chave = $2 and idioma = 'pt'`, [tipo, chave]);
    assert.equal(await termo('escola', 'programa'), 'Curso');
    assert.equal(await termo('empresa', 'modulo'), 'Serviço', 'o termo antigo da empresa não é trocado por "Equipa"');
    assert.equal(await termo('escola', 'projeto'), 'Projeto');
    assert.equal(await termo('escola', 'identificador'), 'Número de aluno');
    assert.equal(await termo('escola', 'funcao.professor'), 'Professor');
    assert.equal(await valor(
      `select singular from terminologia where tipo_entidade is null and id_entidade is null and chave = 'trabalho' and idioma = 'pt'`),
      'Trabalho');
  });

  it('o catálogo de permissões e as chaves dos termos são iguais no código e na base de dados', async () => {
    assert.deepEqual(await valor(`select catalogo_permissoes()`), CHAVES_PERMISSOES);
    await db.exec('begin');
    try {
      await db.query(`delete from terminologia where tipo_entidade = 'escola'`);
      for (const chave of CHAVES) {
        await db.query(`insert into terminologia (tipo_entidade, chave, singular, plural) values ('escola', $1, 'X', 'Xs')`, [chave]);
      }
    } finally {
      await db.exec('rollback');
    }
  });

  it('a predefinição de todos os termos na base de dados é igual à do código (neutra, depois de 20261216)', async () => {
    const predefinicao = (chave, idioma) => um(
      `select singular, plural, genero from terminologia
        where tipo_entidade is null and id_entidade is null and chave = $1 and idioma = $2`, [chave, idioma]);
    await db.exec('begin');
    try {
      assert.deepEqual(await predefinicao('modulo', 'pt'), { singular: 'Disciplina', plural: 'Disciplinas', genero: 'f' }, 'antes era de escola');
      await assert.rejects(db.exec(sql(GENERICA)), /20261214_avisos_traduzidos/, 'sem a migração dos avisos, para logo');
      await db.exec('rollback; begin');
      await db.exec('alter table notificacoes add column dados jsonb'); // o que a 20261214 junta
      await db.exec(sql(GENERICA));
      await db.exec(sql(GENERICA)); // pode ser corrida mais do que uma vez
      for (const idioma of ['pt', 'en']) {
        for (const chave of CHAVES) assert.deepEqual(await predefinicao(chave, idioma), PADRAO[idioma][chave], `${idioma}/${chave}`);
      }
      // Os tipos têm os seus termos: a escola continua com disciplinas
      assert.equal((await um(`select singular from terminologia where tipo_entidade = 'escola' and chave = 'modulo' and idioma = 'pt'`)).singular, 'Disciplina');
      // E deixa de haver entidades sem tipo
      await assert.rejects(db.query(`insert into entidade (nome, slug) values ('Sem tipo', 'sem-tipo')`), /null/);
    } finally {
      await db.exec('rollback');
    }
  });

  it('passa a coluna nivel para chave e aceita os termos novos e os nomes das funções', async () => {
    const colunas = (await todos(
      `select column_name from information_schema.columns where table_name = 'terminologia'`)).map(c => c.column_name);
    assert.ok(colunas.includes('chave') && !colunas.includes('nivel'));
    await assert.rejects(db.query(
      `insert into terminologia (tipo_entidade, chave, singular, plural) values ('escola', 'qualquer', 'X', 'Xs')`));
  });

  it('passa os cargos antigos para as funções novas', async () => {
    assert.ok(await valor(`select count(*) = 1 from administradores_plataforma where id_utilizador = $1`, [ADMIN]));
    assert.deepEqual(await funcoesDe(GESTOR_ANTIGO), [
      { tipo: 'escola', funcao: 'professor', id_entidade: null, id_programa: null, id_modulo: M1, legado: true },
    ]);
    assert.deepEqual((await funcoesDe(ALUNO_ANTIGO)).map(f => [f.funcao, f.id_modulo]), [['aluno', M1], ['aluno', M2]]);
    assert.deepEqual(await funcoesDe(REGISTADO), []);
  });

  it('liga as pessoas à entidade (pelas funções e por utilizadores.id_entidade)', async () => {
    const membros = (await todos(
      `select id_utilizador from membros_entidade where id_entidade = ${IPVC} order by id_utilizador`)).map(m => m.id_utilizador);
    assert.deepEqual(membros, [ADMIN, GESTOR_ANTIGO, ALUNO_ANTIGO, REGISTADO]);
  });

  it('tira as regras antigas, mesmo com outro nome, e os triggers antigos', async () => {
    const regras = (await todos(
      `select policyname from pg_policies where tablename = 'modulo' order by policyname`)).map(p => p.policyname);
    assert.deepEqual(regras, ['modulo_delete', 'modulo_insert', 'modulo_leitura', 'modulo_update']);
    assert.equal(await valor(
      `select count(*) from pg_proc where proname in ('proteger_estado_media', 'validar_decisao_aprovacao')`), 0);
  });
});

/* ─── Matriz de permissões ──────────────────────────────────────── */

// Para cada preset: o topo na entidade, o 2.º no programa P1, o 3.º e a base no módulo M1.
// P1 tem os módulos M1 e M2; P2 tem M3 (fora do alcance do 2.º e do 3.º).
//                                        topo   2.º    3.º    base
const MATRIZ = {
  'editar a entidade':                    [true,  false, false, false],
  'criar um programa':                    [true,  false, false, false],
  'editar o programa':                    [true,  true,  false, false],
  'apagar o programa':                    [true,  false, false, false],
  'criar um módulo no programa':          [true,  true,  false, false],
  'editar o módulo':                      [true,  true,  true,  false],
  'apagar o módulo':                      [true,  true,  false, false],
  'criar um projeto no módulo':           [true,  true,  true,  false],
  'ligar um modelo 3D ao módulo':         [true,  true,  true,  false],
  'submeter um trabalho no módulo':       [true,  false, false, true ],
  'aprovar um trabalho do módulo':        [true,  true,  true,  false],
  'dar a função base no módulo':          [true,  true,  true,  false],
  'mudar os termos da entidade':          [true,  false, false, false],
  'editar um módulo de outro programa':   [true,  false, false, false],
  'aprovar um trabalho de outro programa': [true,  false, false, false],
};

/** Cria um tipo a partir do preset, uma entidade com P1 = {M1, M2} e P2 = {M3}, e as 4 funções. */
async function montarEntidade(preset) {
  const tipo = `teste-${preset}-${novoId()}`;
  await como(ADMIN, `select aplicar_preset($1, $2, $3)`, [preset, tipo, `Teste ${preset}`]);
  const e = novoId(), p1 = novoId(), p2 = novoId(), m1 = novoId(), m2 = novoId(), m3 = novoId();
  const modelo = novoId(), pend1 = novoId(), pend3 = novoId();
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (${e}, 'Entidade ${preset}', '${tipo}', 'e-${e}');
    insert into programa (id_programa, nome, id_entidade) values (${p1}, 'P1', ${e}), (${p2}, 'P2', ${e});
    insert into modulo (id_modulo, nome, id_programa) values (${m1}, 'M1', ${p1}), (${m2}, 'M2', ${p1}), (${m3}, 'M3', ${p2});
    insert into media_items (id_media_items, titulo, tipo, id_programa) values (${modelo}, 'Modelo', 'modelo3d', ${p1});
    insert into media_items (id_media_items, titulo, status, id_autor, id_modulo) values
      (${pend1}, 'Pendente M1', 'pendente', '${AUTOR}', ${m1}), (${pend3}, 'Pendente M3', 'pendente', '${AUTOR}', ${m3});
  `);
  const funcoes = await todos(
    `select f.id_funcao, f.slug, f.ambito, f.e_base from funcoes f join tipos_entidade t using (id_tipo)
      where t.slug = $1 order by f.nivel desc`, [tipo]);
  const pessoas = [P_TOPO, P_SEGUNDO, P_TERCEIRO, P_BASE];
  for (const [i, f] of funcoes.entries()) {
    const alvo = { entidade: ['id_entidade', e], programa: ['id_programa', p1], modulo: ['id_modulo', m1] }[f.ambito];
    await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, ${alvo[0]}) values ($1, $2, $3)`,
      [pessoas[i], f.id_funcao, alvo[1]]);
  }
  const base = funcoes.find(f => f.e_base).id_funcao;
  return { tipo, e, p1, p2, m1, m2, m3, modelo, pend1, pend3, funcoes, base };
}

const ACOES = (x, uid) => ({
  'editar a entidade':                  [`update entidade set nome = nome || '.' where id_entidade = ${x.e}`],
  'criar um programa':                  [`insert into programa (nome, id_entidade) values ('Novo', ${x.e})`],
  'editar o programa':                  [`update programa set nome = nome || '.' where id_programa = ${x.p1}`],
  'apagar o programa':                  [`delete from programa where id_programa = ${x.p1}`],
  'criar um módulo no programa':        [`insert into modulo (nome, id_programa) values ('Novo', ${x.p1})`],
  'editar o módulo':                    [`update modulo set nome = nome || '.' where id_modulo = ${x.m1}`],
  'apagar o módulo':                    [`delete from modulo where id_modulo = ${x.m1}`],
  'criar um projeto no módulo':         [`insert into projetos (titulo, id_modulo) values ('Novo', ${x.m1})`],
  'ligar um modelo 3D ao módulo':       [`insert into modulo_media (id_modulo, id_media_items) values (${x.m1}, ${x.modelo})`],
  'submeter um trabalho no módulo':     [`insert into media_items (titulo, status, id_autor, id_modulo) values ('T', 'pendente', $1, ${x.m1})`, [uid]],
  'aprovar um trabalho do módulo':      [`update media_items set status = 'aprovado' where id_media_items = ${x.pend1}`],
  'dar a função base no módulo':        [`insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values ($1, ${x.base}, ${x.m1})`, [SEM_FUNCAO]],
  'mudar os termos da entidade':        [`insert into terminologia (id_entidade, chave, singular, plural) values (${x.e}, 'modulo', 'X', 'Xs')`],
  'editar um módulo de outro programa': [`update modulo set nome = nome || '.' where id_modulo = ${x.m3}`],
  'aprovar um trabalho de outro programa': [`update media_items set status = 'aprovado' where id_media_items = ${x.pend3}`],
});

describe('Matriz de permissões', () => {
  for (const preset of ['escola', 'hospital', 'empresa', 'camara', 'museu']) {
    it(`${preset}: cada função faz só o que deve`, async () => {
      const x = await montarEntidade(preset);
      const pessoas = [P_TOPO, P_SEGUNDO, P_TERCEIRO, P_BASE];
      const erros = [];
      for (const [i, uid] of pessoas.entries()) {
        const acoes = ACOES(x, uid);
        for (const [acao, esperado] of Object.entries(MATRIZ)) {
          const [texto, params] = acoes[acao];
          const pode = await tenta(uid, texto, params);
          if (pode !== esperado[i]) erros.push(`${x.funcoes[i].slug} · ${acao}: ${pode ? 'pôde' : 'não pôde'}`);
        }
      }
      assert.deepEqual(erros, []);
    });
  }

  it('vazio: a função base só submete trabalhos', async () => {
    const x = await montarEntidade('vazio');
    const acoes = ACOES(x, P_TOPO); // a única função (membro) ficou com P_TOPO, no módulo M1
    const pode = {};
    for (const acao of Object.keys(MATRIZ)) pode[acao] = await tenta(P_TOPO, ...acoes[acao]);
    assert.deepEqual(Object.keys(pode).filter(a => pode[a]), ['submeter um trabalho no módulo']);
  });

  it('o gestor antigo já não edita qualquer entidade (só o seu módulo)', async () => {
    assert.equal(await tenta(GESTOR_ANTIGO, `update entidade set nome = 'X' where id_entidade = ${HOSPITAL}`), false);
    assert.equal(await tenta(GESTOR_ANTIGO, `update entidade set nome = 'X' where id_entidade = ${IPVC}`), false);
    assert.equal(await tenta(GESTOR_ANTIGO, `update programa set nome = 'X' where id_programa = ${P1}`), false);
    assert.equal(await tenta(GESTOR_ANTIGO, `update modulo set nome = 'X' where id_modulo = ${M3}`), false);
    assert.equal(await tenta(GESTOR_ANTIGO, `update modulo set nome = 'Modelação 3D' where id_modulo = ${M1}`), true);
  });

  it('ninguém muda um módulo para um programa onde não tem permissão', async () => {
    assert.equal(await tenta(GESTOR_ANTIGO, `update modulo set id_programa = ${P2} where id_modulo = ${M1}`), false);
  });
});

/* ─── Subir de cargo ────────────────────────────────────────────── */

describe('Proteção contra subir de cargo', () => {
  let x;
  const dar = (quem, funcao, coluna, alvo, a = SEM_FUNCAO) => tenta(quem,
    `insert into atribuicoes (id_utilizador, id_funcao, ${coluna}) values ($1, $2, $3)`, [a, funcao, alvo]);

  before(async () => { x = await montarEntidade('escola'); });

  it('o professor dá a função base no seu módulo, mas não noutro', async () => {
    assert.equal(await dar(P_TERCEIRO, x.base, 'id_modulo', x.m1), true);
    assert.equal(await dar(P_TERCEIRO, x.base, 'id_modulo', x.m2), false);
  });

  it('ninguém dá uma função do seu nível ou acima', async () => {
    const [diretor, coord, prof] = x.funcoes.map(f => f.id_funcao);
    assert.equal(await dar(P_TERCEIRO, prof, 'id_modulo', x.m1), false);
    assert.equal(await dar(P_SEGUNDO, coord, 'id_programa', x.p1), false);
    assert.equal(await dar(P_TOPO, diretor, 'id_entidade', x.e), false);
    assert.equal(await dar(P_TERCEIRO, prof, 'id_modulo', x.m1, P_TERCEIRO), false, 'nem a si próprio');
  });

  it('o coordenador dá professores nos módulos do seu curso e só aí', async () => {
    const prof = x.funcoes[2].id_funcao;
    assert.equal(await dar(P_SEGUNDO, prof, 'id_modulo', x.m2), true);
    assert.equal(await dar(P_SEGUNDO, prof, 'id_modulo', x.m3), false);
  });

  it('a base não dá funções, nem se junta sozinha a outro módulo', async () => {
    assert.equal(await dar(P_BASE, x.base, 'id_modulo', x.m1), false);
    assert.equal(await dar(P_BASE, x.base, 'id_modulo', x.m2, P_BASE), false);
  });

  it('não se atribui uma função de outro tipo, nem no âmbito errado', async () => {
    const doHospital = await idFuncao('hospital', 'profissional');
    await assert.rejects(como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values ($1, $2, $3)`,
      [SEM_FUNCAO, doHospital, x.m1]), /não pertence ao tipo/);
    await assert.rejects(como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_programa) values ($1, $2, $3)`,
      [SEM_FUNCAO, x.funcoes[2].id_funcao, x.p1]), /atribui-se a um módulo/);
  });

  it('ninguém escreve a ligação à tabela antiga', async () => {
    assert.equal(await tenta(ADMIN,
      `insert into atribuicoes (id_utilizador, id_funcao, id_modulo, id_legado) values ($1, ${x.base}, ${x.m2}, 1)`, [SEM_FUNCAO]), false);
    assert.equal(await tenta(ADMIN,
      `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values ($1, ${x.base}, ${x.m2})`, [SEM_FUNCAO]), true, 'controlo');
  });

  it('ninguém muda as permissões da própria função (só o superadmin)', async () => {
    const mudar = `update funcoes set permissoes = catalogo_permissoes() where id_funcao = ${x.funcoes[2].id_funcao}`;
    assert.equal(await tenta(P_TERCEIRO, mudar), false);
    assert.equal(await tenta(P_TOPO, mudar), false);
    assert.equal(await tenta(ADMIN, mudar), true, 'controlo');
  });

  it('só o superadmin muda o tipo de uma entidade, e só se não tiver funções atribuídas', async () => {
    assert.equal(await tenta(P_TOPO, `update entidade set tipo = 'hospital' where id_entidade = ${x.e}`), false);
    assert.equal(await tenta(P_TOPO, `update entidade set nome = 'Outro nome' where id_entidade = ${x.e}`), true, 'controlo');
    await assert.rejects(como(ADMIN, `update entidade set tipo = 'hospital' where id_entidade = ${x.e}`), /funções atribuídas/);
  });

  it('mudar o slug de um tipo não conta como mudar o tipo das entidades', async () => {
    assert.equal(await tenta(ADMIN, `update tipos_entidade set slug = 'outra-escola' where slug = '${x.tipo}'`), true);
  });

  it('só um superadmin cria administradores, e a plataforma nunca fica sem nenhum', async () => {
    assert.equal(await tenta(P_TOPO, `insert into administradores_plataforma values ($1)`, [P_TOPO]), false);
    assert.equal(await tenta(ADMIN, `insert into administradores_plataforma values ($1)`, [SEM_FUNCAO]), true);
    assert.equal(await tenta(ADMIN, `delete from administradores_plataforma where id_utilizador = $1`, [ADMIN]), false);
  });
});

/* ─── Páginas antigas (tipo_utilizador) ─────────────────────────── */

describe('Espelho da tabela antiga', () => {
  it('um cargo dado na tabela antiga aparece nas funções e sai com ela', async () => {
    const { rows: [linha] } = await como(ADMIN,
      `insert into tipo_utilizador (id_utilizador, role, id_modulo) values ($1, 'gestor_disciplina', ${M2})
       returning id_tipo_utilizador`, [SEM_FUNCAO]);
    assert.deepEqual((await funcoesDe(SEM_FUNCAO)).map(f => [f.funcao, f.id_modulo]), [['professor', M2]]);
    await como(ADMIN, `delete from tipo_utilizador where id_tipo_utilizador = $1`, [linha.id_tipo_utilizador]);
    assert.deepEqual(await funcoesDe(SEM_FUNCAO), []);
  });

  it('o professor associa alunos ao seu módulo pela página antiga, e só ao seu', async () => {
    assert.equal(await tenta(GESTOR_ANTIGO,
      `insert into tipo_utilizador (id_utilizador, role, id_modulo) values ($1, 'utilizador', ${M3})`, [SEM_FUNCAO]), false);
    await como(GESTOR_ANTIGO,
      `insert into tipo_utilizador (id_utilizador, role, id_modulo) values ($1, 'utilizador', ${M1})`, [SEM_FUNCAO]);
    assert.deepEqual((await funcoesDe(SEM_FUNCAO)).map(f => [f.funcao, f.id_modulo]), [['aluno', M1]]);
  });

  it('tirar a função nova também tira a linha antiga', async () => {
    await como(GESTOR_ANTIGO, `delete from atribuicoes where id_utilizador = $1 and id_modulo = ${M1}`, [SEM_FUNCAO]);
    assert.equal(await valor(`select count(*) from tipo_utilizador where id_utilizador = $1`, [SEM_FUNCAO]), 0);
  });
});

/* ─── Trabalhos e aprovação ─────────────────────────────────────── */

describe('Trabalhos e aprovação', () => {
  let trabalho;
  const notificacoesDe = async (uid) => (await todos(
    `select titulo from notificacoes where id_destinatario = $1 order by id_notificacao`, [uid])).map(n => n.titulo);

  before(async () => {
    await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values ($1, $2, ${M3})`,
      [PROF_M3, await idFuncao('escola', 'professor')]);
  });

  it('o aluno submete no módulo onde está, e o professor do módulo é avisado', async () => {
    trabalho = (await como(ALUNO_ANTIGO,
      `insert into media_items (titulo, status, id_autor) values ('Cadeira', 'pessoal', $1) returning id_media_items`,
      [ALUNO_ANTIGO])).rows[0].id_media_items;
    await como(ALUNO_ANTIGO, `update media_items set status = 'pendente', id_modulo = ${M1} where id_media_items = ${trabalho}`);
    assert.deepEqual(await notificacoesDe(GESTOR_ANTIGO), ['Novo pedido de aprovação']);
    assert.deepEqual(await notificacoesDe(PROF_M3), []);
  });

  it('o aluno não submete num módulo onde não está', async () => {
    await assert.rejects(como(ALUNO_ANTIGO,
      `insert into media_items (titulo, status, id_autor, id_modulo) values ('X', 'pendente', $1, ${M3})`, [ALUNO_ANTIGO]),
      /permissão para submeter/);
  });

  it('o pendente é visto pelo professor do módulo, e não por outro', async () => {
    const ve = async (uid) => (await como(uid, `select 1 from media_items where id_media_items = ${trabalho}`)).rows.length;
    assert.equal(await ve(GESTOR_ANTIGO), 1);
    assert.equal(await ve(PROF_M3), 0);
    assert.equal(await ve(null), 0);
  });

  it('o aluno não aprova o próprio trabalho, nem outro professor', async () => {
    await assert.rejects(como(ALUNO_ANTIGO, `update media_items set status = 'aprovado' where id_media_items = ${trabalho}`),
      /Só quem aprova/);
    assert.equal(await tenta(PROF_M3, `update media_items set status = 'aprovado' where id_media_items = ${trabalho}`), false);
  });

  it('o professor do módulo aprova, e o aluno é avisado', async () => {
    await como(GESTOR_ANTIGO, `update media_items set status = 'aprovado' where id_media_items = ${trabalho}`);
    assert.deepEqual(await notificacoesDe(ALUNO_ANTIGO), ['Conteúdo aprovado']);
    assert.equal((await como(null, `select 1 from media_items where id_media_items = ${trabalho}`)).rows.length, 1);
  });

  it('o aluno não leva um trabalho aprovado para outro módulo', async () => {
    await assert.rejects(como(ALUNO_ANTIGO, `update media_items set id_modulo = ${M2} where id_media_items = ${trabalho}`),
      /Só quem aprova/);
  });

  it('o aluno não publica conteúdo oficial, logos nem ficheiros de projetos', async () => {
    const projeto = (await um(`insert into projetos (titulo, id_modulo) values ('Projeto', ${M1}) returning id_projetos`)).id_projetos;
    for (const [colunas, valores] of [
      ['titulo, id_autor', `'Sem estado', $1`],
      ['titulo, id_autor, status, tipo, id_programa', `'Logo', $1, 'pessoal', 'logo3d', ${P1}`],
      ['titulo, id_autor, status, id_projetos', `'Ficheiro', $1, 'pessoal', ${projeto}`],
    ]) {
      assert.equal(await tenta(ALUNO_ANTIGO, `insert into media_items (${colunas}) values (${valores})`, [ALUNO_ANTIGO]), false, colunas);
    }
    assert.equal(await tenta(ALUNO_ANTIGO,
      `insert into media_items (titulo, id_autor, status) values ('Pessoal', $1, 'pessoal')`, [ALUNO_ANTIGO]), true, 'controlo');
    assert.equal(await tenta(GESTOR_ANTIGO,
      `insert into media_items (titulo, status, id_projetos) values ('Ficheiro', null, ${projeto})`), true, 'controlo: o professor pode');
  });

  it('sem ninguém que aprove no módulo, o pedido vai para os superadmins', async () => {
    const antes = (await notificacoesDe(ADMIN)).length;
    await como(ALUNO_ANTIGO,
      `insert into media_items (titulo, status, id_autor, id_modulo) values ('Animação', 'pendente', $1, ${M2})`, [ALUNO_ANTIGO]);
    assert.deepEqual((await notificacoesDe(ADMIN)).slice(antes), ['Pedido de aprovação sem gestor']);
  });

  it('o fluxo antigo do gestor: cria o modelo no programa e liga-o ao seu módulo', async () => {
    const { rows: [m] } = await como(GESTOR_ANTIGO,
      `insert into media_items (titulo, tipo, id_programa, id_entidade) values ('Cadeira', 'modelo3d', ${P1}, ${IPVC})
       returning id_media_items`);
    await como(GESTOR_ANTIGO, `insert into modulo_media (id_modulo, id_media_items) values (${M1}, ${m.id_media_items})`);
    assert.equal(await tenta(GESTOR_ANTIGO, `update media_items set escala = 2 where id_media_items = ${m.id_media_items}`), true);
    assert.equal(await tenta(PROF_M3, `update media_items set escala = 2 where id_media_items = ${m.id_media_items}`), false);
    assert.equal(await tenta(PROF_M3,
      `insert into media_items (titulo, tipo, id_programa) values ('X', 'modelo3d', ${P1})`), false);
  });
});

/* ─── Membros e número de identificação ─────────────────────────── */

describe('Membros e número de identificação', () => {
  it('o número é único dentro da entidade, mas pode repetir-se noutra', async () => {
    await db.query(`update membros_entidade set identificador = '29899' where id_utilizador = $1 and id_entidade = ${IPVC}`, [ALUNO_ANTIGO]);
    await assert.rejects(db.query(
      `update membros_entidade set identificador = '29899' where id_utilizador = $1 and id_entidade = ${IPVC}`, [REGISTADO]));
    await db.query(`insert into membros_entidade (id_utilizador, id_entidade, identificador) values ($1, ${HOSPITAL}, '29899')`, [REGISTADO]);
  });

  it('os números não são públicos: cada um vê o seu, e quem gere vê os da entidade', async () => {
    const numeros = async (uid) => (await como(uid,
      `select identificador from membros_entidade where id_entidade = ${IPVC} and identificador is not null`)).rows.length;
    assert.equal(await numeros(null), 0);
    assert.equal(await numeros(REGISTADO), 0);
    assert.equal(await numeros(ALUNO_ANTIGO), 1);
    assert.equal(await numeros(GESTOR_ANTIGO), 1);
    assert.equal(await numeros(PROF_M3), 1);
  });

  it('sair da entidade tira as funções que lá tinha', async () => {
    await como(ALUNO_ANTIGO, `delete from membros_entidade where id_utilizador = $1 and id_entidade = ${IPVC}`, [ALUNO_ANTIGO]);
    assert.deepEqual(await funcoesDe(ALUNO_ANTIGO), []);
    assert.equal(await valor(`select count(*) from tipo_utilizador where id_utilizador = $1 and id_modulo is not null`, [ALUNO_ANTIGO]), 0);
  });
});

/* ─── Presets ───────────────────────────────────────────────────── */

describe('Presets', () => {
  it('cada preset tem uma só função base, níveis diferentes e todos os nomes em PT e EN', async () => {
    for (const { slug, dados } of await todos(`select slug, dados from presets`)) {
      const funcoes = dados.funcoes;
      assert.equal(funcoes.filter(f => f.e_base).length, 1, slug);
      assert.equal(new Set(funcoes.map(f => f.nivel)).size, funcoes.length, slug);
      for (const idioma of ['pt', 'en']) {
        for (const chave of ['entidade', 'programa', 'modulo', 'projeto', 'trabalho', 'biblioteca', 'identificador']) {
          assert.ok(dados.termos[idioma][chave]?.singular, `${slug}/${idioma}/${chave}`);
        }
        for (const f of funcoes) assert.ok(f.termos[idioma]?.plural, `${slug}/${idioma}/${f.slug}`);
      }
    }
  });

  it('só um superadmin aplica presets', async () => {
    await assert.rejects(como(P_TOPO, `select aplicar_preset('escola', 'escola-nova', 'Escola nova')`), /administrador da plataforma/);
  });

  it('aplicar um preset faz uma cópia independente', async () => {
    await como(ADMIN, `select aplicar_preset('escola', 'escola-copia', 'Cópia')`);
    await db.query(`update presets set dados = jsonb_set(dados, '{termos,pt,modulo,singular}', '"UC"') where slug = 'escola'`);
    assert.equal(await valor(
      `select singular from terminologia where tipo_entidade = 'escola-copia' and chave = 'modulo' and idioma = 'pt'`), 'Disciplina');
    await db.query(`update terminologia set singular = 'Cadeira' where tipo_entidade = 'escola-copia' and chave = 'modulo' and idioma = 'pt'`);
    assert.equal(await valor(`select dados #>> '{termos,pt,modulo,singular}' from presets where slug = 'escola'`), 'UC');
  });

  it('guardar um tipo como preset e voltar a aplicá-lo dá o mesmo tipo', async () => {
    const id = await valor(`select id_tipo from tipos_entidade where slug = 'escola-copia'`);
    await como(ADMIN, `select guardar_tipo_como_preset($1, 'minha-escola', 'A minha escola')`, [id]);
    await como(ADMIN, `select aplicar_preset('minha-escola', 'escola-de-novo', 'De novo')`);
    const resumo = (tipo) => todos(
      `select chave, idioma, singular, plural, genero from terminologia where tipo_entidade = $1 order by chave, idioma`, [tipo]);
    const funcoes = (tipo) => todos(
      `select f.slug, f.ambito, f.nivel, f.permissoes, f.e_base from funcoes f join tipos_entidade t using (id_tipo)
        where t.slug = $1 order by f.nivel`, [tipo]);
    assert.deepEqual(await resumo('escola-de-novo'), await resumo('escola-copia'));
    assert.deepEqual(await funcoes('escola-de-novo'), await funcoes('escola-copia'));
    assert.equal(await valor(
      `select singular from terminologia where tipo_entidade = 'escola-de-novo' and chave = 'modulo' and idioma = 'pt'`), 'Cadeira');
  });

  it('apagar uma função leva os nomes dela', async () => {
    const id = await idFuncao('escola-de-novo', 'coordenador');
    await db.query(`delete from funcoes where id_funcao = $1`, [id]);
    assert.equal(await valor(
      `select count(*) from terminologia where tipo_entidade = 'escola-de-novo' and chave = 'funcao.coordenador'`), 0);
  });
});

/* ─── Termos próprios da entidade ───────────────────────────────── */

describe('Termos próprios da entidade', () => {
  it('quem tem gerir_funcoes_e_termos muda os termos da sua entidade, e só esses', async () => {
    const x = await montarEntidade('escola');
    assert.equal(await tenta(P_TOPO,
      `insert into terminologia (id_entidade, chave, singular, plural) values (${x.e}, 'funcao.aluno', 'Estudante', 'Estudantes')`), true);
    assert.equal(await tenta(P_TOPO,
      `insert into terminologia (id_entidade, chave, singular, plural) values (${IPVC}, 'modulo', 'UC', 'UCs')`), false);
    assert.equal(await tenta(P_TOPO,
      `update terminologia set singular = 'X' where tipo_entidade = '${x.tipo}' and chave = 'modulo'`), false);
    assert.equal(await tenta(P_TERCEIRO,
      `insert into terminologia (id_entidade, chave, singular, plural) values (${x.e}, 'modulo', 'UC', 'UCs')`), false);
  });
});
