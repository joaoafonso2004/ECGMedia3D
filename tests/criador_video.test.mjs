/**
 * Regras do ficheiro de vídeo do criador (src/lib/criadorVideo.js): os
 * tamanhos do vídeo e da pré-visualização, o fundo e o nome do ficheiro. A
 * cena (objetos, movimento, câmara) testa-se em cena_video.test.mjs.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FORMATOS, RESOLUCOES, aspetoDe, coberturaDaTextura, nomeDoFicheiro, tamanhoDaPrevia, tamanhoDeSaida } from '../src/lib/criadorVideo.js';

const perto = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} ${a} ≠ ${b}`);

describe('Criador de vídeo: tamanhos', () => {
  it('cada formato sai em alta definição, com medidas pares', () => {
    for (const f of FORMATOS) {
      const { largura, altura } = tamanhoDeSaida(f.valor, 'mp4');
      assert.equal(largura % 2, 0);
      assert.equal(altura % 2, 0);
      assert.equal(Math.min(largura, altura), 1080, f.valor);
    }
  });

  it('a qualidade muda os píxeis, e a forma fica quase igual', () => {
    assert.deepEqual(tamanhoDeSaida('16:9', 'mp4', 2160), { largura: 3840, altura: 2160 });
    assert.deepEqual(tamanhoDeSaida('9:16', 'webm', 720), { largura: 720, altura: 1280 });
    for (const f of FORMATOS) {
      for (const r of RESOLUCOES) {
        const { largura, altura } = tamanhoDeSaida(f.valor, 'mp4', r.valor);
        assert.equal(largura % 2 + altura % 2, 0);
        assert.ok(Math.abs(largura / altura - aspetoDe(f.valor)) < 0.01, f.valor);
      }
    }
  });

  it('o GIF sai com 480 píxeis de largura e a mesma forma', () => {
    assert.deepEqual(tamanhoDeSaida('16:9', 'gif'), { largura: 480, altura: 270 });
    assert.deepEqual(tamanhoDeSaida('9:16', 'gif'), { largura: 480, altura: 854 });
  });

  it('a pré-visualização tem a forma do vídeo e cabe no espaço', () => {
    assert.deepEqual(tamanhoDaPrevia('16:9', 800, 600), { largura: 800, altura: 450 });
    assert.deepEqual(tamanhoDaPrevia('9:16', 800, 560), { largura: 315, altura: 560 });
    assert.deepEqual(tamanhoDaPrevia('1:1', 300, 900), { largura: 300, altura: 300 });
  });

  it('o fundo cobre o vídeo sem se deformar', () => {
    // Imagem 16:9 num vídeo vertical: corta-se dos lados
    const vertical = coberturaDaTextura(1920, 1080, 1080, 1920);
    perto(vertical.repeat[1], 1);
    perto(vertical.repeat[0], (9 / 16) / (16 / 9));
    perto(vertical.offset[0] * 2 + vertical.repeat[0], 1);
    // A mesma forma: fica inteira
    assert.deepEqual(coberturaDaTextura(1280, 720, 1920, 1080), { repeat: [1, 1], offset: [0, 0] });
    // Sem medidas ainda: fica como está
    assert.deepEqual(coberturaDaTextura(0, 0, 100, 100), { repeat: [1, 1], offset: [0, 0] });
  });

  it('o nome do ficheiro vem do título, sem acentos nem símbolos', () => {
    assert.equal(nomeDoFicheiro('Cadeira à volta!', 'mp4'), 'cadeira-a-volta-media3d.mp4');
    assert.equal(nomeDoFicheiro('', 'gif'), 'video-media3d.gif');
  });
});
