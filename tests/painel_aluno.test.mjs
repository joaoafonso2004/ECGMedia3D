/**
 * Testes da passagem do aluno para o painel novo: para onde vai cada pessoa
 * depois de entrar (rotaDoPainel, em src/lib/painel.js) e as páginas antigas
 * do aluno que redirecionam para as novas (next.config.mjs).
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rotaDoPainel } from '../src/lib/painel.js';
import { PAGINAS_DO_ALUNO } from '../next.config.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const APP = join(RAIZ, 'src', 'app');

/** O ficheiro da página de uma rota ('/utilizador/biblioteca/:id' → src/app/utilizador/biblioteca/[id]/page.js) */
const paginaDe = rota => join(APP, ...rota.split('/').filter(Boolean).map(p => p.replace(/^:(.+)$/, '[$1]')), 'page.js');

/** Todos os ficheiros .js e .jsx de uma pasta */
function ficheiros(pasta) {
  return readdirSync(pasta).flatMap(nome => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return ficheiros(caminho);
    return /\.jsx?$/.test(nome) ? [caminho] : [];
  });
}

describe('Depois de entrar', () => {
  it('o aluno vai para o painel novo', () => {
    assert.equal(rotaDoPainel(['utilizador']), '/painel');
  });

  it('o superadmin e o professor continuam no painel antigo, mesmo que também sejam alunos', () => {
    assert.equal(rotaDoPainel(['utilizador', 'superadmin']), '/admin/dashboard');
    assert.equal(rotaDoPainel(['utilizador', 'gestor_disciplina']), '/gestor/dashboard');
    assert.equal(rotaDoPainel(['gestor']), '/gestor/dashboard');
  });

  it('sem um cargo conhecido não há painel', () => {
    assert.equal(rotaDoPainel([]), null);
    assert.equal(rotaDoPainel(['outro']), null);
    assert.equal(rotaDoPainel(), null);
  });
});

describe('Páginas antigas do aluno', () => {
  it('cada uma leva a uma página do painel novo que existe', () => {
    for (const { source, destination } of PAGINAS_DO_ALUNO) {
      assert.match(destination, /^\/painel(\/|$)/, source);
      assert.ok(existsSync(paginaDe(destination)), `${destination} não tem página`);
    }
  });

  it('as páginas antigas já não existem (o redirecionamento passava à frente delas)', () => {
    for (const { source } of PAGINAS_DO_ALUNO) {
      assert.ok(!existsSync(paginaDe(source)), `${source} ainda tem página`);
    }
  });

  it('as notificações de aprovação e de rejeição abrem os trabalhos da pessoa', () => {
    const notificacao = PAGINAS_DO_ALUNO.find(r => r.source === '/utilizador/biblioteca');
    assert.equal(notificacao?.destination, '/painel/trabalhos');
  });

  it('o criador de vídeo do aluno fica onde está', () => {
    assert.ok(!PAGINAS_DO_ALUNO.some(r => r.source.startsWith('/utilizador/video-creator')));
    assert.ok(existsSync(paginaDe('/utilizador/video-creator')));
  });

  it('nenhum link do código aponta para uma página antiga do aluno', () => {
    const antigos = ficheiros(join(RAIZ, 'src')).flatMap(f =>
      readFileSync(f, 'utf8').split('\n')
        .map((linha, i) => ({ f, i: i + 1, linha }))
        .filter(({ linha }) => /['"`]\/utilizador\/(?!video-creator)/.test(linha)),
    );
    assert.deepEqual(antigos.map(({ f, i }) => `${f}:${i}`), []);
  });
});
