/**
 * Testes do editor de tipos de entidade e de presets
 * (migração 20261129_editor_tipos.sql e src/lib/tipos.js, menuPainel.js).
 *
 * A parte da base de dados corre num PostgreSQL em memória (PGlite), com
 * as migrações anteriores. Os dados vão do código para a base de dados e
 * voltam, como no editor: dadosDoTipo(...) → guardar_tipo(...).
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { tradutor } from './mensagens.mjs';
import { CHAVES, rotuloGrupo, osMeus } from '../src/lib/terminologia.js';
import { descreverPermissao, CHAVES_PERMISSOES } from '../src/lib/permissoes.js';
import {
  dadosDoTipo, dadosDoPreset, dadosParaGuardar, validarDados, normalizarConfig,
  slugFuncao, slugTipo, termosDosDados, mesmosDados, novaFuncao,
} from '../src/lib/tipos.js';
import { itensDoMenu } from '../src/lib/menuPainel.js';
import { agrupamentos, rotuloAno, rotuloSemestreCurto, anoSemestre } from '../src/lib/rotulos.js';

const ADMIN = u(1), PROF = u(2), OUTRO = u(3);
const ESCOLA = 1, M1 = 1;

let db, como, todos, valor;

/** Lê um tipo das tabelas para o formato do editor (como a página faz). */
async function lerTipo(slug) {
  const tipo = (await todos(`select id_tipo, slug, nome, descricao, config from tipos_entidade where slug = $1`, [slug]))[0];
  const funcoes = await todos(`select id_funcao, slug, ambito, nivel, permissoes, e_base from funcoes where id_tipo = $1`, [tipo.id_tipo]);
  const linhas = await todos(`select tipo_entidade, id_entidade, idioma, chave, singular, plural, genero from terminologia
                               where (tipo_entidade is null and id_entidade is null) or tipo_entidade = $1`, [slug]);
  return { tipo, dados: dadosDoTipo({ tipo, funcoes, linhas }) };
}

const guardar = (uid, idTipo, dados, nome = 'Tipo') =>
  como(uid, `select guardar_tipo($1, $2, null, $3)`, [idTipo, nome, JSON.stringify(dadosParaGuardar(dados))]);

/** Um tipo novo, criado a partir de um preset, com o seu id e os dados para o editor. */
let contador = 0;
async function tipoNovo(preset = 'escola') {
  const slug = `t-${preset}-${++contador}`;
  await como(ADMIN, `select aplicar_preset($1, $2, $3)`, [preset, slug, `Tipo ${contador}`]);
  return { slug, ...(await lerTipo(slug)) };
}

// As permissões comparam-se ordenadas (ao gravar ficam pela ordem do catálogo)
const funcoesNaBase = (slug) => todos(
  `select f.slug, f.ambito, f.nivel, array(select unnest(f.permissoes) order by 1) as permissoes, f.e_base
     from funcoes f join tipos_entidade t using (id_tipo)
    where t.slug = $1 order by f.nivel desc, f.slug`, [slug]);
const termosNaBase = (slug) => todos(
  `select idioma, chave, singular, plural, genero from terminologia
    where tipo_entidade = $1 and id_entidade is null order by idioma, chave`, [slug]);

const copia = (x) => structuredClone(x);

before(async () => {
  db = await criarAmbiente();
  ({ como, todos, valor } = ajudantes(db));
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (${ESCOLA}, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (1, 'Design', ${ESCOLA});
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', 1);
    insert into utilizadores (id_utilizadores, nome) values ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${OUTRO}', 'Outro');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
    alter table entidade alter column id_entidade restart with 1000;
    alter table programa alter column id_programa restart with 1000;
    alter table modulo   alter column id_modulo   restart with 1000;
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));
  await db.exec(sql('20261129_editor_tipos.sql'));
  await db.exec(sql('20261129_editor_tipos.sql')); // pode ser corrida mais do que uma vez
});

/* ─── Guardar um tipo ───────────────────────────────────────────── */

describe('Guardar um tipo', () => {
  it('o catálogo de termos é igual no código e na base de dados', async () => {
    assert.deepEqual(await valor(`select catalogo_chaves_termos()`), CHAVES);
  });

  it('ler e gravar sem mudar nada deixa o tipo igual (e completa os termos herdados)', async () => {
    const t = await tipoNovo('hospital');
    const antes = await funcoesNaBase(t.slug);
    await guardar(ADMIN, t.tipo.id_tipo, t.dados);
    assert.deepEqual(await funcoesNaBase(t.slug), antes);
    // O hospital não tinha 2.º agrupamento: passa a ter o da predefinição, por escrito
    assert.equal(await valor(
      `select singular from terminologia where tipo_entidade = $1 and chave = 'grupo2' and idioma = 'pt'`, [t.slug]), 'Semestre');
    const relido = await lerTipo(t.slug);
    assert.ok(mesmosDados(relido.dados, t.dados));
  });

  it('grava termos, painel e funções de uma só vez', async () => {
    const t = await tipoNovo('escola');
    const d = copia(t.dados);
    d.termos.pt.modulo = { singular: 'Unidade curricular', plural: 'Unidades curriculares', genero: 'f' };
    d.termos.en.modulo = { singular: 'Course unit', plural: 'Course units', genero: 'm' };
    d.config.biblioteca = false;
    d.config.grupo2.ligado = false;
    // Sai o coordenador; o professor deixa de gerir membros; entra um monitor, que passa a ser a base
    d.funcoes = d.funcoes.filter(f => f.slug !== 'coordenador');
    d.funcoes.find(f => f.slug === 'professor').permissoes = ['aprovar_trabalhos', 'gerir_projetos'];
    const monitor = novaFuncao(d, 'Monitor');
    monitor.termos.pt.plural = 'Monitores';
    monitor.nivel = 5;
    monitor.permissoes = ['submeter_trabalhos'];
    d.funcoes.forEach(f => { f.e_base = false; });
    monitor.e_base = true;
    d.funcoes.push(monitor);
    assert.deepEqual(validarDados(d), []);

    await guardar(ADMIN, t.tipo.id_tipo, d, 'Escola nova');

    assert.deepEqual((await funcoesNaBase(t.slug)).map(f => [f.slug, f.e_base]),
      [['diretor', false], ['professor', false], ['aluno', false], ['monitor', true]]);
    assert.deepEqual((await funcoesNaBase(t.slug)).find(f => f.slug === 'professor').permissoes,
      ['aprovar_trabalhos', 'gerir_projetos']);
    const config = await valor(`select config from tipos_entidade where slug = $1`, [t.slug]);
    assert.equal(config.biblioteca, false);
    assert.equal(config.grupo2.ligado, false);
    assert.equal(await valor(`select nome from tipos_entidade where slug = $1`, [t.slug]), 'Escola nova');
    const termos = await termosNaBase(t.slug);
    assert.ok(termos.some(l => l.chave === 'modulo' && l.idioma === 'pt' && l.singular === 'Unidade curricular' && l.genero === 'f'));
    assert.ok(termos.some(l => l.chave === 'funcao.monitor' && l.singular === 'Monitor'));
    assert.ok(!termos.some(l => l.chave === 'funcao.coordenador'));
  });

  it('as permissões ficam pela ordem do catálogo e sem repetições', async () => {
    const t = await tipoNovo('vazio');
    const d = copia(t.dados);
    d.funcoes[0].permissoes = ['usar_criador_video', 'submeter_trabalhos', 'usar_criador_video'];
    await como(ADMIN, `select guardar_tipo($1, 'X', null, $2)`, [t.tipo.id_tipo, JSON.stringify({ ...dadosParaGuardar(d), funcoes: d.funcoes })]);
    assert.deepEqual((await funcoesNaBase(t.slug))[0].permissoes, ['submeter_trabalhos', 'usar_criador_video']);
  });

  it('um nome de função em EN que ficou vazio sai (e o site usa o PT)', async () => {
    const t = await tipoNovo('escola');
    const d = copia(t.dados);
    d.funcoes.find(f => f.slug === 'aluno').termos.en = { singular: '', plural: '', genero: 'm' };
    await guardar(ADMIN, t.tipo.id_tipo, d);
    assert.equal(await valor(
      `select count(*)::int from terminologia where tipo_entidade = $1 and chave = 'funcao.aluno' and idioma = 'en'`, [t.slug]), 0);
    assert.equal(await valor(
      `select count(*)::int from terminologia where tipo_entidade = $1 and chave = 'funcao.aluno' and idioma = 'pt'`, [t.slug]), 1);
  });

  it('os termos próprios das entidades ficam como estão', async () => {
    const t = await tipoNovo('escola');
    await db.query(`insert into entidade (id_entidade, nome, tipo, slug) values (900, 'E', $1, 'e900')`, [t.slug]);
    await db.query(`insert into terminologia (id_entidade, chave, singular, plural) values (900, 'modulo', 'UC', 'UCs')`);
    const d = copia(t.dados);
    d.termos.pt.modulo.singular = 'Cadeira';
    await guardar(ADMIN, t.tipo.id_tipo, d);
    assert.equal(await valor(`select singular from terminologia where id_entidade = 900 and chave = 'modulo'`), 'UC');
  });

  it('só um administrador da plataforma grava', async () => {
    const t = await tipoNovo('escola');
    await assert.rejects(guardar(PROF, t.tipo.id_tipo, t.dados), /administrador da plataforma/);
    await assert.rejects(como(null, `select guardar_tipo($1, 'X', null, $2)`, [t.tipo.id_tipo, JSON.stringify(dadosParaGuardar(t.dados))]));
  });
});

/* ─── Funções com pessoas ───────────────────────────────────────── */

describe('Funções que já têm pessoas', () => {
  let t, idProfessor;

  before(async () => {
    t = await tipoNovo('escola');
    await db.exec(`insert into entidade (id_entidade, nome, tipo, slug) values (901, 'Escola com pessoas', '${t.slug}', 'e901');
                   insert into programa (id_programa, nome, id_entidade) values (901, 'P', 901);
                   insert into modulo (id_modulo, nome, id_programa) values (901, 'M', 901);`);
    idProfessor = t.dados.funcoes.find(f => f.slug === 'professor').id_funcao;
    await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values ($1, $2, 901)`, [PROF, idProfessor]);
  });

  it('não apaga uma função que alguém tem, e nesse caso não grava nada', async () => {
    const d = copia(t.dados);
    d.termos.pt.modulo.singular = 'Não devia ficar';
    d.funcoes = d.funcoes.filter(f => f.slug !== 'professor');
    await assert.rejects(guardar(ADMIN, t.tipo.id_tipo, d), /«Professor» está atribuída a 1 pessoa/);
    assert.equal(await valor(
      `select singular from terminologia where tipo_entidade = $1 and chave = 'modulo' and idioma = 'pt'`, [t.slug]), 'Disciplina');
    assert.equal(await valor(`select count(*)::int from atribuicoes where id_funcao = $1`, [idProfessor]), 1);
  });

  it('não muda o âmbito de uma função que alguém tem, mas muda o nome e as permissões', async () => {
    const d = copia(t.dados);
    d.funcoes.find(f => f.slug === 'professor').ambito = 'programa';
    await assert.rejects(guardar(ADMIN, t.tipo.id_tipo, d), /âmbito não pode mudar/);

    const d2 = copia(t.dados);
    const prof = d2.funcoes.find(f => f.slug === 'professor');
    prof.termos.pt = { singular: 'Docente', plural: 'Docentes', genero: 'm' };
    prof.permissoes = prof.permissoes.filter(p => p !== 'gerir_conteudo_3d');
    await guardar(ADMIN, t.tipo.id_tipo, d2);
    assert.equal(await valor(
      `select singular from terminologia where tipo_entidade = $1 and chave = 'funcao.professor' and idioma = 'pt'`, [t.slug]), 'Docente');
    assert.equal(await valor(`select count(*)::int from atribuicoes where id_funcao = $1`, [idProfessor]), 1);
  });

  it('o identificador de uma função não muda depois de criada', async () => {
    const d = copia(t.dados);
    d.funcoes.find(f => f.slug === 'professor').slug = 'docente';
    await assert.rejects(guardar(ADMIN, t.tipo.id_tipo, d), /não pode mudar depois de criada/);
  });

  it('não aceita uma função de outro tipo', async () => {
    const outro = await tipoNovo('museu');
    const d = copia(t.dados);
    d.funcoes[0].id_funcao = outro.dados.funcoes[0].id_funcao;
    await assert.rejects(guardar(ADMIN, t.tipo.id_tipo, d), /não pertence a este tipo/);
  });
});

/* ─── Validação: base de dados e browser com as mesmas regras ──── */

describe('Validação', () => {
  const casos = {
    'duas funções base':            d => { d.funcoes.forEach(f => { f.e_base = true; }); },
    'nenhuma função base':          d => { d.funcoes.forEach(f => { f.e_base = false; }); },
    'nenhuma função':               d => { d.funcoes = []; },
    'termo em PT por preencher':    d => { d.termos.pt.projeto.plural = '  '; },
    'termo com mais de 60 letras':  d => { d.termos.pt.trabalho.singular = 'x'.repeat(61); },
    'termo em EN a meio':           d => { d.termos.en.modulo = { singular: 'Course', plural: '', genero: 'm' }; },
    'nome de função por preencher': d => { d.funcoes[1].termos.pt.singular = ''; },
    'permissão que não existe':     d => { d.funcoes[0].permissoes = ['mandar_em_tudo']; },
    'nível 0':                      d => { d.funcoes[0].nivel = 0; },
    'nível com vírgula':            d => { d.funcoes[0].nivel = 2.5; },
    'âmbito desconhecido':          d => { d.funcoes[0].ambito = 'planeta'; },
    'identificador inválido':       d => { d.funcoes[0].slug = 'Com Espaços'; delete d.funcoes[0].id_funcao; },
    'identificador repetido':       d => { d.funcoes[1].slug = d.funcoes[0].slug; },
    '2.º agrupamento sem o 1.º':    d => { d.config.grupo1.ligado = false; d.config.grupo2.ligado = true; },
  };

  for (const [nome, estraga] of Object.entries(casos)) {
    it(`recusa: ${nome}`, async () => {
      const t = await tipoNovo('escola');
      const d = copia(t.dados);
      estraga(d);
      assert.ok(validarDados(d).length > 0, 'o browser devia avisar');
      // Sem passar por dadosParaGuardar, para a base de dados ver os dados tal como estão
      const bruto = { ...dadosParaGuardar(t.dados), ...d, funcoes: d.funcoes };
      await assert.rejects(como(ADMIN, `select guardar_tipo($1, 'X', null, $2)`, [t.tipo.id_tipo, JSON.stringify(bruto)]),
        undefined, 'a base de dados devia recusar');
    });
  }

  it('a base de dados recusa termos de chaves desconhecidas e idiomas desconhecidos', async () => {
    const t = await tipoNovo('escola');
    const d = dadosParaGuardar(t.dados);
    await assert.rejects(como(ADMIN, `select validar_dados_tipo($1)`,
      [JSON.stringify({ ...d, termos: { ...d.termos, pt: { ...d.termos.pt, qualquer: { singular: 'X', plural: 'Y' } } } })]), /desconhecido/);
    await assert.rejects(como(ADMIN, `select validar_dados_tipo($1)`,
      [JSON.stringify({ ...d, termos: { ...d.termos, fr: d.termos.pt } })]), /Idioma desconhecido/);
  });

  it('os dados de todos os presets iniciais são válidos (no browser e na base de dados)', async () => {
    const linhas = await todos(`select * from terminologia where tipo_entidade is null and id_entidade is null`);
    for (const { slug, dados } of await todos(`select slug, dados from presets`)) {
      const d = dadosDoPreset(dados, linhas);
      assert.deepEqual(validarDados(d), [], slug);
      await como(ADMIN, `select validar_dados_tipo($1)`, [JSON.stringify(dadosParaGuardar(d))]);
    }
  });
});

/* ─── Presets ───────────────────────────────────────────────────── */

describe('Presets no editor', () => {
  it('guardar um tipo como preset novo e aplicá-lo dá um tipo igual', async () => {
    const t = await tipoNovo('museu');
    const d = copia(t.dados);
    d.termos.pt.projeto = { singular: 'Obra', plural: 'Obras', genero: 'f' };
    await guardar(ADMIN, t.tipo.id_tipo, d);
    await como(ADMIN, `select guardar_preset('galeria', 'Galeria', 'Galerias de arte.', $1)`, [JSON.stringify(dadosParaGuardar(d))]);

    const dados = await valor(`select dados from presets where slug = 'galeria'`);
    assert.ok(dados.funcoes.every(f => !('id_funcao' in f)), 'o preset não guarda ids de funções');

    await como(ADMIN, `select aplicar_preset('galeria', 'galeria-1', 'Galeria 1')`);
    assert.deepEqual(await funcoesNaBase('galeria-1'), await funcoesNaBase(t.slug));
    assert.deepEqual(await termosNaBase('galeria-1'), await termosNaBase(t.slug));
  });

  it('editar um preset substitui-o, mas não mexe nos tipos já criados a partir dele', async () => {
    const linhas = await todos(`select * from terminologia where tipo_entidade is null and id_entidade is null`);
    const d = dadosDoPreset(await valor(`select dados from presets where slug = 'galeria'`), linhas);
    d.termos.pt.projeto.singular = 'Peça de arte';
    await como(ADMIN, `select guardar_preset('galeria', 'Galeria', null, $1)`, [JSON.stringify(dadosParaGuardar(d))]);
    assert.equal(await valor(`select dados #>> '{termos,pt,projeto,singular}' from presets where slug = 'galeria'`), 'Peça de arte');
    assert.equal(await valor(`select descricao from presets where slug = 'galeria'`), null);
    assert.equal(await valor(
      `select singular from terminologia where tipo_entidade = 'galeria-1' and chave = 'projeto' and idioma = 'pt'`), 'Obra');
  });

  it('só um administrador da plataforma guarda presets, e só com dados válidos', async () => {
    const t = await tipoNovo('escola');
    const d = dadosParaGuardar(t.dados);
    await assert.rejects(como(PROF, `select guardar_preset('x', 'X', null, $1)`, [JSON.stringify(d)]), /administrador da plataforma/);
    await assert.rejects(como(ADMIN, `select guardar_preset('Com Espaços', 'X', null, $1)`, [JSON.stringify(d)]), /identificador do preset/);
    await assert.rejects(como(ADMIN, `select guardar_preset('x', 'X', null, $1)`, [JSON.stringify({ ...d, funcoes: [] })]), /pelo menos uma função/);
  });

  it('o preset Vazio não se apaga nem muda de identificador; os outros apagam-se', async () => {
    await assert.rejects(como(ADMIN, `delete from presets where slug = 'vazio'`), /Vazio/);
    await assert.rejects(como(ADMIN, `update presets set slug = 'outro' where slug = 'vazio'`), /Vazio/);
    const r = await como(ADMIN, `delete from presets where slug = 'galeria' returning slug`);
    assert.equal(r.rows.length, 1);
    assert.equal((await como(PROF, `delete from presets where slug = 'museu' returning slug`)).rows.length, 0);
  });
});

/* ─── Código do editor (sem base de dados) ─────────────────────── */

describe('Ajudas do editor', () => {
  it('slugs a partir dos nomes', () => {
    assert.equal(slugTipo('Câmara Municipal'), 'camara-municipal');
    assert.equal(slugTipo('  Associação — Cultural! '), 'associacao-cultural');
    assert.equal(slugFuncao('Diretor de serviço'), 'diretor_de_servico');
    assert.equal(slugFuncao('Professor', ['professor', 'professor_2']), 'professor_3');
    assert.equal(slugFuncao('!!!'), 'funcao');
  });

  it('a configuração fica sempre completa', () => {
    const c = normalizarConfig({ biblioteca: false, grupo1: { ligado: true } });
    assert.equal(c.biblioteca, false);
    assert.equal(c.criador_video, true);
    assert.deepEqual(c.grupo1, { ligado: true, formato: 'ordinal' });
    assert.deepEqual(c.grupo2, { ligado: false, formato: 'ordinal' });
  });

  it('os agrupamentos escrevem-se conforme o formato e o género', () => {
    const t = (singular, genero = 'm', idioma = 'pt') => ({ singular, plural: '', genero, idioma });
    assert.equal(rotuloGrupo(t('Ano'), 1), '1.º ano');
    assert.equal(rotuloGrupo(t('Sala', 'f'), 2), '2.ª sala');
    assert.equal(rotuloGrupo(t('Piso'), 3, 'nome_numero'), 'Piso 3');
    assert.equal(rotuloGrupo(t('Year', 'm', 'en'), 1), '1st year');
    assert.equal(rotuloGrupo(t('Year', 'm', 'en'), 12), '12th year');
    assert.equal(rotuloGrupo(t('Year', 'm', 'en'), 22), '22nd year');
    assert.equal(osMeus({ singular: 'Submissão', plural: 'Submissões', genero: 'f', idioma: 'pt' }), 'As minhas submissões');
  });

  it('as permissões descrevem-se com os termos do tipo', async () => {
    const linhas = await todos(`select * from terminologia where tipo_entidade is null and id_entidade is null`);
    const hospital = termosDosDados(dadosDoPreset(await valor(`select dados from presets where slug = 'hospital'`), linhas));
    const texto = tradutor('plataforma.permissoes');
    assert.equal(descreverPermissao('aprovar_trabalhos', hospital, texto), 'Aprovar e rejeitar submissões');
    assert.equal(descreverPermissao('gerir_modulos', hospital, texto), 'Criar e editar serviços');
    assert.equal(descreverPermissao('gerir_entidade', hospital, texto), 'Editar os dados e o logo do hospital');
    // Em inglês, com os termos em inglês
    const emIngles = termosDosDados(dadosDoPreset(await valor(`select dados from presets where slug = 'hospital'`), linhas), 'en');
    assert.match(descreverPermissao('gerir_entidade', emIngles, tradutor('plataforma.permissoes', 'en')), /^Edit the .+’s details and logo$/);
    for (const idioma of ['pt', 'en']) {
      for (const p of CHAVES_PERMISSOES) assert.notEqual(descreverPermissao(p, hospital, tradutor('plataforma.permissoes', idioma)), p);
    }
  });

  it('o menu de cada função segue as permissões, as partes ligadas e os termos', async () => {
    const linhas = await todos(`select * from terminologia where tipo_entidade is null and id_entidade is null`);
    const d = dadosDoPreset(await valor(`select dados from presets where slug = 'hospital'`), linhas);
    const termos = termosDosDados(d);
    const menu = (slug, config = d.config) => itensDoMenu({
      permissoes: d.funcoes.find(f => f.slug === slug).permissoes, config, termos, funcaoBase: 'profissional', texto: tradutor('painel.menu'),
    }).filter(i => !i.divisor).map(i => i.rotulo);

    assert.deepEqual(menu('profissional'),
      ['Painel', 'As minhas submissões', 'Arquivo', 'Criador de vídeo', 'Notificações', 'Perfil']);
    const diretor = menu('diretor_servico');
    for (const item of ['Aprovações', 'Serviços', 'Conteúdos', 'Profissionais de saúde', 'Modelos 3D']) assert.ok(diretor.includes(item), item);
    assert.ok(!diretor.includes('Departamentos'));
    assert.ok(menu('administrador').includes('Hospital'));

    const semArquivo = menu('profissional', { ...d.config, biblioteca: false, criador_video: false });
    assert.deepEqual(semArquivo, ['Painel', 'As minhas submissões', 'Notificações', 'Perfil']);

    // Os divisores ficam só entre grupos (nunca no início, no fim ou dois seguidos)
    const itens = itensDoMenu({ permissoes: CHAVES_PERMISSOES, config: d.config, termos, funcaoBase: 'profissional', texto: tradutor('painel.menu') });
    assert.ok(!itens[0].divisor && !itens.at(-1).divisor);
    assert.ok(itens.every((i, k) => !(i.divisor && itens[k + 1]?.divisor)));
  });

  it('os agrupamentos das páginas públicas seguem o tipo (escola, hospital, empresa, museu)', async () => {
    // Sem tipo: os termos neutros
    assert.equal(anoSemestre(2, 1), '2.º grupo · 1.º subgrupo');
    assert.equal(rotuloAno(null), 'Sem grupo');
    assert.equal(rotuloSemestreCurto(1), '1.º subgrupo');
    assert.equal(rotuloAno('Opcional'), 'Opcional');

    const linhas = await todos(`select * from terminologia where tipo_entidade is null and id_entidade is null`);
    const doPreset = async slug => {
      const d = dadosDoPreset(await valor(`select dados from presets where slug = $1`, [slug]), linhas);
      return agrupamentos(termosDosDados(d), d.config);
    };
    const escola = await doPreset('escola');
    assert.equal(anoSemestre(1, 2, escola), '1.º ano · 2.º semestre');

    const hospital = await doPreset('hospital');
    assert.equal(anoSemestre(3, 1, hospital), 'Piso 3', 'o 2.º agrupamento está desligado no hospital');
    assert.equal(rotuloAno(null, hospital.g1), 'Sem piso');
    assert.equal(hospital.g1.termo.singular, 'Piso');

    const empresa = await doPreset('empresa');
    assert.equal(anoSemestre(1, 2, empresa), '', 'a empresa não tem agrupamentos');

    const museu = await doPreset('museu');
    assert.equal(anoSemestre(1, 2, museu), 'Piso 1 · Sala 2');
    assert.equal(rotuloSemestreCurto(2, museu.g2), 'Sala 2');
  });

  it('sem nome em EN, as frases em EN usam o nome em PT', async () => {
    const linhas = await todos(`select * from terminologia where tipo_entidade is null and id_entidade is null`);
    const d = dadosDoPreset(await valor(`select dados from presets where slug = 'escola'`), linhas);
    d.funcoes[0].termos.en = { singular: '', plural: '', genero: 'm' };
    assert.equal(termosDosDados(d, 'en')[`funcao.${d.funcoes[0].slug}`].singular, 'Diretor');
    assert.equal(termosDosDados(d, 'en').modulo.singular, 'Course');
  });
});
