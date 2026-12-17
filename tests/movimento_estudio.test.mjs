import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { ajustarCamara, ajustarObjeto } from '../src/lib/estudios/pose.js';
import { normalizarEstilo } from '../src/lib/estudios/estilos.js';
import {
  PREDEFINICOES, TRILHOS, aplicarMovimento, copiarTrilho, inverterMovimento, marcarPonto,
  ajustarFaixaDoEstudio, indiceNoInstante, moverInstante, movimentoEscolhido, normalizarAnimacao, presetsDoEstudio, valorNoInstante,
} from '../src/lib/estudios/movimento.js';
import { instanteNoIntervalo } from '../src/lib/intervaloAnimacao.js';

const BASE_CAMARA = { azimute: 0, elevacao: 0, zoom: 100, x: 0, y: 0 };
const BASE_OBJETO = { rotacaoY: 0, rotacaoX: 0, rotacaoZ: 0, escala: 100, x: 0, y: 0, z: 0 };

describe('presets de movimento', () => {
  it('arrasta o ponto sem trocar a ordem nem alterar os valores dos vizinhos', () => {
    const pontos = PREDEFINICOES.objeto[2].pontos;
    const movidos = moverInstante(pontos, 1, 0.48);
    assert.equal(indiceNoInstante(movidos, 0.48), 1);
    assert.equal(movidos[1].rotacaoY, pontos[1].rotacaoY);
    assert.equal(movidos[2], pontos[2]);
    assert.ok(moverInstante(pontos, 1, 1)[1].t < pontos[2].t);
    assert.ok(moverInstante(pontos, 1, 0)[1].t > pontos[0].t);
  });
  for (const tipo of ['camara', 'objeto']) {
    it(`aplica, personaliza e inverte os seis presets de ${tipo} sem modificar o original`, () => {
      assert.equal(PREDEFINICOES[tipo].length, 6);
      for (const preset of PREDEFINICOES[tipo]) {
        const animacao = aplicarMovimento({}, tipo, preset.pontos);
        const pontos = animacao[tipo];
        assert.equal(pontos[0].t, 0);
        assert.equal(pontos.at(-1).t, 1);
        assert.equal(movimentoEscolhido(tipo, pontos), preset);
        assert.notEqual(pontos[0], preset.pontos[0]);
        assert.deepEqual(inverterMovimento(inverterMovimento(pontos)), pontos);
        assert.ok(TRILHOS[tipo].some(({ campo }) => pontos.some(p => p[campo] !== pontos[0][campo])));
        const personalizado = marcarPonto(tipo, pontos, 0.5, { x: 17 });
        assert.equal(movimentoEscolhido(tipo, personalizado), undefined);
        assert.equal(valorNoInstante(tipo, personalizado, 0.5).x, 17);
        assert.notEqual(valorNoInstante(tipo, preset.pontos, 0.5).x, 17);
      }
    });
  }

  it('combina movimentos sem fixar o modelo dentro do vidro nem misturar os dois trilhos ao guardar', () => {
    const a = aplicarMovimento({ fixarCamara: true, instanteCamara: 0.28 }, 'camara', PREDEFINICOES.camara[2].pontos);
    const b = aplicarMovimento(a, 'objeto', PREDEFINICOES.objeto[0].pontos);
    assert.deepEqual(b.camara, a.camara);
    assert.equal(normalizarAnimacao(b).fixarObjeto, false);
    const camara = copiarTrilho(JSON.parse(JSON.stringify(b)), 'camara');
    assert.equal(camara.instanteCamara, 0.28);
    assert.equal(camara.objeto, undefined);
    const objeto = copiarTrilho(b, 'objeto');
    assert.equal(objeto.fixarCamara, undefined);
    assert.equal(objeto.camara, undefined);
    assert.equal(valorNoInstante('objeto', objeto.objeto, 0.5).rotacaoY, 180);
    assert.equal(copiarTrilho({ camara: [{}] }, 'camara'), null);
  });

  it('reserva margem para o cartão nos presets do post sem limitar os ajustes manuais', () => {
    const presets = presetsDoEstudio('camara', 'post');
    assert.equal(presets.length, 6);
    for (const p of presets) {
      assert.equal(movimentoEscolhido('camara', p.pontos, 'post'), p);
      assert.ok(p.pontos.every(v => v.zoom <= 100 && Math.abs(v.azimute) <= 6));
    }
    const dados = marcarPonto('camara', presets[0].pontos, 1, { zoom: 140 });
    assert.equal(dados.at(-1).zoom, 140);
  });
});

describe('movimentos do estúdio', () => {
  it('conserva os pontos e a pose fixa ao guardar e reabrir o estilo', () => {
    const estilo = normalizarEstilo({ animacao: {
      camara: [{ t: 0, zoom: 130 }], objeto: [{ t: 1, rotacaoY: 360 }], fixarObjeto: true, instanteObjeto: 0.3,
    } });
    assert.equal(estilo.animacao.instanteObjeto, 0.3);
    assert.deepEqual(normalizarEstilo(JSON.parse(JSON.stringify(estilo))), estilo);
  });

  it('roda em torno do alvo sem alterar a distância e interpola o zoom', () => {
    const camara = new PerspectiveCamera(35, 1.5, 0.1, 100);
    camara.position.set(1, 2, 5);
    const alvo = new Vector3(1, 2, 0);
    ajustarCamara(camara, alvo, [{ t: 0, zoom: 100 }, { t: 1, zoom: 150, azimute: 40 }], 0.5, 0);
    assert.ok(Math.abs(camara.position.distanceTo(alvo) - 5) < 1e-8);
    assert.ok(camara.position.x > 2);
    assert.equal(camara.zoom, 1.25);
    camara.updateMatrixWorld();
    assert.ok(Math.abs(alvo.clone().project(camara).x) < 1e-8);
  });

  it('mantém a base do objeto ao escalar e inclinar e aplica o desvio em unidades do modelo', () => {
    const ctrl = new Group();
    ctrl.position.y = 1;
    ctrl.scale.setScalar(3);
    const m = { largura: 2, altura: 2, fundo: 4 };
    ajustarObjeto({ ctrl, m }, [{ t: 0, escala: 150, rotacaoX: 90, x: 25 }], 0, 4);
    assert.equal(ctrl.scale.x, 4.5);
    assert.equal(ctrl.position.x, 1);
    assert.ok(Math.abs(ctrl.position.y - 3) < 1e-8);
  });
});

describe('valorNoInstante', () => {
  it('devolve os valores de base sem pontos', () => {
    assert.deepEqual(valorNoInstante('camara', [], 0.5), BASE_CAMARA);
    assert.deepEqual(valorNoInstante('objeto', [], 0.5), BASE_OBJETO);
  });

  it('interpola suavemente entre pontos fracionários', () => {
    const pontos = [{ t: 0.125, zoom: 80 }, { t: 0.625, zoom: 144 }];
    assert.deepEqual(valorNoInstante('camara', pontos, 0), { ...BASE_CAMARA, zoom: 80 });
    assert.deepEqual(valorNoInstante('camara', pontos, 0.25), { ...BASE_CAMARA, zoom: 90 });
    assert.deepEqual(valorNoInstante('camara', pontos, 0.625), { ...BASE_CAMARA, zoom: 144 });
    assert.deepEqual(valorNoInstante('camara', pontos, 1), { ...BASE_CAMARA, zoom: 144 });
  });
});

describe('marcarPonto', () => {
  it('insere um ponto ordenado que completa a alteração parcial com os valores interpolados', () => {
    const pontos = Object.freeze([
      Object.freeze({ t: 0, ...BASE_OBJETO }),
      Object.freeze({ t: 1, ...BASE_OBJETO, rotacaoY: 360 }),
    ]);
    assert.deepEqual(marcarPonto('objeto', pontos, 0.5, { y: 30 }), [
      pontos[0], { t: 0.5, ...BASE_OBJETO, rotacaoY: 180, y: 30 }, pontos[1],
    ]);
  });

  it('substitui um ponto próximo e limita o instante e os valores', () => {
    const pontos = [{ t: 0.5, ...BASE_CAMARA, zoom: 140 }];
    const movidos = marcarPonto('camara', pontos, 0.502, { azimute: 9000 });
    assert.deepEqual(movidos, [{ t: 0.502, ...BASE_CAMARA, zoom: 140, azimute: 7200 }]);
    assert.deepEqual(marcarPonto('camara', movidos, 2, { zoom: 10 })[1], {
      t: 1, ...BASE_CAMARA, zoom: 16, azimute: 7200,
    });
  });
});

describe('normalizarAnimacao', () => {
  it('omite animação vazia e aceita fixar sem pontos', () => {
    assert.equal(normalizarAnimacao(), undefined);
    assert.equal(normalizarAnimacao({ camara: [null, { t: '0.5' }, { t: 0, zoom: '100' }], fixarObjeto: 'true' }), undefined);
    assert.deepEqual(normalizarAnimacao({ fixarObjeto: true }), {
      camara: [], objeto: [], fixarCamara: false, fixarObjeto: true, instanteObjeto: 0,
    });
  });

  it('ordena, limita e desduplica pontos com o mesmo instante', () => {
    const animacao = normalizarAnimacao({
      objeto: [{ t: 2, y: 480 }, { t: -1, escala: 10 }, { t: 0, escala: 30, rotacaoY: -9000 }],
    });
    assert.deepEqual(animacao.objeto, [
      { t: 0, ...BASE_OBJETO, escala: 30, rotacaoY: -7200 },
      { t: 1, ...BASE_OBJETO, y: 400 },
    ]);
  });

  it('limita cada trilho a 150 pontos', () => {
    const pontos = Array.from({ length: 200 }, (_, i) => ({ t: i / 200, x: 0 }));
    const animacao = normalizarAnimacao({ camara: pontos, objeto: pontos });
    assert.equal(animacao.camara.length, 150);
    assert.equal(animacao.objeto.length, 150);
  });
});

it('aplica a batida ao modelo do estúdio mesmo sem pontos personalizados', () => {
  const ctrl = new Group();
  const modelo = { ctrl, m: { largura: 1, altura: 1, fundo: 1 } };
  ajustarObjeto(modelo, [], 0.4, 1, 0);
  assert.equal(ctrl.scale.x, 1);
  ajustarObjeto(modelo, [], 0.4, 1, 1);
  assert.equal(ctrl.scale.x, 1.12);
  assert.ok(ctrl.position.y > 0);
});

it('o trilho de estúdio mantém os pontos sem Ctrl e reescala com as poses do trecho com Ctrl', () => {
  const original = normalizarAnimacao({ camara: [{ t: 0, zoom: 80 }, { t: 0.5, zoom: 110 }, { t: 1, zoom: 130 }] });
  const corte = ajustarFaixaDoEstudio(original, original, 'camara', 'fim', 0.5, 0.01, false);
  assert.equal(corte.camara, original.camara);
  const reaberto = normalizarAnimacao(JSON.parse(JSON.stringify(corte)));
  assert.deepEqual(reaberto.intervaloCamara, { inicio: 0, fim: 0.5 });
  assert.equal(valorNoInstante('camara', reaberto.camara, instanteNoIntervalo(1, reaberto.intervaloCamara)).zoom, 110);
  const esticado = ajustarFaixaDoEstudio(reaberto, reaberto, 'camara', 'fim', 1, 0.01, true);
  assert.deepEqual(esticado.camara.map(p => [p.t, p.zoom]), [[0, 80], [1, 110]]);
  assert.equal(esticado.intervaloCamara, undefined);
});
