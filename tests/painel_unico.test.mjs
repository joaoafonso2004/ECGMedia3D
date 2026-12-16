/**
 * Testes da passagem de todos para o painel único: depois de entrar, toda
 * a gente vai para /painel; as páginas antigas do aluno, do gestor e do
 * administrador redirecionam para as novas (next.config.mjs); e cada
 * item do menu do painel tem a sua página.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENTRADA_ANTIGA, PAGINAS_DA_GESTAO, PAGINAS_DO_ALUNO } from '../next.config.mjs';
import { MENU_PAINEL } from '../src/lib/menuPainel.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const APP = join(RAIZ, 'src', 'app');
const ANTIGAS = [...PAGINAS_DO_ALUNO, ...PAGINAS_DA_GESTAO];
const ler = (...caminho) => readFileSync(join(RAIZ, ...caminho), 'utf8');

/** O ficheiro da página de uma rota ('/painel/plataforma/tipos/:slug' → src/app/painel/plataforma/tipos/[slug]/page.js) */
const paginaDe = rota => join(APP, ...rota.split('/').filter(Boolean).map(p => p.replace(/^:(.+)$/, '[$1]')), 'page.js');

/** Todos os ficheiros .js e .jsx de uma pasta */
function ficheiros(pasta) {
  return readdirSync(pasta).flatMap(nome => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return ficheiros(caminho);
    return /\.jsx?$/.test(nome) ? [caminho] : [];
  });
}

/** As linhas do código com um link (entre aspas) que passa no teste */
function linksNoCodigo(padrao) {
  return ficheiros(join(RAIZ, 'src')).flatMap(f =>
    readFileSync(f, 'utf8').split('\n')
      .map((linha, i) => ({ f, i: i + 1, linha }))
      .filter(({ linha }) => padrao.test(linha))
      .map(({ f, i }) => `${f}:${i}`));
}

describe('Depois de entrar', () => {
  it('a entrada leva toda a gente ao painel, sem olhar para os cargos antigos', () => {
    const entrada = ler('src', 'app', 'entrar', 'page.js');
    assert.match(entrada, /router\.push\('\/painel'\)/);
    assert.doesNotMatch(entrada, /select\('role'\)/);
  });

  it('quem já tem sessão e abre a entrada vai para o painel', () => {
    assert.match(ler('src', 'proxy.js'), /pathname === '\/entrar'\) \{\s*return NextResponse\.redirect\(new URL\('\/painel'/);
  });

  it('o link "Painel" do site não depende dos cargos antigos', () => {
    assert.doesNotMatch(ler('src', 'components', 'SiteHeader.jsx'), /tipo_utilizador/);
  });
});

describe('Páginas antigas', () => {
  it('cada uma leva a uma página do painel novo que existe', () => {
    for (const { source, destination } of ANTIGAS) {
      assert.match(destination, /^\/painel(\/|$)/, source);
      assert.ok(existsSync(paginaDe(destination)), `${destination} não tem página`);
    }
  });

  it('as páginas antigas já não existem (o redirecionamento passava à frente delas)', () => {
    for (const { source } of ANTIGAS.filter(r => !r.source.includes('*'))) {
      assert.ok(!existsSync(paginaDe(source)), `${source} ainda tem página`);
    }
    assert.ok(!existsSync(join(APP, 'gestor')), 'a pasta do gestor ainda existe');
  });

  it('a entrada passou para /entrar; os criadores de vídeo antigos levam ao do painel', () => {
    assert.ok(existsSync(paginaDe('/entrar')), '/entrar não tem página');
    assert.deepEqual(ENTRADA_ANTIGA, [{ source: '/admin/login', destination: '/entrar' }]);
    assert.ok(!existsSync(join(APP, 'admin')), 'a pasta /admin ainda existe');
    for (const f of ficheiros(join(RAIZ, 'src'))) {
      assert.ok(!readFileSync(f, 'utf8').includes("'/admin/login"), `${f} ainda leva a /admin/login`);
    }
    assert.ok(!existsSync(join(APP, 'utilizador')), 'a pasta do aluno antiga ainda existe');
    for (const antigo of ['/admin/video-creator', '/utilizador/video-creator']) {
      assert.equal(ANTIGAS.find(r => r.source === antigo)?.destination, '/painel/criador', antigo);
    }
  });

  it('os links já guardados nas notificações abrem as páginas novas', () => {
    const destino = rota => ANTIGAS.find(r => r.source === rota)?.destination;
    assert.equal(destino('/utilizador/biblioteca'), '/painel/trabalhos');
    assert.equal(destino('/gestor/aprovacoes'), '/painel/aprovacoes');
  });

  it('a rota antiga de criar gestores saiu (agora é /api/membros)', () => {
    assert.ok(!existsSync(join(APP, 'api', 'create-gestor')));
    assert.ok(existsSync(join(APP, 'api', 'membros', 'route.js')));
  });

  it('nenhum link do código aponta para uma página antiga', () => {
    assert.deepEqual(linksNoCodigo(/['"`]\/utilizador[/'"`]/), []);
    assert.deepEqual(linksNoCodigo(/['"`]\/gestor(\/|['"`])/), []);
    // O proxy protege a área /admin inteira (só lá fica a entrada)
    const admin = linksNoCodigo(/['"`]\/admin(\/(?!login)|['"`])/).filter(l => !/proxy\.js:/.test(l));
    assert.deepEqual(admin, []);
  });
});

describe('O menu do painel', () => {
  it('cada item tem a sua página', () => {
    for (const item of MENU_PAINEL) {
      assert.ok(existsSync(paginaDe(item.href)), `${item.href} não tem página`);
    }
  });

  it('a área Plataforma tem as entidades, os tipos e os presets', () => {
    for (const rota of ['/painel/plataforma/entidades', '/painel/plataforma/tipos', '/painel/plataforma/tipos/:slug', '/painel/plataforma/presets/:slug']) {
      assert.ok(existsSync(paginaDe(rota)), `${rota} não tem página`);
    }
  });
});
