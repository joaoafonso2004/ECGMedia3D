/**
 * Cabeçalhos de segurança (next.config.mjs): valem para todas as páginas
 * e rotas, e não desligam o que o site usa.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import config, { CABECALHOS_SEGURANCA } from '../next.config.mjs';

const valor = nome => CABECALHOS_SEGURANCA.find(c => c.key === nome)?.value;

describe('Cabeçalhos de segurança', () => {
  it('valem para todos os endereços, incluindo a página inicial e a API', async () => {
    const regras = await config.headers();
    assert.deepEqual(regras, [{ source: '/:path*', headers: CABECALHOS_SEGURANCA }]);
  });

  it('o site não abre dentro de outros sites', () => {
    assert.equal(valor('Content-Security-Policy'), "frame-ancestors 'self'");
    assert.equal(valor('X-Frame-Options'), 'SAMEORIGIN');
  });

  it('o browser não adivinha tipos e os outros sites não recebem o endereço da página', () => {
    assert.equal(valor('X-Content-Type-Options'), 'nosniff');
    assert.equal(valor('Referrer-Policy'), 'strict-origin-when-cross-origin');
  });

  it('só desliga o que o site não usa (o ecrã inteiro do visualizador continua)', () => {
    const politica = valor('Permissions-Policy');
    assert.match(politica, /camera=\(\)/);
    assert.match(politica, /microphone=\(\)/);
    assert.match(politica, /geolocation=\(\)/);
    assert.doesNotMatch(politica, /fullscreen/);
  });

  it('a CSP não bloqueia scripts nem ligações (o 3D, o Supabase e o criador precisam deles)', () => {
    assert.doesNotMatch(valor('Content-Security-Policy'), /script-src|default-src|connect-src/);
  });
});
