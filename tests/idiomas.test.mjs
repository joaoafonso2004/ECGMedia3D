/**
 * Idiomas do site (português e inglês):
 *   • src/lib/idiomas.js: o cookie, os locales e a junção das mensagens;
 *   • messages/pt.json e messages/en.json: nenhuma tradução em falta, e os
 *     mesmos valores e as mesmas etiquetas nos dois;
 *   • os textos pedidos no código existem nas mensagens, e as páginas já
 *     traduzidas não têm textos fixos;
 *   • as frases com os termos de cada tipo de entidade, nos dois idiomas;
 *   • no painel, os erros que vêm da base de dados têm tradução.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createFormatter, createTranslator } from 'use-intl/core';
import { MENSAGENS, tradutor } from './mensagens.mjs';
import {
  IDIOMAS, IDIOMA_PADRAO, LOCALES, NOMES_IDIOMAS, FUSO_HORARIO,
  idiomaValido, localeDe, idiomaDoLocale, cookieDoIdioma, juntarMensagens, escolherMensagens,
} from '../src/lib/idiomas.js';
import {
  CHAVES, publicado, publicados, resolverTermos, maiuscula, minuscula, doTermo, aoTermo, nesteTermo, oTermo, osTermos,
} from '../src/lib/terminologia.js';
import { agrupamentos, rotuloAno, rotuloSemestreCurto, anoSemestre } from '../src/lib/rotulos.js';
import { erroDaBase } from '../src/lib/erros.js';
import { ORDENS, TIPOS_FICHEIRO, ESTADOS } from '../src/lib/trabalhos.js';
import { TIPOS_NOTIFICACAO } from '../src/lib/notificacoes.js';
import { ANIMACOES_MODULO } from '../src/lib/modelos3d.js';

const RAIZ = join(import.meta.dirname, '..');

/** { site: { inicio: { titulo: '…' } } } → { 'site.inicio.titulo': '…' } */
function planas(grupo, prefixo = '') {
  return Object.entries(grupo).reduce((todas, [chave, valor]) => ({
    ...todas,
    ...(typeof valor === 'object' ? planas(valor, `${prefixo}${chave}.`) : { [prefixo + chave]: valor }),
  }), {});
}
const TEXTOS = Object.fromEntries(IDIOMAS.map(i => [i, planas(MENSAGENS[i])]));

const emFalta = (de, noutro) => Object.keys(TEXTOS[de]).filter(c => !(c in TEXTOS[noutro]));

/** O que está dentro de cada par de chavetas de fora: 'a {b} {c, select, f {d}}' → ['b', 'c, select, f {d}'] */
function chavetas(texto) {
  const partes = [];
  let fundo = 0, inicio = 0;
  [...texto].forEach((c, i) => {
    if (c === '{' && fundo++ === 0) inicio = i + 1;
    if (c === '}' && --fundo === 0) partes.push(texto.slice(inicio, i));
  });
  return partes;
}

/** Os nomes dos valores de um texto, incluindo os que estão dentro de um select ou plural */
const valoresDe = texto => chavetas(texto).flatMap(p => {
  const [nome, ...resto] = p.split(',');
  return [nome.trim(), ...chavetas(resto.join(',')).flatMap(valoresDe)];
});

/** Os valores ({n}, {nome, select…}) e as etiquetas (<b>) de um texto, por ordem alfabética */
const pecas = texto => [...new Set([
  ...valoresDe(texto),
  ...[...texto.matchAll(/<(\w+)>/g)].map(m => `<${m[1]}>`),
])].sort();

/** O género dos termos ({genero, select…}) só faz falta em português */
const semGenero = lista => lista.filter(p => !p.startsWith('genero'));

/* ─── O idioma ─────────────────────────────────────────────────── */

describe('Idiomas: a escolha', () => {
  it('sem escolha, ou com um valor desconhecido, o site fica em português', () => {
    assert.equal(IDIOMA_PADRAO, 'pt');
    for (const valor of [undefined, null, '', 'fr', 'EN', '__proto__', '../en']) assert.equal(idiomaValido(valor), 'pt');
    assert.equal(idiomaValido('en'), 'en');
  });

  it('cada idioma tem um locale, um nome e mensagens', () => {
    for (const idioma of IDIOMAS) {
      assert.ok(NOMES_IDIOMAS[idioma]);
      assert.ok(Object.keys(TEXTOS[idioma]).length > 0);
      assert.equal(localeDe(idioma), LOCALES[idioma]);
      assert.equal(idiomaDoLocale(localeDe(idioma)), idioma);
    }
    assert.equal(localeDe('fr'), 'pt-PT');
    assert.equal(idiomaDoLocale(undefined), 'pt');
  });

  it('a escolha fica num cookie de todo o site, durante um ano', () => {
    assert.equal(cookieDoIdioma('en'), 'idioma=en; path=/; max-age=31536000; samesite=lax');
    assert.match(cookieDoIdioma('fr; domain=x'), /^idioma=pt; path/);
  });

  it('os números e as datas seguem o idioma e as horas de Portugal', () => {
    const formato = i => createFormatter({ locale: localeDe(i), timeZone: FUSO_HORARIO });
    assert.equal(formato('en').number(12345), '12,345');
    assert.doesNotMatch(formato('pt').number(12345), /[.,]/); // 12 345
    const noite = new Date('2026-07-01T23:30:00Z'); // em Lisboa já é dia 2
    assert.equal(formato('pt').dateTime(noite, { day: 'numeric', month: 'long' }), '2 de julho');
    assert.equal(formato('en').dateTime(noite, { day: 'numeric', month: 'long' }), '2 July');
  });

  it('em português de Portugal, zero é plural', () => {
    const frase = createTranslator({ locale: localeDe('pt'), messages: { n: '{n, plural, one {# projeto} other {# projetos}}' } });
    assert.equal(frase('n', { n: 0 }), '0 projetos');
    assert.equal(frase('n', { n: 1 }), '1 projeto');
  });
});

/* ─── As mensagens ─────────────────────────────────────────────── */

describe('Idiomas: as mensagens', () => {
  it('não falta nenhuma tradução em nenhum dos idiomas', () => {
    assert.deepEqual(emFalta('pt', 'en'), [], 'faltam em messages/en.json');
    assert.deepEqual(emFalta('en', 'pt'), [], 'faltam em messages/pt.json');
  });

  it('não há textos vazios', () => {
    for (const i of IDIOMAS) {
      assert.deepEqual(Object.entries(TEXTOS[i]).filter(([, v]) => typeof v !== 'string' || !v.trim()).map(([c]) => c), []);
    }
  });

  it('os valores e as etiquetas são os mesmos nos dois idiomas', () => {
    for (const chave of Object.keys(TEXTOS.pt)) assert.deepEqual(semGenero(pecas(TEXTOS.en[chave])), semGenero(pecas(TEXTOS.pt[chave])), chave);
  });

  it('todas as mensagens estão bem escritas (o next-intl consegue lê-las)', () => {
    for (const i of IDIOMAS) {
      for (const [chave, texto] of Object.entries(TEXTOS[i])) {
        const valores = Object.fromEntries(pecas(texto).map(p => (p.startsWith('<') ? [p.slice(1, -1), partes => partes] : [p, 1])));
        const t = createTranslator({ locale: localeDe(i), messages: MENSAGENS[i], onError: e => { throw e; } });
        assert.ok(t.markup(chave, valores), `${i}: ${chave}`);
      }
    }
  });

  it('um texto por traduzir aparece em português, e não com o nome da chave', () => {
    const base = { a: { b: 'um', c: 'dois' }, d: 'três' };
    assert.deepEqual(juntarMensagens(base, { a: { b: 'one' } }), { a: { b: 'one', c: 'dois' }, d: 'três' });
    assert.deepEqual(juntarMensagens(base), base);
    assert.equal(base.a.b, 'um'); // a base não muda
  });

  it('o browser só recebe os grupos pedidos', () => {
    assert.deepEqual(escolherMensagens({ comum: 1, site: 2, painel: 3 }, ['comum', 'site', 'outro']), { comum: 1, site: 2 });
  });
});

/* ─── O código ─────────────────────────────────────────────────── */

const ficheiros = readdirSync(join(RAIZ, 'src'), { recursive: true })
  .filter(f => /\.jsx?$/.test(f))
  .map(f => [f, readFileSync(join(RAIZ, 'src', f), 'utf8')]);

/** const t = useTranslations('site.inicio') · const t = await getTranslations('site.inicio') */
const TRADUTOR = /const (\w+) = (?:useTranslations|await getTranslations)\('([\w.]+)'\)/g;

/** Páginas e componentes já traduzidos: não podem voltar a ter textos fixos */
const TRADUZIDOS = [
  'app/layout.js', 'app/page.js', 'app/error.js', 'app/not-found.js', 'app/pesquisa/page.js', 'app/entrar/page.js',
  'app/entrar/pecas.jsx', 'app/entrar/nova-passe/page.js',
  'app/[entidade]/page.js', 'app/[entidade]/[programa]/page.js', 'app/[entidade]/[programa]/[modulo]/page.js',
  'app/[entidade]/[programa]/[modulo]/[projeto]/page.js',
  ...['SiteHeader', 'SiteFooter', 'SeletorIdioma', 'BotaoTema', 'Localizacao', 'CampoPesquisa', 'ModulosGrid', 'ModuloCard',
    'GaleriaModulo', 'FicheirosProjeto', 'PalcoProjeto', 'Miniatura', 'Lightbox', 'VisualizadorModelo', 'LogoPrograma',
  ].map(c => `components/${c}.jsx`),
  // O painel: estrutura, início, aprovações, trabalhos, biblioteca, perfil, notificações e gestão
  ...['layout.js', 'EstruturaPainel.js', 'PainelContexto.js', 'page.js', '[...resto]/page.js', 'aprovacoes/page.js', 'aprovacoes/pecas.jsx',
    'trabalhos/page.js', 'trabalhos/pecas.jsx', 'biblioteca/page.js', 'perfil/page.js', 'notificacoes/page.js',
    'membros/page.js', 'modulos/page.js', 'projetos/page.js', 'programas/page.js', 'modelos/page.js', 'videos/page.js',
    'entidade/page.js', 'termos/page.js',
  ].map(f => `app/painel/${f}`),
  ...['painel/PainelEstrutura', 'painel/Pagina', 'painel/Trabalho', 'painel/ConteudoDosModulos', 'painel/AjustesModelo', 'tipos/ui',
    'NotificacoesPagina', 'NotificacoesSino',
    'mensagens/Mensagens', 'mensagens/JanelaMensagens', 'mensagens/Listas', 'mensagens/Conversa', 'mensagens/pecas', 'mensagens/BotaoFalar',
  ].map(c => `components/${c}.jsx`),
  'app/api/membros/route.js',
  // O criador de vídeo (os nomes das opções das listas estão em criador.opcoes: ver tests/criador_textos.test.mjs)
  'app/painel/criador/layout.js', 'app/painel/criador/page.js', 'app/api/assistente-video/route.js',
  ...['AjudaAtalhos', 'Assistente', 'CamposPost', 'Cena', 'CriadorVideo', 'EstiloVideo', 'LinhaDoTempo', 'MovimentoEstudio',
    'PainelCena', 'PainelItem', 'PalcoPronto', 'PresetsGuardados', 'cenario', 'controlos', 'objetos',
  ].map(c => `components/criador-video/${c}.jsx`),
  ...['som', 'exportar', 'textos'].map(c => `components/criador-video/${c}.js`),
  // A Plataforma: entidades, tipos de entidade e presets
  ...['layout.js', 'entidades/page.js', 'tipos/page.js', 'tipos/[slug]/page.js', 'presets/[slug]/page.js'].map(f => `app/painel/plataforma/${f}`),
  ...['EditorTipo', 'SeparadorVocabulario', 'SeparadorFuncoes', 'SeparadorPainel', 'SeparadorPreVisualizacao'].map(c => `components/tipos/${c}.jsx`),
];

/** As funções que recebem os textos de quem as chama, e o grupo de onde eles vêm */
const COM_TEXTO = {
  'ficheiros.js': ['painel.ficheiro'], 'envio.js': ['painel.ficheiro'], 'trabalhos.js': ['painel.ficheiro'],
  'perfil.js': ['painel.perfil.validar'], 'menuPainel.js': ['painel.menu'], 'notificacoes.js': ['painel.notificacoes'],
  'estrutura.js': ['painel.validar', 'painel.membros.api'], 'termosDoPainel.js': ['painel.validar'],
  'assistente.js': ['criador'], 'tipos.js': ['plataforma'], 'permissoes.js': ['plataforma.permissoes'],
};

/** Nomes próprios e símbolos que são iguais em todos os idiomas */
const IGUAIS = ['ECGMedia3D', 'unipvc', '3D', 'A → Z', 'Z → A', 'https://…', 'Ctrl + Z', 'Ctrl + Y', 's'];

/** Os textos fixos de um ficheiro: com acentos, soltos entre etiquetas, ou em aria-label, placeholder… */
function textosFixos(codigo) {
  const limpo = codigo
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '')
    .replace(/console\.\w+\(.*$/gm, '');
  return [
    ...[...limpo.matchAll(/.*[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ].*/g)].map(m => m[0].trim()),
    ...[...limpo.matchAll(/\b(?:aria-label|placeholder|title|alt|titulo|rotulo)="([^"]*[A-Za-z][^"]*)"/g)].map(m => m[1]),
    ...[...limpo.matchAll(/(?<!=)>([^<>{}=;()]*[A-Za-z][^<>{}=;()]*)[<{]/g)].map(m => m[1].trim()), // (?<!=): não as setas =>
    ...[...limpo.matchAll(/\}\s*([A-Za-z][^<>{}=;()'"`]*)</g)].map(m => m[1].trim()),
  ].filter(texto => !IGUAIS.includes(texto) && !/^:|&&|^return$|^,\s*\w+:$/.test(texto)); // ": icone ?", "0 && n", "return" e ", chave:" são código
}

describe('Idiomas: os textos usados no código', () => {
  it('cada texto pedido com t(…) existe nas mensagens', () => {
    let vistos = 0;
    for (const [ficheiro, codigo] of ficheiros) {
      // A mesma variável pode ter grupos diferentes em funções diferentes do ficheiro
      const grupos = {};
      for (const [, nome, grupo] of codigo.matchAll(TRADUTOR)) (grupos[nome] ??= []).push(grupo);
      for (const [nome, prefixos] of Object.entries(grupos)) {
        for (const [, chave] of codigo.matchAll(new RegExp(`(?<![\\w.])${nome}(?:\\.rich|\\.markup)?\\('([\\w.]+)'`, 'g'))) {
          vistos++;
          assert.ok(prefixos.some(p => `${p}.${chave}` in TEXTOS.pt), `${ficheiro}: falta o texto "${chave}" em ${prefixos.join(' ou ')}`);
        }
        // Chaves que só se sabem ao correr, t(`grupos.${…}`): pelo menos o grupo tem de existir
        for (const [, grupo] of codigo.matchAll(new RegExp(`(?<![\\w.])${nome}\\(\`([\\w.]+\\.)\\$\\{`, 'g'))) {
          assert.ok(prefixos.some(p => Object.keys(TEXTOS.pt).some(c => c.startsWith(`${p}.${grupo}`))), `${ficheiro}: falta o grupo "${grupo}"`);
        }
      }
    }
    assert.ok(vistos > 30, `só foram encontrados ${vistos} textos: a procura deixou de funcionar?`);
  });

  it('as funções de src/lib que recebem os textos só pedem os que existem', () => {
    for (const [ficheiro, grupos] of Object.entries(COM_TEXTO)) {
      const codigo = readFileSync(join(RAIZ, 'src', 'lib', ficheiro), 'utf8');
      const chaves = [...codigo.matchAll(/(?<![\w.])texto\('([\w.]+)'/g)].map(m => m[1]);
      assert.ok(chaves.length > 0, ficheiro);
      for (const c of chaves) assert.ok(grupos.some(g => `${g}.${c}` in TEXTOS.pt), `${ficheiro}: falta "${c}" em ${grupos.join(' ou ')}`);
    }
  });

  it('nenhum tradutor é criado de uma forma que o teste anterior não veja', () => {
    for (const [ficheiro, codigo] of ficheiros) {
      const todos = [...codigo.matchAll(/(?:useTranslations|getTranslations)\(/g)].length;
      assert.equal([...codigo.matchAll(TRADUTOR)].length, todos, ficheiro);
    }
  });

  it('o seletor PT | EN está no cabeçalho do site e no painel', () => {
    for (const f of ['SiteHeader.jsx', join('painel', 'PainelEstrutura.jsx')]) {
      assert.match(readFileSync(join(RAIZ, 'src', 'components', f), 'utf8'), /<SeletorIdioma/);
    }
  });

  it('as páginas já traduzidas não têm textos fixos', () => {
    assert.deepEqual(textosFixos('<p aria-label="Menu">Olá</p>'), ['<p aria-label="Menu">Olá</p>', 'Menu', 'Olá']);
    for (const f of TRADUZIDOS) assert.deepEqual(textosFixos(readFileSync(join(RAIZ, 'src', f), 'utf8')), [], f);
  });

  it('as páginas públicas pedem os termos no idioma escolhido', () => {
    const ler = (...partes) => readFileSync(join(RAIZ, 'src', ...partes), 'utf8');
    assert.match(ler('app', 'page.js'), /getLinhasTerminologia\(supabase, idioma\)/);
    assert.match(ler('lib', 'publico.js'), /getTermos\(supabase, entidade, idiomaDoLocale\(await getLocale\(\)\)\)/);
    // As outras usam getTermosDe (de publico.js), e não getTermos, que sem idioma responde em português
    for (const f of TRADUZIDOS) assert.doesNotMatch(ler(f), /\bgetTermos\(/, f);
  });

  it('a pesquisa tem um título para cada grupo de resultados', () => {
    const chaves = [...readFileSync(join(RAIZ, 'src', 'app', 'pesquisa', 'page.js'), 'utf8').matchAll(/\{ chave: '(\w+)',\s+tipos:/g)].map(m => m[1]);
    assert.equal(chaves.length, 4);
    for (const c of ['tudo', ...chaves]) assert.ok(TEXTOS.pt[`site.pesquisa.grupos.${c}`], c);
  });

  it('cada tipo de ficheiro, estado, ordem e notificação tem nome', () => {
    assert.deepEqual(MENSAGENS.pt.comum.tipos, { imagem: 'Imagem', video: 'Vídeo', modelo: 'Modelo 3D', outro: 'Ficheiro' });
    for (const x of TIPOS_FICHEIRO) assert.ok(`painel.ficheiro.tipos.${x.tipo}` in TEXTOS.pt, x.tipo);
    for (const e of ESTADOS) {
      assert.ok(`painel.trabalho.estados.${e}` in TEXTOS.pt, e);
      assert.ok(`painel.trabalhos.detalhe.explicacao.${e}` in TEXTOS.pt, e);
    }
    for (const o of Object.keys(ORDENS)) assert.ok(`painel.ordens.${o}` in TEXTOS.pt, o);
    for (const n of Object.keys(TIPOS_NOTIFICACAO)) {
      for (const c of [`tipos.${n}`, `textos.${n}.titulo`, `textos.${n}.mensagem`]) assert.ok(`painel.notificacoes.${c}` in TEXTOS.pt, c);
    }
  });

  it('os textos do painel só vão para o browser dentro do painel', () => {
    const ler = (...partes) => readFileSync(join(RAIZ, 'src', 'app', ...partes), 'utf8');
    assert.match(ler('layout.js'), /\['comum', 'site'\]/);
    assert.match(ler('painel', 'layout.js'), /\['comum', 'site', 'painel'\]/);
    // Os textos do criador de vídeo são muitos: só vão para a página dele
    assert.match(ler('painel', 'criador', 'layout.js'), /\['comum', 'site', 'painel', 'criador'\]/);
    assert.match(ler('painel', 'plataforma', 'layout.js'), /\['comum', 'site', 'painel', 'plataforma'\]/);
  });

  it('o painel lê os termos nos dois idiomas e mostra os do idioma escolhido', () => {
    const codigo = readFileSync(join(RAIZ, 'src', 'app', 'painel', 'PainelContexto.js'), 'utf8');
    assert.doesNotMatch(codigo, /\.eq\('idioma'/);
    assert.match(codigo, /resolverTermos\(linhas, entidade, idioma\)/);
  });

  it('os avisos da página de entrada existem', () => {
    const codigo = readFileSync(join(RAIZ, 'src', 'app', 'entrar', 'page.js'), 'utf8');
    const avisos = new Set([...codigo.matchAll(/'(avisos\.\w+)'/g)].map(m => m[1]));
    assert.ok(avisos.size >= 14);
    for (const a of avisos) assert.ok(`site.entrada.${a}` in TEXTOS.pt, a);
    assert.doesNotMatch(codigo, /set(?:Error|Success)\('(?!avisos\.|')/); // nunca um texto fixo
  });
});

describe('Idiomas: termos', () => {
  it('um só projeto publicado, nos dois idiomas', () => {
    assert.equal(publicado(resolverTermos([], null).projeto), 'Projeto publicado');
    assert.equal(publicado({ singular: 'Obra', plural: 'Obras', genero: 'f' }), 'Obra publicada');
    assert.equal(publicado(resolverTermos([], null, 'en').projeto), 'Published project');
  });

  /** Os termos de uma escola, de uma empresa e de um hospital, como estão na base de dados */
  const linha = (tipo_entidade, idioma, chave, singular, plural, genero) => ({ tipo_entidade, id_entidade: null, idioma, chave, singular, plural, genero });
  const LINHAS = [
    linha('escola', 'pt', 'modulo', 'Disciplina', 'Disciplinas', 'f'), linha('escola', 'en', 'modulo', 'Course', 'Courses', 'm'),
    linha('escola', 'pt', 'grupo1', 'Ano', 'Anos', 'm'), linha('escola', 'en', 'grupo1', 'Year', 'Years', 'm'),
    linha('escola', 'pt', 'grupo2', 'Semestre', 'Semestres', 'm'), linha('escola', 'en', 'grupo2', 'Semester', 'Semesters', 'm'),
    linha('empresa', 'pt', 'modulo', 'Equipa', 'Equipas', 'f'), linha('empresa', 'en', 'modulo', 'Team', 'Teams', 'm'),
    linha('empresa', 'pt', 'trabalho', 'Entrega', 'Entregas', 'f'), linha('empresa', 'en', 'trabalho', 'Deliverable', 'Deliverables', 'm'),
    linha('empresa', 'pt', 'biblioteca', 'Repositório', 'Repositórios', 'm'), linha('empresa', 'en', 'biblioteca', 'Repository', 'Repositories', 'm'),
    linha('hospital', 'pt', 'modulo', 'Serviço', 'Serviços', 'm'), linha('hospital', 'en', 'modulo', 'Service', 'Services', 'm'),
    linha('hospital', 'pt', 'grupo1', 'Piso', 'Pisos', 'm'), linha('hospital', 'en', 'grupo1', 'Floor', 'Floors', 'm'),
    linha('hospital', 'pt', 'projeto', 'Conteúdo', 'Conteúdos', 'm'), linha('hospital', 'en', 'projeto', 'Content', 'Contents', 'm'),
  ];
  const termos = (tipo, idioma) => resolverTermos(LINHAS, { id_entidade: 1, tipo }, idioma);
  const frases = (idioma, grupo) => createTranslator({ locale: localeDe(idioma), messages: MENSAGENS[idioma], namespace: `site.${grupo}`, onError: e => { throw e; } });

  it('a biblioteca vazia concorda com os termos de cada tipo', () => {
    const frase = (tipo, idioma) => {
      const t = termos(tipo, idioma);
      return frases(idioma, 'modulo')('semTrabalhos', {
        trabalhos: minuscula(t.trabalho.plural), biblioteca: minuscula(t.biblioteca.singular), modulo: minuscula(t.modulo.singular),
        genero: t.trabalho.genero, generoBiblioteca: t.biblioteca.genero, generoModulo: t.modulo.genero,
      });
    };
    assert.equal(frase('escola', 'pt'), 'Ainda não há trabalhos aprovados na biblioteca da disciplina.');
    assert.equal(frase('empresa', 'pt'), 'Ainda não há entregas aprovadas no repositório da equipa.');
    assert.equal(frase('escola', 'en'), "There are no approved works in this course's library yet.");
    assert.equal(frase('empresa', 'en'), "There are no approved deliverables in this team's repository yet.");
  });

  it('em português, as frases ficam iguais às que o site já tinha', () => {
    for (const tipo of ['escola', 'empresa', 'hospital']) {
      const t = termos(tipo, 'pt');
      const modulo = { modulo: minuscula(t.modulo.singular), genero: t.modulo.genero };
      const projetos = minuscula(publicados(t.projeto));
      assert.equal(frases('pt', 'modulo')('semProjetos', { projetos, ...modulo }), `Ainda não há ${projetos} ${nesteTermo(t.modulo)}.`);
      assert.equal(frases('pt', 'modulo')('projetosDoModulo', { projetos: t.projeto.plural, ...modulo }), `${t.projeto.plural} ${doTermo(t.modulo)}`);
      assert.equal(frases('pt', 'projeto')('voltar', modulo), `Voltar ${aoTermo(t.modulo)}`);
      assert.equal(frases('pt', 'projeto')('ficheiros', { projeto: minuscula(t.projeto.singular), genero: t.projeto.genero }), `Ficheiros ${doTermo(t.projeto)}`);
    }
  });

  it('em inglês, começam por maiúscula onde são títulos', () => {
    const t = termos('escola', 'en');
    assert.equal(maiuscula(frases('en', 'modulo')('daComunidade', { biblioteca: minuscula(t.biblioteca.singular) })), 'Community library');
    assert.equal(maiuscula(frases('en', 'projeto')('ficheiros', { projeto: minuscula(t.projeto.singular), genero: t.projeto.genero })), 'Project files');
    assert.equal(frases('en', 'projeto')('anexos', { n: 1 }), '1 attachment');
  });

  it('o ano, o semestre e o piso dos módulos também mudam de idioma', () => {
    const escola = agrupamentos(termos('escola', 'en'));
    assert.equal(anoSemestre(2, 1, escola), '2nd year · 1st semester');
    assert.equal(rotuloAno(null, escola.g1), 'No year');
    assert.equal(rotuloSemestreCurto(1, escola.g2), '1st sem.');
    const config = { grupo1: { ligado: true, formato: 'nome_numero' }, grupo2: { ligado: false, formato: 'ordinal' } };
    assert.equal(anoSemestre(1, null, agrupamentos(termos('hospital', 'en'), config)), 'Floor 1');
    assert.equal(anoSemestre(1, null, agrupamentos(termos('hospital', 'pt'), config)), 'Piso 1');
  });
});

describe('Idiomas: o painel', () => {
  // Trabalho (género), biblioteca, módulo e entidade de cada tipo
  const T = (singular, plural, genero) => ({ singular, plural, genero });
  const TIPOS = {
    escola: { trabalho: T('Trabalho', 'Trabalhos', 'm'), biblioteca: T('Biblioteca', 'Bibliotecas', 'f'), modulo: T('Disciplina', 'Disciplinas', 'f'), entidade: T('Escola', 'Escolas', 'f') },
    empresa: { trabalho: T('Entrega', 'Entregas', 'f'), biblioteca: T('Repositório', 'Repositórios', 'm'), modulo: T('Equipa', 'Equipas', 'f'), entidade: T('Empresa', 'Empresas', 'f') },
    hospital: { trabalho: T('Submissão', 'Submissões', 'f'), biblioteca: T('Arquivo', 'Arquivos', 'm'), modulo: T('Serviço', 'Serviços', 'm'), entidade: T('Hospital', 'Hospitais', 'm') },
  };
  const g = (t, m, f) => (t.genero === 'f' ? f : m);

  it('em português, as frases com termos ficam iguais às que o painel já tinha', () => {
    for (const t of Object.values(TIPOS)) {
      const trabalhos = minuscula(t.trabalho.plural), biblioteca = minuscula(t.biblioteca.singular);
      const modulo = minuscula(t.modulo.singular), modulos = minuscula(t.modulo.plural), entidade = minuscula(t.entidade.singular);
      const genero = t.trabalho.genero, generoModulo = t.modulo.genero, generoEntidade = t.entidade.genero;
      const doModulo = doTermo(t.modulo);

      assert.equal(tradutor('painel.aprovacoes')('descricao', { trabalhos: maiuscula(trabalhos), modulos, biblioteca, genero, generoModulo, generoBiblioteca: t.biblioteca.genero }),
        `${maiuscula(trabalhos)} ${g(t.trabalho, 'enviados', 'enviadas')} ${g(t.modulo, 'nos', 'nas')} ${modulos} onde aprovas. `
        + `Aprovar publica-${g(t.trabalho, 'o', 'a')} ${g(t.biblioteca, 'no', 'na')} ${biblioteca}; rejeitar pede um motivo.`);
      assert.equal(tradutor('painel.aprovacoes')('semModulos', { trabalhos, modulo, entidade, genero: generoEntidade, generoModulo }),
        `Não aprovas ${trabalhos} em ${g(t.modulo, 'nenhum', 'nenhuma')} ${modulo} ${g(t.entidade, 'deste', 'desta')} ${entidade}.`);
      assert.equal(tradutor('painel.trabalhos')('semModulos', { trabalhos, modulo, entidade, genero, generoModulo, generoEntidade }),
        `Não podes enviar ${trabalhos} para aprovação em ${g(t.modulo, 'nenhum', 'nenhuma')} ${modulo} ${g(t.entidade, 'deste', 'desta')} ${entidade}. `
        + `Podes guardá-${g(t.trabalho, 'los', 'las')} como pessoais.`);
      assert.equal(tradutor('painel.biblioteca')('descricao', { trabalhos, modulos, modulo, entidade, genero, generoModulo, generoEntidade }),
        `${g(t.trabalho, 'Os', 'As')} ${trabalhos} ${g(t.trabalho, 'aprovados', 'aprovadas')} ${g(t.modulo, 'nos', 'nas')} ${modulos} ${g(t.entidade, 'deste', 'desta')} ${entidade}. `
        + `São ${g(t.trabalho, 'os mesmos', 'as mesmas')} que aparecem no site, na página de cada ${modulo}.`);
      const explicacao = estado => tradutor('painel.trabalhos.detalhe')(`explicacao.${estado}`, { trabalho: minuscula(t.trabalho.singular), modulo, genero, generoModulo });
      assert.equal(explicacao('pessoal'), `Só tu vês ${oTermo(t.trabalho)}. Quando estiver pront${g(t.trabalho, 'o', 'a')}, envia-${g(t.trabalho, 'o', 'a')} para aprovação.`);
      assert.equal(explicacao('aprovado'), `Está públic${g(t.trabalho, 'o', 'a')} na página ${doModulo}. Para ${g(t.trabalho, 'o', 'a')} mudares, retira-${g(t.trabalho, 'o', 'a')} primeiro.`);
      assert.equal(tradutor('painel.funcoes')('nenhuma', { entidade, genero: generoEntidade }),
        `Ainda não tens funções ${nesteTermo(t.entidade)}. Fala com quem gere ${oTermo(t.entidade)}.`);
      assert.equal(tradutor('painel.trabalho')('retirado', { titulo: 'Robô', biblioteca, genero: t.biblioteca.genero }), `«Robô» saiu ${doTermo(t.biblioteca)}.`);
    }
  });

  it('na gestão, as frases com termos ficam iguais às que o painel já tinha', () => {
    const geral = tradutor('painel.geral');
    for (const t of Object.values(TIPOS)) {
      const m = t.modulo, termo = m.singular, genero = m.genero;
      assert.equal(geral('filtroTodos', { termo, genero }), `${termo}: tod${g(m, 'os', 'as')}`);
      assert.equal(geral('criado', { termo, genero }), `${termo} criad${g(m, 'o', 'a')}.`);
      assert.equal(geral('apagado', { termo, genero }), `${termo} apagad${g(m, 'o', 'a')}.`);
      assert.equal(geral('naoPodesApagar', { termo: minuscula(termo), genero }), `Não tens permissão para apagar ${oTermo(m)}.`);
      assert.equal(tradutor('painel.conteudo')('mostrarTodos', { genero }), `Mostrar: tod${g(m, 'os', 'as')}`);
      assert.equal(
        tradutor('painel.programas')('apagarTexto', { modulos: `3 ${minuscula(m.plural)}`, projetos: 'projetos', trabalhos: t.trabalho.plural, genero: t.trabalho.genero, generoProjeto: 'm' }),
        `Também se apagam 3 ${minuscula(m.plural)} e os seus projetos. ${t.trabalho.plural} já ${g(t.trabalho, 'enviados', 'enviadas')} `
        + `ficam com quem ${g(t.trabalho, 'os', 'as')} fez. Não se pode desfazer.`);
    }
    // O possessivo concorda com o termo do projeto (antes era sempre "os seus")
    assert.match(tradutor('painel.programas')('apagarTexto', { modulos: '2 equipas', projetos: 'peças', trabalhos: 'Entregas', genero: 'f', generoProjeto: 'f' }), /as suas peças/);
    const conteudo = tradutor('painel.conteudo');
    assert.equal(conteudo('naoPodesTirar', { caso: 'modelo' }), 'Não tens permissão para tirar o modelo 3D.');
    assert.equal(conteudo('tirado', { caso: 'video' }), 'Vídeo tirado.');
    assert.equal(conteudo('por', { caso: 'video' }), 'Pôr vídeo');
    // Antes dizia sempre "o módulo" ou "o programa"; agora usa o termo da entidade
    assert.equal(tradutor('painel.membros')('escolheOnde', { onde: 'disciplina', genero: 'f' }), 'Escolhe a disciplina onde vale.');
  });

  it('em inglês, a gestão também leva os termos', () => {
    const geral = tradutor('painel.geral', 'en');
    assert.equal(geral('filtroTodos', { termo: 'Course', genero: 'f' }), 'Course: all');
    assert.equal(geral('naoPodesApagar', { termo: 'course', genero: 'f' }), "You don't have permission to delete the course.");
    assert.equal(tradutor('painel.conteudo', 'en')('vazio', { caso: 'modelo', modulos: 'courses' }), 'There are no courses yet where you can add the 3D model.');
    assert.equal(tradutor('painel.projetos', 'en')('apagarTexto', { n: 3 }), 'The cover and the 3 files in the gallery are deleted too. This cannot be undone.');
    assert.equal(tradutor('painel.membros', 'en')('contagem', { n: 1, total: 1 }), '1 of 1 person');
  });

  it('cada termo da página Termos e cada animação têm nome nos dois idiomas', () => {
    for (const idioma of ['pt', 'en']) {
      const { termos, ajustes } = MENSAGENS[idioma].painel;
      for (const c of CHAVES) assert.ok(termos.chaves[c]?.nome && termos.chaves[c]?.ajuda, `${idioma}: ${c}`);
      for (const { valor } of ANIMACOES_MODULO) assert.ok(ajustes.animacoes[valor]?.nome && ajustes.animacoes[valor]?.descricao, `${idioma}: ${valor}`);
    }
  });

  it('em inglês, as frases levam os mesmos termos', () => {
    assert.equal(tradutor('painel.aprovacoes', 'en')('descricao', { trabalhos: 'Works', modulos: 'courses', biblioteca: 'library' }),
      'Works sent to the courses where you approve. Approving publishes them in the library; rejecting asks for a reason.');
    assert.equal(tradutor('painel.aprovacoes', 'en')('pendentes', { n: 1, trabalhos: 'deliverable', modulos: 'teams' }), '1 pending deliverable in your teams');
    assert.equal(tradutor('painel.biblioteca', 'en')('vazio', { trabalhos: 'submissions', biblioteca: 'archive' }), 'There are no approved submissions in the archive yet.');
  });

  it('o plural de uma função: "os alunos", "as enfermeiras", "the students"', () => {
    const { pt, en } = { pt: resolverTermos([], null), en: resolverTermos([], null, 'en') };
    assert.equal(osTermos({ ...pt.modulo, singular: 'Disciplina', plural: 'Disciplinas', genero: 'f' }), 'as disciplinas');
    assert.equal(osTermos({ ...pt.modulo, singular: 'Aluno', plural: 'Alunos', genero: 'm' }), 'os alunos');
    assert.equal(osTermos({ ...en.modulo, singular: 'Student', plural: 'Students' }), 'the students');
  });

  it('os erros que a base de dados escreve aparecem no idioma escolhido', () => {
    const sql = readdirSync(join(RAIZ, 'supabase', 'migrations')).sort()
      .map(f => readFileSync(join(RAIZ, 'supabase', 'migrations', f), 'utf8')).join('\n');
    const daBase = [...sql.matchAll(/raise exception\s+'((?:[^']|'')+)'/g)].map(m => m[1]);
    const [pt, en] = [tradutor('painel.erros'), tradutor('painel.erros', 'en')];
    // Cada erro conhecido existe mesmo nas migrações, com o mesmo texto em português
    for (const chave of Object.keys(MENSAGENS.pt.painel.erros)) {
      const original = daBase.find(m => m === pt(chave));
      assert.ok(original, `${chave}: o texto não é o das migrações`);
      assert.equal(erroDaBase({ message: original }, pt), original);
      assert.equal(erroDaBase({ message: original }, en), en(chave));
    }
    assert.equal(erroDaBase({ message: 'JWT expired' }, en), 'JWT expired', 'um erro que não está na lista aparece como veio');
    assert.equal(erroDaBase(null, en), '');
  });
});
