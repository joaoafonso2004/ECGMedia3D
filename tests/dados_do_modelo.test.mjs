/**
 * Os dados de um modelo lidos do início do GLB (cabecalhoGlb.js) e os endereços que o servidor
 * pode ler (ficheiroRemoto.js).
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bytesPrecisos, lerCabecalhoGlb } from '../src/lib/cabecalhoGlb.js';
import { lerDadosDoModelo, lerImagem, podeLer } from '../src/lib/ficheiroRemoto.js';
import { formatarTamanho } from '../src/lib/media.js';
import { formatador } from './mensagens.mjs';

function glb(gltf, geometria = 1000) {
  const json = new TextEncoder().encode(JSON.stringify(gltf));
  const bytes = new Uint8Array(20 + json.length + geometria);
  const v = new DataView(bytes.buffer);
  [0x46546c67, 2, bytes.length, json.length, 0x4e4f534a].forEach((n, i) => v.setUint32(i * 4, n, true));
  bytes.set(json, 20);
  return bytes;
}
const GLTF = {
  asset: { version: '2.0', copyright: ' CC0 ' },
  scene: 0,
  scenes: [{ nodes: [0, 1] }],
  nodes: [{ mesh: 0, children: [2] }, { mesh: 0 }, { mesh: 1 }, { mesh: 1 }],
  meshes: [
    { primitives: [{ indices: 0, attributes: { POSITION: 1 } }, { mode: 1, attributes: { POSITION: 1 } }] },
    { primitives: [{ mode: 5, attributes: { POSITION: 1 } }] },
  ],
  accessors: [{ count: 36 }, { count: 10 }],
  animations: [{}, {}],
};

describe('Os dados do modelo', () => {
  it('conta o que está na cena: malhas repetidas sim, linhas e nós soltos não', () => {
    const ficheiro = glb(GLTF);
    assert.deepEqual(lerCabecalhoGlb(ficheiro), { triangulos: 12 + 12 + 8, animacoes: 2, bytes: ficheiro.length, licenca: 'CC0' });
  });

  it('um modelo sem animações nem licença', () => {
    const { animacoes, licenca, triangulos } = lerCabecalhoGlb(glb({ asset: { version: '2.0' } }));
    assert.deepEqual([animacoes, licenca, triangulos], [0, null, 0]);
  });

  it('diz quantos bytes faltam e recusa o que não é um GLB', () => {
    const ficheiro = glb(GLTF);
    assert.equal(bytesPrecisos(ficheiro.subarray(0, 5)), 20);
    assert.equal(bytesPrecisos(ficheiro), ficheiro.length - 1000);
    assert.throws(() => bytesPrecisos(new Uint8Array(40)), /não é um GLB/);
    assert.throws(() => lerCabecalhoGlb(ficheiro.subarray(0, 60)), /Falta uma parte/);
  });

  it('escreve o tamanho em cada idioma', () => {
    assert.equal(formatarTamanho(1536 * 1024, formatador('pt')), '1,5 MB');
    assert.equal(formatarTamanho(1536 * 1024, formatador('en')), '1.5 MB');
    assert.equal(formatarTamanho(10, formatador('pt')), '1 KB');
  });
});

describe('Os endereços que o servidor pode ler', () => {
  const BASE = 'https://projeto.supabase.co';
  const DEMO = 'https://cdn.jsdelivr.net/gh/a/b.glb';

  it('só o armazenamento público da plataforma e os modelos de demonstração', () => {
    for (const url of [`${BASE}/storage/v1/object/public/media/a.webp`, DEMO]) assert.equal(podeLer(url, BASE), true, url);
    for (const url of [
      'http://cdn.jsdelivr.net/a', 'https://localhost/a', 'https://169.254.169.254/latest', 'https://outro.test/a.glb',
      `${BASE}/rest/v1/perfis`, `${BASE}/storage/v1/object/public/../../../rest/v1/perfis`, 'https://cdn.jsdelivr.net.mau.test/a',
      'https://cdn.jsdelivr.net@mau.test/a', 'https://cdn.jsdelivr.net:8443/a', 'file:///etc/passwd', '', null,
    ]) assert.equal(podeLer(url, BASE), false, String(url));
  });

  function resposta(bytes, parte = 64) {
    let lidos = 0;
    const pedir = async (_url, opcoes) => {
      pedir.opcoes = opcoes;
      return new Response(new ReadableStream({
        pull(c) {
          if (lidos >= bytes.length) return c.close();
          c.enqueue(bytes.slice(lidos, lidos + parte));
          lidos += parte;
        },
      }));
    };
    pedir.lidos = () => lidos;
    return pedir;
  }

  it('do modelo lê só o início', async () => {
    const pedir = resposta(glb(GLTF, 1_000_000));
    assert.equal((await lerDadosDoModelo(DEMO, pedir)).animacoes, 2);
    assert.ok(pedir.lidos() < 2000, `leu ${pedir.lidos()} bytes`);
    assert.equal(pedir.opcoes.redirect, 'error');
  });

  it('a imagem é lida inteira, com limite de tamanho; fora da lista não se pede nada', async () => {
    assert.equal((await lerImagem(DEMO, resposta(new Uint8Array(500)))).length, 500);
    await assert.rejects(lerImagem(DEMO, resposta(new Uint8Array(13 * 1024 * 1024), 1024 * 1024)), /demasiado grande/);
    assert.equal(await lerImagem('https://outro.test/a.png', () => assert.fail('não devia pedir')), null);
  });
});
