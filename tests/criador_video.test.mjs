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
import { modelosSemRepetidos, procurarModelos } from '../src/lib/modelos3d.js';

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

describe('Criador de vídeo: a lista de modelos', () => {
  const m = (id, nome, url, rotacao = [0, 0, 0]) => ({ id, nome, url, rotacao });

  it('o mesmo ficheiro aparece uma só vez, com o nome mais limpo e todos os números', () => {
    const lista = modelosSemRepetidos([m(1, 'Cadeira (GLB)', 'c.glb'), m(2, 'Cadeira', 'c.glb'), m(3, 'Cadeira (variante)', 'c.glb'), m(4, 'Abacate', 'a.glb')]);
    assert.deepEqual(lista.map(x => [x.id, x.nome, x.ids]), [[4, 'Abacate', [4]], [2, 'Cadeira', [1, 2, 3]]]);
  });

  it('o "+ Modelo" procura pelo nome, sem ligar a maiúsculas nem a acentos', () => {
    const lista = [m(1, 'Abacate', 'a.glb'), m(2, 'Coração humano', 'c.glb'), m(3, 'Cérebro', 'b.glb'), m(4, 'Câmara de filmar', 'k.glb')];
    assert.deepEqual(procurarModelos(lista, 'CORACAO').map(x => x.id), [2]);
    assert.deepEqual(procurarModelos(lista, ' c ').map(x => x.id), [1, 2, 3, 4], 'por qualquer parte do nome');
    assert.deepEqual(procurarModelos(lista, 'ra').map(x => x.id), [2, 4], 'pela mesma ordem');
    assert.deepEqual(procurarModelos(lista, 'dragão').map(x => x.id), []);
    assert.equal(procurarModelos(lista, '').length, 4, 'sem texto, aparecem todos');
  });

  it('um modelo sozinho perde o "(GLB)", e o mesmo ficheiro com outra rotação continua à parte', () => {
    const lista = modelosSemRepetidos([m(1, 'Cérebro (GLB)', 'x.glb'), m(2, 'De lado', 'x.glb', [0, 90, 0]), m(3, '(GLB)', 'y.glb')]);
    assert.deepEqual(lista.map(x => x.nome).sort(), ['(GLB)', 'Cérebro', 'De lado']);
  });

  it('a ordem é a do alfabeto português e a lista recebida não muda', () => {
    const dada = [m(1, 'Óculos', 'o.glb'), m(2, 'Zebra', 'z.glb'), m(3, 'Câmara', 'k.glb'), m(4, 'Carro', 'r.glb')];
    const copia = structuredClone(dada);
    assert.deepEqual(modelosSemRepetidos(dada).map(x => x.nome), ['Câmara', 'Carro', 'Óculos', 'Zebra']);
    assert.deepEqual(dada, copia);
  });
});
