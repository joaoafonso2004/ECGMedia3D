/**
 * Regras do criador de vídeo (src/lib/criadorVideo.js): o movimento do
 * modelo, os tamanhos do vídeo e da pré-visualização, o fundo e a validação
 * dos campos.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMACOES, CONFIG_INICIAL, FORMATOS, LIMITES, LIMITE_POSICAO, Z_FIM, Z_INICIO,
  arrastar, coberturaDaTextura, tamanhoDoModelo, unidadesPorPixel, nomeDoFicheiro, normalizarConfiguracao, tamanhoDaPrevia, tamanhoDeSaida, transformar,
} from '../src/lib/criadorVideo.js';

const perto = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} ${a} ≠ ${b}`);

describe('Criador de vídeo: o movimento do modelo', () => {
  it('a entrada com zoom começa ao longe e pequena e chega à escala escolhida', () => {
    const inicio = transformar(0, { animacao: 'zoom', escala: 2 });
    assert.deepEqual(inicio.posicao, [0, 0, Z_INICIO]);
    perto(inicio.escala, 0.3);
    const chegada = transformar(1.32, { animacao: 'zoom', escala: 2 });
    assert.deepEqual(chegada.posicao, [0, 0, Z_FIM]);
    perto(chegada.escala, 2);
  });

  it('a velocidade acelera ou abranda o mesmo movimento', () => {
    perto(transformar(2, { animacao: 'rotacao', escala: 1, velocidade: 0.5 }).rotacaoY,
      transformar(1, { animacao: 'rotacao', escala: 1 }).rotacaoY);
  });

  it('arrastar o modelo segue o rato e não o deixa sair para longe', () => {
    const u = unidadesPorPixel(500);
    assert.ok(u > 0);
    const p = arrastar({ x: 0, y: 0 }, 100, 50, 500);
    perto(p.x, 100 * u);
    perto(p.y, -50 * u, 'para baixo no ecrã é para baixo na cena');
    assert.deepEqual(arrastar({ x: 0, y: 0 }, 1e6, -1e6, 500), { x: LIMITE_POSICAO, y: LIMITE_POSICAO });
    assert.equal(unidadesPorPixel(0), 0);
  });

  it('o modelo cabe na largura também no vídeo vertical', () => {
    const horizontal = tamanhoDoModelo(16 / 9);
    const vertical = tamanhoDoModelo(9 / 16);
    perto(horizontal, tamanhoDoModelo(1), 'no horizontal manda a altura');
    perto(vertical, horizontal * (9 / 16));
    const larguraVisivel = unidadesPorPixel(1) * (9 / 16); // a largura da cena no vertical, com 1 píxel de altura
    assert.ok(vertical < larguraVisivel, 'cabe na largura');
  });

  it('flutuar sobe e desce, pulsar muda pouco a escala, parado fica parado', () => {
    assert.ok(Math.abs(transformar(1, { animacao: 'flutuar', escala: 1 }).posicao[1]) > 0.1);
    const pulso = transformar(0.7, { animacao: 'pulsar', escala: 1 }).escala;
    assert.ok(pulso > 0.9 && pulso < 1.1 && pulso !== 1);
    assert.deepEqual(transformar(3, { animacao: 'nenhuma', escala: 1.5 }), { posicao: [0, 0, Z_FIM], escala: 1.5, rotacaoY: 0 });
  });
});

describe('Criador de vídeo: tamanhos', () => {
  it('cada formato sai em alta definição, com medidas pares', () => {
    for (const f of FORMATOS) {
      const { largura, altura } = tamanhoDeSaida(f.valor, 'mp4');
      assert.equal(largura % 2, 0);
      assert.equal(altura % 2, 0);
      assert.equal(Math.min(largura, altura), 1080, f.valor);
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

describe('Criador de vídeo: validar os campos', () => {
  it('aceita os valores certos e junta-os aos atuais', () => {
    const { configuracao, validos, ignorados } = normalizarConfiguracao(
      { formato: '9:16', animacao: 'rotacao', duracao: 8, corFundo: '#111', ficheiro: 'GIF' });
    assert.deepEqual(validos, { formato: '9:16', animacao: 'rotacao', duracao: 8, corFundo: '#111111', ficheiro: 'gif' });
    assert.deepEqual(ignorados, []);
    assert.equal(configuracao.escala, CONFIG_INICIAL.escala);
  });

  it('os números ficam dentro dos limites', () => {
    const { validos } = normalizarConfiguracao({ duracao: 90, velocidade: 0.01, escala: '1,25' });
    assert.equal(validos.duracao, LIMITES.duracao.max);
    assert.equal(validos.velocidade, LIMITES.velocidade.min);
    assert.equal(validos.escala, 1.3);
  });

  it('o que não existe fica de fora e diz-se o quê', () => {
    const { validos, ignorados } = normalizarConfiguracao(
      { formato: '21:9', animacao: 'explodir', corFundo: 'escuro', duracao: 'muito', outro: 1 });
    assert.deepEqual(validos, {});
    assert.deepEqual(ignorados.sort(), ['animacao', 'corFundo', 'duracao', 'formato']);
  });

  it('o título fica limpo e curto', () => {
    assert.equal(normalizarConfiguracao({ titulo: `  ${'x'.repeat(200)} ` }).validos.titulo.length, LIMITES.titulo);
  });

  it('sem nada (ou com lixo), fica tudo como estava', () => {
    for (const lixo of [null, undefined, 'texto', 42, ['formato']]) {
      assert.deepEqual(normalizarConfiguracao(lixo), { configuracao: CONFIG_INICIAL, validos: {}, ignorados: [] });
    }
  });

  it('cada animação tem nome', () => {
    assert.ok(ANIMACOES.every(a => a.valor && a.rotulo));
  });
});
