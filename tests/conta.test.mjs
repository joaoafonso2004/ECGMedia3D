/**
 * Regras dos links do email (/auth/callback): para onde se vai depois e o
 * nome do perfil de uma conta nova (src/lib/conta.js).
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  avisoDaNovaPasse, avisoDaRecuperacao, destinoSeguro, erroNovaPasse, linkDeRecuperacao, nomeDoPerfil,
  DESTINO_NOVA_PASSE, DESTINO_PADRAO,
} from '../src/lib/conta.js';
import { MAX_NOME, MIN_PALAVRA_PASSE } from '../src/lib/perfil.js';

const TEXTOS = Object.fromEntries(['pt', 'en'].map(idioma => [idioma,
  JSON.parse(readFileSync(join(import.meta.dirname, '..', 'messages', `${idioma}.json`), 'utf8')).site.entrada]));
const existe = (idioma, chave) => chave.split('.').reduce((o, k) => o?.[k], TEXTOS[idioma]) !== undefined;

const APP = join(import.meta.dirname, '..', 'src', 'app');

describe('Links do email: para onde se vai depois', () => {
  it('caminhos do site ficam como estão', () => {
    assert.equal(destinoSeguro('/painel/perfil'), '/painel/perfil');
    assert.equal(destinoSeguro('/painel?entidade=ipvc'), '/painel?entidade=ipvc');
  });

  it('sem destino, vai para o painel', () => {
    assert.equal(destinoSeguro(null), DESTINO_PADRAO);
    assert.equal(destinoSeguro(''), DESTINO_PADRAO);
    assert.equal(destinoSeguro(undefined), DESTINO_PADRAO);
  });

  it('nunca leva para fora do site', () => {
    for (const fora of ['//mau.example', '/\\mau.example', 'https://mau.example', 'mau.example', 'javascript:alert(1)', '/\r\n//mau.example']) {
      assert.equal(destinoSeguro(fora), DESTINO_PADRAO, fora);
    }
  });
});

describe('Links do email: o perfil de uma conta nova', () => {
  it('usa o nome escrito no registo', () => {
    assert.equal(nomeDoPerfil({ email: 'ana@exemplo.pt', user_metadata: { nome: '  Ana Silva ' } }), 'Ana Silva');
  });

  it('sem nome, usa a parte do email antes do @', () => {
    assert.equal(nomeDoPerfil({ email: 'rui.costa@exemplo.pt', user_metadata: {} }), 'rui.costa');
    assert.equal(nomeDoPerfil({ email: 'rui.costa@exemplo.pt' }), 'rui.costa');
  });

  it('nunca fica vazio nem passa do tamanho do perfil', () => {
    assert.equal(nomeDoPerfil({}), 'Sem nome');
    assert.equal(nomeDoPerfil({ user_metadata: { nome: 'x'.repeat(500) } }).length, MAX_NOME);
  });
});

describe('Links do email: a rota existe e o registo aponta para ela', () => {
  it('/auth/callback existe', () => {
    assert.ok(existsSync(join(APP, 'auth', 'callback', 'route.js')));
  });

  it('o registo e a mudança de email voltam por /auth/callback', () => {
    assert.match(readFileSync(join(APP, 'entrar', 'page.js'), 'utf8'), /\/auth\/callback/);
    assert.match(readFileSync(join(APP, 'painel', 'perfil', 'page.js'), 'utf8'), /\/auth\/callback\?next=\/painel\/perfil/);
  });
});

describe('Recuperar a palavra-passe', () => {
  it('o link volta por /auth/callback e segue para a página da palavra-passe nova', () => {
    const link = new URL(linkDeRecuperacao('https://ecgmedia3d.vercel.app'));
    assert.equal(link.origin + link.pathname, 'https://ecgmedia3d.vercel.app/auth/callback');
    assert.equal(link.searchParams.get('next'), DESTINO_NOVA_PASSE);
    assert.equal(destinoSeguro(link.searchParams.get('next')), '/entrar/nova-passe');
    assert.ok(existsSync(join(APP, 'entrar', 'nova-passe', 'page.js')));
  });

  it('o proxy não tira quem tem sessão da página da palavra-passe nova (só da entrada)', () => {
    const proxy = readFileSync(join(APP, '..', 'proxy.js'), 'utf8');
    assert.match(proxy, /pathname === '\/entrar'/);
    assert.doesNotMatch(proxy, /'\/entrar\/:path\*'/);
  });

  it('se o pedido passou, o aviso é sempre o mesmo (não diz se a conta existe)', () => {
    assert.deepEqual(avisoDaRecuperacao(null), { tipo: 'ok', chave: 'avisos.linkEnviado' });
  });

  it('pedidos a mais e falhas do envio têm o seu aviso', () => {
    assert.equal(avisoDaRecuperacao({ code: 'over_email_send_rate_limit' }).chave, 'avisos.muitosPedidos');
    assert.equal(avisoDaRecuperacao({ status: 429 }).chave, 'avisos.muitosPedidos');
    assert.deepEqual(avisoDaRecuperacao({ status: 500, message: 'Error sending recovery email' }), { tipo: 'erro', chave: 'avisos.envioFalhou' });
  });

  it('a palavra-passe nova: tamanho mínimo e as duas iguais', () => {
    const curta = 'a'.repeat(MIN_PALAVRA_PASSE - 1), boa = 'b'.repeat(MIN_PALAVRA_PASSE);
    assert.equal(erroNovaPasse({ nova: '', confirmar: '' }), 'curta');
    assert.equal(erroNovaPasse({ nova: curta, confirmar: curta }), 'curta');
    assert.equal(erroNovaPasse({ nova: boa, confirmar: boa + 'x' }), 'diferentes');
    assert.equal(erroNovaPasse({ nova: boa, confirmar: boa }), '');
  });

  it('os erros do Supabase ao guardar têm o seu aviso', () => {
    assert.equal(avisoDaNovaPasse({ code: 'same_password' }), 'igual');
    assert.equal(avisoDaNovaPasse({ code: 'weak_password' }), 'fraca');
    assert.equal(avisoDaNovaPasse({ code: 'session_not_found' }), 'semSessao');
    assert.equal(avisoDaNovaPasse({ status: 401 }), 'semSessao');
    assert.equal(avisoDaNovaPasse({ message: '?' }), 'falhou');
  });

  it('todos os avisos existem em português e em inglês', () => {
    const chaves = [
      avisoDaRecuperacao(null).chave, avisoDaRecuperacao({ status: 429 }).chave, avisoDaRecuperacao({}).chave,
      ...['curta', 'diferentes', 'igual', 'fraca', 'falhou', 'semSessao', 'mudada'].map(a => `novaPasse.avisos.${a}`),
    ];
    for (const idioma of ['pt', 'en']) for (const chave of chaves) assert.ok(existe(idioma, chave), `${idioma}: ${chave}`);
  });
});
