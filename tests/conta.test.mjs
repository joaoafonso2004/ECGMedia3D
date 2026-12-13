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
import { destinoSeguro, nomeDoPerfil, DESTINO_PADRAO } from '../src/lib/conta.js';
import { MAX_NOME } from '../src/lib/perfil.js';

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
    assert.match(readFileSync(join(APP, 'admin', 'login', 'page.js'), 'utf8'), /\/auth\/callback/);
    assert.match(readFileSync(join(APP, 'painel', 'perfil', 'page.js'), 'utf8'), /\/auth\/callback\?next=\/painel\/perfil/);
  });
});
