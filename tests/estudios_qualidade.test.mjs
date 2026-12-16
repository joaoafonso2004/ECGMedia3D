import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ESTILO_BASE, ESTILOS, deslocamentoCamara, normalizarEstilo, visibilidadeTexto } from '../src/lib/estudios/estilos.js';
import { direcaoLuz, raioDesfoque, ruidoOclusao, subquadros } from '../src/lib/estudios/qualidade.js';

const quase = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

describe('estilos editáveis', () => {
  it('guarda as escolhas de cada estilo sem alterar a predefinição', () => {
    for (const { opcoes } of ESTILOS) {
      const entrada = { ...opcoes, titulo: 'Projeto ', autor: 'Turma 2', velocidade: 137, corTexto: '#eeff33' };
      assert.deepEqual(normalizarEstilo(entrada), entrada);
      assert.equal(opcoes.titulo, undefined);
    }
    assert.equal(normalizarEstilo(ESTILO_BASE), undefined);
  });

  it('ignora campos desconhecidos e respeita os limites dos ajustes', () => {
    const e = normalizarEstilo({ tom: '#abc', corTexto: 'red', intensidade: 234, velocidade: -1, duracao: 80,
      forca: -1, tamanho: 600, titulo: 'a'.repeat(90), autor: 'b'.repeat(65), posicao: 'x', fundo: 'x' });
    assert.deepEqual(e, { ...ESTILO_BASE, intensidade: 100, velocidade: 25, duracao: 30,
      forca: 0, tamanho: 140, titulo: 'a'.repeat(60), autor: 'b'.repeat(42) });
  });

  it('pode anular o movimento ou inverter a aproximação', () => {
    for (const { opcoes } of ESTILOS) {
      const [x, z] = deslocamentoCamara({ ...opcoes, forca: 0 }, 0.75);
      quase(x, 0); quase(z, 0);
    }
    const a = { movimento: 'aproximar', forca: 80 };
    quase(deslocamentoCamara(a, 0.3)[1], deslocamentoCamara({ ...a, movimento: 'afastar' }, 0.7)[1]);
  });

  it('distingue abertura, faixa e créditos', () => {
    const momentos = tipo => [0.15, 0.5, 0.85].map(t => visibilidadeTexto(tipo, t));
    assert.deepEqual(momentos('entrada'), [1, 0, 0]);
    assert.deepEqual(momentos('faixa'), [1, 1, 1]);
    assert.deepEqual(momentos('creditos'), [0, 0, 1]);
    assert.deepEqual(momentos('nenhuma'), [0, 0, 0]);
  });
});

describe('direcaoLuz: orientação da luz principal', () => {
  it('devolve um vetor unitário, com Y para cima e azimute de +Z para +X', () => {
    const alcance = Math.sqrt(0.5);
    for (const [azimute, x, z] of [[0, 0, alcance], [90, alcance, 0], [-90, -alcance, 0]]) {
      const direcao = direcaoLuz({ azimute, elevacao: 45 });
      assert.ok(direcao instanceof THREE.Vector3);
      quase(direcao.length(), 1);
      quase(direcao.x, x);
      quase(direcao.y, alcance);
      quase(direcao.z, z);
    }
  });

  it('limita o azimute a ±180° e a elevação a 10–80°', () => {
    for (const [azimute, elevacao, limiteAzimute, limiteElevacao] of [
      [-270, -40, -180, 10],
      [270, 120, 180, 80],
    ]) {
      const direcao = direcaoLuz({ azimute, elevacao });
      const limite = direcaoLuz({ azimute: limiteAzimute, elevacao: limiteElevacao });
      quase(direcao.distanceTo(limite), 0);
    }
  });
});

describe('raioDesfoque: círculo de confusão em píxeis', () => {
  const camara = { lente: 50, fstop: 2, sensor: 36 };
  const foco = 1.05;
  const lado = 360;

  it('é zero no foco, negativo à frente e positivo atrás', () => {
    quase(raioDesfoque(camara, foco, lado, foco), 0);
    quase(raioDesfoque(camara, foco, lado, 0.7), -3.125);
    quase(raioDesfoque(camara, foco, lado, 2.1), 3.125);
  });

  it('varia com a abertura, o sensor e o tamanho da imagem', () => {
    quase(raioDesfoque({ ...camara, fstop: 4 }, foco, lado, 2.1), 1.5625);
    quase(raioDesfoque({ ...camara, sensor: 18 }, foco, lado, 2.1), 6.25);
    quase(raioDesfoque(camara, foco, 720, 2.1), 6.25);
  });
});

describe('subquadros: amostras durante a abertura do obturador', () => {
  it('usa os pontos médios de seis intervalos ao longo de meio quadro', () => {
    const quadro = 75.5;
    const amostras = subquadros(quadro);
    assert.equal(amostras.length, 6);
    const desvios = [-5, -3, -1, 1, 3, 5];
    amostras.forEach((amostra, i) => quase(amostra, quadro + desvios[i] / 24));
  });

  it('limita as amostras ao primeiro e ao último quadro', () => {
    assert.deepEqual(subquadros(1).slice(0, 3), [1, 1, 1]);
    assert.deepEqual(subquadros(150).slice(3), [150, 150, 150]);
    quase(subquadros(1)[3], 1 + 1 / 24);
    quase(subquadros(150)[2], 150 - 1 / 24);
  });
});

describe('ruidoOclusao: bytes para a textura de oclusão', () => {
  it('repete o padrão depois de uma chamada com outro tamanho', () => {
    const tamanho = 16384;
    const bytes = ruidoOclusao(tamanho);
    assert.ok(bytes instanceof Uint8Array);
    assert.equal(bytes.length, tamanho);
    assert.ok(new Set(bytes).size > 1);
    const copia = bytes.slice();
    assert.equal(ruidoOclusao(17).length, 17);
    assert.deepEqual(ruidoOclusao(tamanho), copia);
  });
});
