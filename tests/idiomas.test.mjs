/**
 * Idiomas do site (português e inglês):
 *   • src/lib/idiomas.js: o cookie, os locales e a junção das mensagens;
 *   • messages/pt.json e messages/en.json: nenhuma tradução em falta, e os
 *     mesmos valores e as mesmas etiquetas nos dois;
 *   • os textos pedidos no código existem nas mensagens.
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
import { publicado, resolverTermos } from '../src/lib/terminologia.js';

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

/** Os valores ({n}, {nome, select…}) e as etiquetas (<b>) de um texto, por ordem alfabética */
const pecas = texto => [...new Set([
  ...[...texto.matchAll(/\{\s*(\w+)\s*(?=[,}])/g)].map(m => m[1]),
  ...[...texto.matchAll(/<(\w+)>/g)].map(m => `<${m[1]}>`),
])].sort();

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
    for (const chave of Object.keys(TEXTOS.pt)) assert.deepEqual(pecas(TEXTOS.en[chave]), pecas(TEXTOS.pt[chave]), chave);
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

  it('a página inicial não tem textos fixos e pede os termos no idioma escolhido', () => {
    const codigo = readFileSync(join(RAIZ, 'src', 'app', 'page.js'), 'utf8');
    assert.match(codigo, /getLinhasTerminologia\(supabase, idioma\)/);
    const semComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(semComentarios, /aria-label="|placeholder="/);
    assert.doesNotMatch(semComentarios, />\s*[A-ZÀ-Ú][a-zà-ú]+[^<>{}]*</); // texto solto entre etiquetas
  });
});

describe('Idiomas: termos', () => {
  it('um só projeto publicado, nos dois idiomas', () => {
    assert.equal(publicado(resolverTermos([], null).projeto), 'Projeto publicado');
    assert.equal(publicado({ singular: 'Obra', plural: 'Obras', genero: 'f' }), 'Obra publicada');
    assert.equal(publicado(resolverTermos([], null, 'en').projeto), 'Published project');
  });
});
