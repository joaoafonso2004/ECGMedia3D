/**
 * Idiomas do site (português e inglês):
 *   • src/lib/idiomas.js: o cookie, os locales e a junção das mensagens;
 *   • messages/pt.json e messages/en.json: nenhuma tradução em falta, e os
 *     mesmos valores e as mesmas etiquetas nos dois;
 *   • os textos pedidos no código existem nas mensagens, e as páginas já
 *     traduzidas não têm textos fixos;
 *   • as frases com os termos de cada tipo de entidade, nos dois idiomas.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createFormatter, createTranslator } from 'use-intl/core';
import {
  IDIOMAS, IDIOMA_PADRAO, LOCALES, NOMES_IDIOMAS, FUSO_HORARIO,
  idiomaValido, localeDe, idiomaDoLocale, cookieDoIdioma, juntarMensagens, escolherMensagens,
} from '../src/lib/idiomas.js';
import {
  publicado, publicados, resolverTermos, maiuscula, minuscula, doTermo, aoTermo, nesteTermo,
} from '../src/lib/terminologia.js';
import { agrupamentos, rotuloAno, rotuloSemestreCurto, anoSemestre } from '../src/lib/rotulos.js';
import { NOME_TIPO } from '../src/lib/media.js';

const RAIZ = join(import.meta.dirname, '..');
const MENSAGENS = Object.fromEntries(IDIOMAS.map(i => [i, JSON.parse(readFileSync(join(RAIZ, 'messages', `${i}.json`), 'utf8'))]));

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
  'app/layout.js', 'app/page.js', 'app/error.js', 'app/not-found.js', 'app/pesquisa/page.js', 'app/admin/login/page.js',
  'app/[entidade]/page.js', 'app/[entidade]/[programa]/page.js', 'app/[entidade]/[programa]/[modulo]/page.js',
  'app/[entidade]/[programa]/[modulo]/[projeto]/page.js',
  ...['SiteHeader', 'SiteFooter', 'SeletorIdioma', 'BotaoTema', 'Localizacao', 'CampoPesquisa', 'DisciplinasGrid', 'DisciplinaCard',
    'GaleriaDisciplina', 'FicheirosProjeto', 'PalcoProjeto', 'Miniatura', 'Lightbox', 'VisualizadorModelo', 'LogoPrograma',
  ].map(c => `components/${c}.jsx`),
];

/** Nomes próprios e símbolos que são iguais em todos os idiomas */
const IGUAIS = ['ECGMedia3D', 'unipvc', '3D', 'A → Z', 'Z → A'];

/** Os textos fixos de um ficheiro: com acentos, soltos entre etiquetas, ou em aria-label, placeholder… */
function textosFixos(codigo) {
  const limpo = codigo
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '')
    .replace(/console\.\w+\(.*$/gm, '');
  return [
    ...[...limpo.matchAll(/.*[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ].*/g)].map(m => m[0].trim()),
    ...[...limpo.matchAll(/\b(?:aria-label|placeholder|title|alt|titulo|rotulo)="([^"]*[A-Za-z][^"]*)"/g)].map(m => m[1]),
    ...[...limpo.matchAll(/>([^<>{}=;()]*[A-Za-z][^<>{}=;()]*)[<{]/g)].map(m => m[1].trim()),
    ...[...limpo.matchAll(/\}\s*([A-Za-z][^<>{}=;()'"`]*)</g)].map(m => m[1].trim()),
  ].filter(texto => !IGUAIS.includes(texto));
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

  it('cada tipo de ficheiro tem nome, e em português é o mesmo do painel', () => {
    assert.deepEqual(MENSAGENS.pt.comum.tipos, NOME_TIPO);
  });

  it('os avisos da página de entrada existem', () => {
    const codigo = readFileSync(join(RAIZ, 'src', 'app', 'admin', 'login', 'page.js'), 'utf8');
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

  /** Os termos de uma empresa e de um hospital, como estão na base de dados */
  const linha = (tipo_entidade, idioma, chave, singular, plural, genero) => ({ tipo_entidade, id_entidade: null, idioma, chave, singular, plural, genero });
  const LINHAS = [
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
