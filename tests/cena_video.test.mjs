/**
 * A cena do criador de vídeo (src/lib/cenaVideo.js e src/lib/cenasProntas.js):
 * onde está cada objeto em cada instante, os pontos da linha do tempo, a
 * câmara, os pontos de partida e a validação do que vem de fora.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALTURA_CENA, CAMARA_INICIAL, CANAIS, CENA_INICIAL, DISTANCIA, LIMITES, MOVIMENTOS, MOVIMENTOS_CAMARA, comChao, separaPecas,
  estadoDaCamara, estadoDoObjeto, marcarPonto, moverPonto, mudarItem, mudarValores, normalizarAmbiente, normalizarCamara, normalizarCena,
  normalizarEstudio, normalizarMovimento, normalizarObjeto, normalizarVideo, novoObjeto, pontoEm, proximoId, tamanhoDoModelo, tirarPonto,
  unidadesPorPixel, ajustarFaixaDoItem, mudarLimiteDoMovimento, mudarPontosDoEstudio, pontosDoEstudio, redimensionarMovimento,
} from '../src/lib/cenaVideo.js';
import {
  CENAS_PRONTAS, MOVIMENTOS_PRONTOS, MOVIMENTOS_PRONTOS_CAMARA, comCenaPronta, comMovimentoPronto, semCenaPronta,
} from '../src/lib/cenasProntas.js';
import { ESTILO_BASE } from '../src/lib/estudios/estilos.js';

const perto = (a, b, msg = '') => assert.ok(Math.abs(a - b) < 1e-6, `${msg} ${a} ≠ ${b}`);
const VIDEO = { duracao: 8, ciclo: false };
const objeto = (dados = {}) => normalizarObjeto(dados, novoObjeto({ tipo: 'modelo', fonte: { origem: 'biblioteca', id: 7 }, nome: 'Cadeira' }));
const em = (o, t, video = VIDEO) => estadoDoObjeto(o, t, video);

describe('Cena: movimentos que se repetem', () => {
  it('parado fica parado', () => {
    const o = objeto({ x: 2, escala: 1.5 });
    assert.deepEqual(em(o, 0), em(o, 5));
    assert.equal(em(o, 3).x, 2);
    assert.equal(em(o, 3).escala, 1.5);
  });

  it('encurta e estende cada efeito pelas pontas sem alterar a sua velocidade', () => {
    const rodar = normalizarMovimento({ tipo: 'rodar', velocidade: 2, inicio: 1 });
    const curto = mudarLimiteDoMovimento(rodar, 'fim', 4, 8);
    assert.deepEqual(curto, { ...rodar, fim: 4 });
    assert.equal(mudarLimiteDoMovimento(curto, 'inicio', 7, 8).inicio, 3.95);
    assert.equal(mudarLimiteDoMovimento(curto, 'fim', 0, 8).fim, 1.05);
    assert.deepEqual(mudarLimiteDoMovimento(curto, 'fim', 8, 8), rodar);
  });

  it('um efeito de 180° mantém a velocidade sem Ctrl e as poses com Ctrl', () => {
    const rodar = normalizarMovimento({ tipo: 'rodar', velocidade: 0.5, inicio: 2, fim: 6 });
    const normal = redimensionarMovimento(rodar, 'fim', 8, VIDEO, false, false);
    const esticado = redimensionarMovimento(rodar, 'fim', 8, VIDEO, false, true);
    const reaberto = normalizarMovimento(JSON.parse(JSON.stringify(esticado)));
    const peloInicio = redimensionarMovimento(rodar, 'inicio', 0, VIDEO, false, true);
    perto(normal.velocidade, 0.5);
    perto(em(objeto({ movimentos: [normal] }), 8).ry, 270);
    perto(em(objeto({ movimentos: [reaberto] }), 2).ry, 0);
    perto(em(objeto({ movimentos: [reaberto] }), 8).ry, 180);
    perto(em(objeto({ movimentos: [peloInicio] }), 6).ry, 180);
  });

  it('conserva as poses do tremor ao mudar a duração pela ponta esquerda', () => {
    const tremer = normalizarMovimento({ tipo: 'tremer', velocidade: 0.8, inicio: 2, fim: 6 });
    const ajustado = redimensionarMovimento(tremer, 'inicio', 1, VIDEO, false, true);
    for (const [antes, depois] of [[2, 1], [4, 3.5], [6, 6]]) {
      perto(em(objeto({ movimentos: [tremer] }), antes).rz, em(objeto({ movimentos: [ajustado] }), depois).rz);
    }
  });

  it('a faixa dos pontos sem Ctrl apara sem apagar pontos e com Ctrl conserva as poses aparadas', () => {
    const o = objeto({ pontos: [{ t: 2, ry: 0 }, { t: 4, ry: 90, transicao: 'linear' }, { t: 6, ry: 180, transicao: 'linear' }] });
    const curto = ajustarFaixaDoItem(o, o, 'fim', 5, 0.05, 8, false);
    assert.equal(curto.pontos, o.pontos);
    perto(em(curto, 4).ry, 90);
    perto(em(curto, 7).ry, 135);
    const longo = ajustarFaixaDoItem(curto, curto, 'fim', 8, 0.05, 8, true);
    perto(em(longo, 8).ry, 135);
    perto(em(longo, 2).ry, 0);
    const reaberto = normalizarCena(JSON.parse(JSON.stringify({ ...CENA_INICIAL, objetos: [curto] })));
    perto(em(reaberto.objetos[0], 7).ry, 135);
  });

  it('juntam-se todos: rodar, flutuar e pulsar ao mesmo tempo', () => {
    const o = objeto({ movimentos: [{ tipo: 'rodar' }, { tipo: 'flutuar' }, { tipo: 'pulsar' }] });
    const v = em(o, 0.7);
    perto(v.ry, 0.7 * 90, 'uma volta em 4 segundos');
    assert.ok(v.y > 0.5);
    assert.ok(v.escala > 1);
  });

  it('roda nos três eixos, e ao contrário com a velocidade negativa', () => {
    const o = objeto({ movimentos: [{ tipo: 'rodar', eixo: 'x' }, { tipo: 'rodar', eixo: 'z', velocidade: -2 }] });
    const v = em(o, 1);
    perto(v.rx, 90);
    perto(v.rz, -180);
    assert.equal(v.ry, 0);
  });

  it('a força e a velocidade mudam o tamanho e o ritmo', () => {
    const pico = 1 / 0.24 / 4; // um quarto de volta
    perto(em(objeto({ movimentos: [{ tipo: 'flutuar', forca: 3 }] }), pico).y, 3);
    perto(em(objeto({ movimentos: [{ tipo: 'flutuar', velocidade: 2 }] }), pico / 2).y, 1);
  });

  it('só mexe entre o início e o fim, e para sem um salto', () => {
    const o = objeto({ movimentos: [{ tipo: 'rodar', inicio: 1, fim: 3 }, { tipo: 'flutuar', inicio: 1, fim: 2 }] });
    assert.equal(em(o, 0.9).ry, 0);
    perto(em(o, 2).ry, 90);
    perto(em(o, 3).ry, 180);
    perto(em(o, 7).ry, 180, 'fica como acabou');
    assert.ok(Math.abs(em(o, 2).y - em(o, 2.01).y) < 0.1);
    perto(em(o, 2.4).y, 0);
  });

  it('a andar à volta, fica sempre à mesma distância do centro', () => {
    const deitado = objeto({ x: 1, movimentos: [{ tipo: 'orbitar' }] });
    const deFrente = objeto({ movimentos: [{ tipo: 'orbitar', eixo: 'z', forca: 0.5 }] });
    for (const t of [0, 0.8, 2.1, 4.4]) {
      const a = em(deitado, t);
      perto(Math.hypot(a.x - 1, a.z), 3);
      const b = em(deFrente, t);
      perto(Math.hypot(b.x, b.y), 1.5);
      assert.equal(b.z, 0);
    }
  });

  it('saltar nunca vai abaixo do chão e piscar não sai de 0 a 1', () => {
    const o = objeto({ y: -1, movimentos: [{ tipo: 'saltar' }, { tipo: 'piscar', forca: 5 }] });
    for (let t = 0; t < 8; t += 0.13) {
      const v = em(o, t);
      assert.ok(v.y >= -1);
      assert.ok(v.opacidade >= 0 && v.opacidade <= 1);
    }
  });

  it('tremer dá sempre o mesmo no mesmo instante: a gravação sai como a pré-visualização', () => {
    const o = objeto({ movimentos: [{ tipo: 'tremer' }] });
    assert.deepEqual(em(o, 1.234), em(o, 1.234));
    assert.notEqual(em(o, 1.234).x, em(o, 1.3).x);
  });

  it('no ciclo perfeito, o fim do vídeo liga ao início', () => {
    const video = { duracao: 5, ciclo: true };
    const o = objeto({ movimentos: [{ tipo: 'rodar' }, { tipo: 'flutuar' }, { tipo: 'pulsar', velocidade: 1.3 }, { tipo: 'orbitar' }] });
    const inicio = em(o, 0, video);
    const fim = em(o, 5, video);
    for (const c of ['x', 'y', 'z', 'escala']) perto(inicio[c], fim[c], c);
    perto(fim.ry % 360, 0);
    assert.ok(fim.ry >= 360);
  });
});

describe('Cena: pontos da linha do tempo', () => {
  it('passa de um ponto ao outro e fica no último', () => {
    const o = objeto({ pontos: [{ t: 1, x: -4 }, { t: 3, x: 4, transicao: 'linear' }] });
    assert.equal(em(o, 0).x, -4);
    perto(em(o, 2).x, 0);
    assert.equal(em(o, 3).x, 4);
    assert.equal(em(o, 8).x, 4);
  });

  it('cada transição começa num ponto e acaba no outro', () => {
    for (const transicao of ['suave', 'linear', 'acelerar', 'travar', 'mola', 'ressalto', 'corte']) {
      const o = objeto({ pontos: [{ t: 0, y: 0 }, { t: 2, y: 5, transicao }] });
      perto(em(o, 0).y, 0, transicao);
      perto(em(o, 2).y, 5, transicao);
    }
    const mola = objeto({ pontos: [{ t: 0, y: 0 }, { t: 2, y: 5, transicao: 'mola' }] });
    assert.ok(em(mola, 1.6).y > 5, 'a mola passa um pouco do sítio');
  });

  it('um ponto só com alguns valores herda os outros do anterior', () => {
    const o = objeto({ escala: 2, pontos: [{ t: 0, x: 3 }, { t: 2, y: 1 }, { t: 4, escala: 1 }] });
    assert.deepEqual(o.pontos.map(p => [p.x, p.y, p.escala]), [[3, 0, 2], [3, 1, 2], [3, 1, 1]]);
  });

  it('vêm fora de ordem ou repetidos e ficam certos', () => {
    const o = objeto({ pontos: [{ t: 3, x: 3 }, { t: 1, x: 1 }, { t: 3, x: 9 }, { x: 5 }, null] });
    assert.deepEqual(o.pontos.map(p => [p.t, p.x]), [[1, 1], [3, 9]]);
  });

  it('marcar um ponto guarda o sítio onde o objeto está nesse instante', () => {
    let o = objeto({ x: 1 });
    o = marcarPonto(o, 0);
    o = marcarPonto(o, 2, { x: 5 });
    assert.equal(o.pontos.length, 2);
    const meio = marcarPonto(o, 1);
    perto(meio.pontos[1].x, em(o, 1).x);
    assert.equal(pontoEm(o, 2.01), 1);
    assert.equal(marcarPonto(o, 2.01, { y: 1 }).pontos.length, 2, 'muito perto é o mesmo ponto');
    assert.equal(marcarPonto(o, 2.01, { y: 1 }).pontos[1].x, 5, 'e o resto do ponto fica');
  });

  it('mexer no objeto muda o ponto desse instante, ou os valores fixos se não houver pontos', () => {
    const fixo = mudarValores(objeto(), 3, { x: 2, y: 900, banana: 1 });
    assert.equal(fixo.x, 2);
    assert.equal(fixo.y, CANAIS.y.max);
    assert.ok(!('banana' in fixo));
    const comPontos = mudarValores(objeto({ pontos: [{ t: 0 }, { t: 4 }] }), 2, { x: 2 });
    assert.deepEqual(comPontos.pontos.map(p => p.x), [0, 2, 0]);
  });

  it('tirar o último ponto deixa o objeto onde ele estava', () => {
    const o = objeto({ pontos: [{ t: 1, x: 4, escala: 2 }] });
    const sem = tirarPonto(o, 0);
    assert.equal(sem.pontos.length, 0);
    assert.equal(sem.x, 4);
    assert.equal(sem.escala, 2);
    assert.ok(!('transicao' in sem));
  });

  it('um ponto não passa por cima dos vizinhos nem sai do vídeo', () => {
    const o = objeto({ pontos: [{ t: 1 }, { t: 2 }, { t: 3 }] });
    const t = (i, para) => moverPonto(o, i, para, 8).pontos[i].t;
    assert.equal(t(1, 2.5), 2.5);
    assert.ok(t(1, 9) < 3);
    assert.ok(t(1, 0) > 1);
    assert.equal(t(2, 20), 8);
    assert.equal(t(0, -3), 0);
  });
});

describe('Cena: fórmulas', () => {
  it('somam-se à posição e multiplicam o tamanho', () => {
    const o = objeto({ x: 1, escala: 2, formulas: { x: '3*t', escala: '1 + p', rz: 't*10' } });
    const v = em(o, 2);
    perto(v.x, 7);
    perto(v.escala, 2 * 1.25);
    perto(v.rz, 20);
  });

  it('uma fórmula errada ou de um canal que não existe fica de fora', () => {
    assert.deepEqual(objeto({ formulas: { x: 'sin(', y: 'cos(t)', banana: 't', z: 4 } }).formulas, { y: 'cos(t)' });
  });

  it('por maior que seja a conta, o valor fica nos limites', () => {
    assert.equal(em(objeto({ formulas: { x: 'exp(50*t)' } }), 5).x, CANAIS.x.max);
  });
});

describe('Cena: a música', () => {
  it('os objetos e as fórmulas seguem a força do som', () => {
    const video = { ...VIDEO, som: t => (t < 1 ? 0 : 0.5) };
    const o = objeto({ movimentos: [{ tipo: 'musica' }], formulas: { rz: '40*som' } });
    assert.equal(em(o, 0.5, video).escala, 1);
    perto(em(o, 2, video).escala, 1.1);
    perto(em(o, 2, video).rz, 20);
    assert.equal(em(o, 2).escala, 1, 'sem música, fica parado');
  });
});

describe('Cena: o chão', () => {
  it('ao pôr um chão, um título que caía para baixo dele fica pousado em cima', () => {
    const titulo = normalizarObjeto({ texto: 'IPVC', pontos: [{ t: 0, y: 9 }, { t: 1, y: -3 }] }, novoObjeto({ tipo: 'texto' }, 'o2'));
    const c = comChao({ ...CENA_INICIAL, formato: '9:16', objetos: [titulo] }, 'espelho');
    assert.equal(c.objetos[0].assente, true);
    assert.deepEqual(c.objetos[0].pontos.map(p => p.y), [9, c.ambiente.alturaChao]);
  });

  it('ao pôr um chão, o que está ao centro pousa nele; o resto fica onde está', () => {
    const texto = novoObjeto({ tipo: 'texto' }, 'o2');
    const alto = { ...objeto({ y: 2 }), id: 'o3' };
    const c = comChao({ ...CENA_INICIAL, objetos: [objeto(), texto, alto] }, 'espelho');
    assert.equal(c.ambiente.alturaChao, -3);
    assert.deepEqual(c.objetos.map(o => [o.y, o.assente]), [[-3, true], [0, false], [2, false]]);
    const outro = comChao({ ...c, ambiente: { ...c.ambiente, alturaChao: -1 } }, 'sombra');
    assert.equal(outro.ambiente.alturaChao, -1, 'trocar de chão não lhe muda a altura');
    assert.equal(comChao(CENA_INICIAL, 'nenhum').ambiente.chao, 'nenhum');
  });

  it('só se divide em peças o que se abre', () => {
    assert.equal(separaPecas(objeto()), false);
    for (const dados of [{ explodir: 1 }, { formulas: { explodir: 'p' } }, { movimentos: [{ tipo: 'explodir' }] }, { pontos: [{ t: 0 }, { t: 1, explodir: 1 }] }]) {
      assert.equal(separaPecas(objeto(dados)), true);
    }
  });
});

describe('Cena: quando aparece', () => {
  it('só se vê entre a entrada e a saída', () => {
    const o = objeto({ entra: 1, sai: 3 });
    assert.deepEqual([0.5, 1, 2.9, 3].map(t => em(o, t).visivel), [false, true, true, false]);
    assert.equal(objeto({ entra: 4, sai: 2 }).sai, null, 'sair antes de entrar não faz sentido');
  });
});

describe('Cena: a câmara', () => {
  const camara = (dados = {}) => normalizarCamara(dados);

  it('parada, vê 10 unidades de altura', () => {
    const c = estadoDaCamara({ ...CAMARA_INICIAL, altura: 0 }, 0, VIDEO);
    perto(c.posicao[2], DISTANCIA);
    perto(2 * DISTANCIA * Math.tan((35 * Math.PI) / 360), ALTURA_CENA);
    assert.deepEqual(c.alvo, [0, 0, 0]);
  });

  it('a dar a volta, fica à mesma distância e a olhar para o mesmo sítio', () => {
    const c = camara({ altura: 30, movimentos: [{ tipo: 'rodar' }] });
    for (const t of [0, 3, 7]) perto(Math.hypot(...estadoDaCamara(c, t, VIDEO).posicao), DISTANCIA);
    perto(estadoDaCamara(c, 3, VIDEO).angulo, 90);
  });

  it('também tem pontos e fórmulas, e nunca passa pela vertical', () => {
    const c = camara({ pontos: [{ t: 0, distancia: 2 }, { t: 2, distancia: 1 }], formulas: { altura: '100*t' } });
    perto(Math.hypot(...estadoDaCamara(c, 0, VIDEO).posicao), DISTANCIA * 2);
    assert.equal(estadoDaCamara(c, 5, VIDEO).altura, 85);
    assert.deepEqual(camara({ movimentos: [{ tipo: 'saltar' }] }).movimentos, [], 'os saltos são só dos objetos');
  });
});

describe('Cena: tamanhos', () => {
  it('o modelo cabe na largura também no vídeo vertical', () => {
    perto(tamanhoDoModelo(16 / 9), tamanhoDoModelo(1));
    assert.ok(tamanhoDoModelo(9 / 16) < ALTURA_CENA * (9 / 16));
  });

  it('arrastar segue o rato, também com a câmara mais longe', () => {
    perto(unidadesPorPixel(500) * 500, ALTURA_CENA);
    perto(unidadesPorPixel(500, 2), 2 * unidadesPorPixel(500));
    assert.equal(unidadesPorPixel(0), 0);
  });
});

describe('Cena: validar o que vem de fora', () => {
  it('um objeto só fica com o que existe, dentro dos limites', () => {
    const o = normalizarObjeto({
      x: 1e9, escala: '1,5', ry: 'muito', movimentos: [{ tipo: 'voar' }, { tipo: 'rodar', velocidade: 99, eixo: 'w' }, null, 'x'],
      aspeto: { cor: 'vermelho', material: 'ouro' }, clipe: 2.4, apagar: 'tudo', tipo: 'outro', id: 'x',
    }, objeto());
    assert.equal(o.x, 40);
    assert.equal(o.escala, 1.5);
    assert.equal(o.ry, 0);
    assert.deepEqual(o.movimentos, [{ tipo: 'rodar', eixo: 'y', forca: 1, velocidade: 10, sentido: 1, inicio: 0, fim: null }]);
    assert.equal(o.aspeto.material, 'original');
    assert.equal(o.clipe, 2);
    assert.equal(o.tipo, 'modelo');
    assert.equal(o.id, 'o1');
    assert.ok(!('apagar' in o));
  });

  it('pedir só uma cor pinta o modelo', () => {
    assert.deepEqual(objeto({ aspeto: { cor: '#F00' } }).aspeto, { material: 'liso', cor: '#ff0000' });
    assert.equal(normalizarObjeto({ aspeto: { cor: '#00f' } }, objeto({ aspeto: { material: 'metal' } })).aspeto.material, 'metal');
  });

  it('há um máximo de movimentos e de pontos', () => {
    const o = objeto({ movimentos: Array(50).fill({ tipo: 'rodar' }), pontos: Array.from({ length: 200 }, (_, i) => ({ t: i * 0.1 })) });
    assert.equal(o.movimentos.length, LIMITES.movimentos);
    assert.equal(o.pontos.length, LIMITES.pontos);
  });

  it('o vídeo e o ambiente aceitam só as opções que existem', () => {
    assert.deepEqual(normalizarVideo({ formato: '9:16', duracao: 500, fps: 60, ficheiro: 'GIF', resolucao: 2160, ciclo: true, titulo: ' Olá ' }),
      { formato: '9:16', duracao: 60, fps: 60, ficheiro: 'gif', resolucao: 2160, ciclo: true, titulo: 'Olá' });
    assert.deepEqual(normalizarVideo({ formato: '3:1', fps: 1000, ficheiro: 'avi', duracao: 'muito', ciclo: 'sim' }), {});
    for (const lixo of [null, undefined, 'texto', 4, []]) assert.deepEqual(normalizarVideo(lixo), {});
    const a = normalizarAmbiente({ cor: '#FFF', cor2: 'nada', luz: 'discoteca', chao: 'espelho' });
    assert.deepEqual(a, { ...CENA_INICIAL.ambiente, cor: '#ffffff', cor2: null, chao: 'espelho' });
  });

  it('uma cena guardada abre igual', () => {
    const livre = { ...CENA_INICIAL, formato: '9:16', objetos: [objeto({ x: 2 }), novoObjeto({ tipo: 'texto' }, 'o2')] };
    assert.deepEqual(normalizarCena(JSON.parse(JSON.stringify(livre))), livre);
    const pronta = comCenaPronta(livre, 'post');
    const comTexto = { ...pronta, estudio: normalizarEstudio({ ...pronta.estudio, nome: 'ecgm', texto: 'Novo trabalho' }) };
    assert.deepEqual(normalizarCena(JSON.parse(JSON.stringify(comTexto))), comTexto);
  });

  it('um ficheiro que não é uma cena é recusado, e uma cena estragada abre com o que se aproveita', () => {
    for (const lixo of [null, 'x', [], {}, { objetos: 'x' }]) assert.equal(normalizarCena(lixo), null);
    const c = normalizarCena({ objetos: [{ tipo: 'bomba' }, { tipo: 'texto', id: 'o3' }, { tipo: 'forma', id: 'o3', forma: 'anel' }, null], camara: 4 });
    assert.deepEqual(c.objetos.map(o => [o.id, o.tipo]), [['o3', 'texto'], ['o4', 'forma']]);
    assert.deepEqual(c.camara, CAMARA_INICIAL);
  });

  it('cada movimento da lista funciona com os valores normais', () => {
    for (const { tipo } of MOVIMENTOS) {
      const o = objeto({ movimentos: [{ tipo }] });
      assert.equal(o.movimentos.length, 1, tipo);
      const video = { ...VIDEO, som: () => 0.8 };
      assert.notDeepEqual(em(o, 0.37, video), em(objeto(), 0.37, video), `${tipo} mexe`);
    }
    for (const { tipo } of MOVIMENTOS_CAMARA) {
      const c = { ...CAMARA_INICIAL, movimentos: [normalizarMovimento({ tipo }, MOVIMENTOS_CAMARA)] };
      assert.notDeepEqual(estadoDaCamara(c, 0.37, VIDEO), estadoDaCamara(CAMARA_INICIAL, 0.37, VIDEO), `${tipo} mexe`);
    }
  });
});

describe('Cena: pontos de partida', () => {
  const BIBLIOTECA = [{ id: 7, nome: 'Cadeira' }, { id: 8, nome: 'Abacate' }, { id: 9, nome: 'Peixe' }];
  const cena = { ...CENA_INICIAL, formato: '9:16', objetos: [objeto({ x: 1, escala: 1.5 })] };

  it('todos os movimentos prontos dão um movimento certo, e o anterior sai', () => {
    for (const { valor } of MOVIMENTOS_PRONTOS) {
      const o = comMovimentoPronto(objeto({ x: 1, escala: 1.5, movimentos: [{ tipo: 'tremer' }], formulas: { z: 't' } }), valor, 5);
      assert.ok(!o.movimentos.some(m => m.tipo === 'tremer'), valor);
      assert.equal(o.x, 1, 'a posição de repouso fica');
      const mexe = JSON.stringify(em(o, 1.1, { duracao: 5 })) !== JSON.stringify(em(o, 0.2, { duracao: 5 }));
      assert.equal(mexe, !['parado', 'ficheiro'].includes(valor), valor);
      for (const p of o.pontos) assert.ok(p.t >= 0 && p.t <= 5);
    }
    for (const { valor } of MOVIMENTOS_PRONTOS_CAMARA) {
      assert.ok(!('tipo' in comMovimentoPronto(CAMARA_INICIAL, valor, 5)), valor);
    }
  });

  it('a entrada com zoom vem de longe e chega ao tamanho escolhido', () => {
    const o = comMovimentoPronto(objeto({ escala: 2 }), 'zoom', 5);
    assert.ok(em(o, 0).z < -50);
    perto(em(o, 2).escala, 2);
    perto(em(o, 2).z, 0);
    perto(em(o, 5).ry, 360);
  });

  it('a volta da câmara dura o vídeo todo', () => {
    const c = comMovimentoPronto(CAMARA_INICIAL, 'volta', 8);
    perto(estadoDaCamara(c, 8, VIDEO).angulo, 360);
  });

  it('cada cena pronta é um estúdio com o modelo da pessoa, e mantém o formato', () => {
    assert.ok(CENAS_PRONTAS.length >= 6);
    for (const { valor } of CENAS_PRONTAS) {
      const nova = comCenaPronta({ ...cena, duracao: 7 }, valor, { selecao: 'o1', biblioteca: BIBLIOTECA });
      assert.equal(nova.formato, '9:16');
      assert.equal(nova.duracao, 7);
      assert.equal(nova.estudio.id, valor);
      assert.deepEqual(nova.objetos, cena.objetos);
      assert.equal(nova.estudio.estilo.animacao.objeto[0].escala, 150);
    }
    const vazia = comCenaPronta(CENA_INICIAL, 'foco', { biblioteca: BIBLIOTECA });
    assert.equal(vazia.objetos[0].fonte.id, 7, 'sem modelo na cena, usa o primeiro da biblioteca');
  });

  it('a cor do papel e o texto do post ficam ao trocar de estúdio, e volta-se à cena livre', () => {
    const cor = comCenaPronta(cena, 'cor');
    const salva = { ...cor, estudio: normalizarEstudio({ ...cor.estudio, cor: 'salva', texto: '  Olá  ' }) };
    const post = comCenaPronta(salva, 'post');
    assert.deepEqual(post.estudio, { ...salva.estudio, id: 'post' });
    const livre = semCenaPronta(post);
    assert.equal(livre.estudio, null);
    assert.deepEqual(livre.objetos, post.objetos);
    assert.equal(semCenaPronta(cena), cena);
  });

  it('um estúdio que não existe, ou uma cor que não existe, não entram', () => {
    for (const lixo of [null, 'foco', {}, { id: 'discoteca' }]) assert.equal(normalizarEstudio(lixo), null);
    assert.deepEqual(normalizarEstudio({ id: 'cor', cor: 'roxo', nome: 4, texto: 'x'.repeat(300) }),
      { id: 'cor', cor: 'terracota', nome: '', texto: 'x'.repeat(120) });
    assert.equal(normalizarCena({ objetos: [], estudio: { id: 'nada' } }).estudio, null);
  });

  it('limita os ângulos da luz e preserva a luz de origem sem ajustes', () => {
    const estudio = { id: 'foco', cor: 'terracota', nome: '', texto: '' };
    assert.deepEqual(normalizarEstudio(estudio), estudio);
    assert.deepEqual(normalizarEstudio({ ...estudio, luz: { azimute: -200, elevacao: 90 } }),
      { ...estudio, luz: { azimute: -180, elevacao: 80 } });
    assert.deepEqual(normalizarEstudio({ ...estudio, luz: { azimute: 210, elevacao: 0 } }),
      { ...estudio, luz: { azimute: 180, elevacao: 10 } });
    assert.deepEqual(normalizarEstudio({ ...estudio, luz: { azimute: 40 } }), estudio);
  });

  it('mantém o estilo ao trocar de estúdio e voltar a abrir a cena guardada', () => {
    const pronta = comCenaPronta(cena, 'foco');
    const estilo = { ...ESTILO_BASE, intensidade: 40, titulo: 'Um novo projeto', autor: 'João', legenda: 'faixa' };
    const trocada = comCenaPronta({ ...pronta, estudio: { ...pronta.estudio, estilo } }, 'claro');
    assert.deepEqual(trocada.estudio.estilo, estilo);
    const reaberta = normalizarCena(JSON.parse(JSON.stringify(trocada)));
    assert.deepEqual(reaberta.estudio.estilo, estilo);
  });

  it('preserva os dois movimentos personalizados ao trocar de cenário e reabrir a cena', () => {
    const pronta = comCenaPronta(cena, 'claro');
    const animacao = {
      fixarCamara: true, instanteCamara: 0.3,
      camara: [{ t: 0, zoom: 100 }, { t: 1, zoom: 124 }],
      objeto: [{ t: 0, rotacaoY: 0 }, { t: 1, rotacaoY: 360 }],
    };
    const trocada = comCenaPronta({ ...pronta, estudio: { ...pronta.estudio, estilo: { animacao } } }, 'escuro');
    const reaberta = normalizarCena(JSON.parse(JSON.stringify(trocada)));
    const trilhos = reaberta.estudio.estilo.animacao;
    assert.equal(trilhos.instanteCamara, 0.3);
    assert.deepEqual(trilhos.camara.map(p => p.zoom), [100, 124]);
    assert.deepEqual(trilhos.objeto.map(p => p.rotacaoY), [0, 360]);
  });

  it('adapta o movimento da cena livre ao estúdio e guarda os objetos e a câmara originais', () => {
    const camara = normalizarCamara({ pontos: [{ t: 0, angulo: -60 }, { t: 4, angulo: 100, transicao: 'linear' }] });
    const modelo = objeto({ movimentos: [{ tipo: 'rodar', velocidade: 1.5, fim: 5 }] });
    const texto = novoObjeto({ tipo: 'texto', texto: 'Título' }, 'o2');
    const livre = { ...CENA_INICIAL, camara, objetos: [modelo, texto], duracao: 7 };
    const pronta = normalizarCena(JSON.parse(JSON.stringify(comCenaPronta(livre, 'escuro'))));
    assert.equal(pronta.duracao, 7);
    assert.deepEqual(pronta.objetos, livre.objetos);
    assert.deepEqual(pronta.camara, camara);
    assert.deepEqual(pontosDoEstudio(pronta, 'camara').map(p => [p.t, p.azimute, p.transicao]), [
      [0, -60, 'suave'], [4 / 7, 100, 'linear'],
    ]);
    perto(pontosDoEstudio(pronta, modelo.id).at(-1).t, 5 / 7);
    assert.equal(pontosDoEstudio(pronta, modelo.id).at(-1).rotacaoY, 675);
    assert.deepEqual(semCenaPronta(pronta).objetos, livre.objetos);
  });

  it('mantém o conteúdo do post separado do título do vídeo e limita o subtítulo', () => {
    const pronta = comCenaPronta(cena, 'post');
    const post = { ...pronta.estudio, nome: 'rita', subtitulo: 'Turma 3D', texto: 'O meu primeiro modelo', estilo: { titulo: 'Portefólio' } };
    const reaberta = normalizarCena(JSON.parse(JSON.stringify({ ...pronta, estudio: post })));
    assert.equal(reaberta.estudio.nome, 'rita');
    assert.equal(reaberta.estudio.subtitulo, 'Turma 3D');
    assert.equal(reaberta.estudio.texto, 'O meu primeiro modelo');
    assert.equal(reaberta.estudio.estilo.titulo, 'Portefólio');
    assert.equal(normalizarEstudio({ ...post, subtitulo: 'x'.repeat(90) }).subtitulo.length, 60);
    assert.equal(normalizarEstudio({ ...post, subtitulo: '  ' }).subtitulo, undefined);
  });

  it('omite o estilo quando não há ajustes', () => {
    for (const estilo of [undefined, {}, ESTILO_BASE]) {
      const estudio = normalizarEstudio({ id: 'foco', estilo });
      assert.equal(Object.hasOwn(estudio, 'estilo'), false);
    }
  });

  it('a linha do tempo edita só os pontos do estúdio e mantém a animação da cena livre', () => {
    const pronta = comCenaPronta(cena, 'post');
    const id = pronta.objetos[0].id;
    const rodada = mudarPontosDoEstudio(pronta, id, () => [{ t: 0.3, rotacaoY: 45 }]);
    const animada = mudarPontosDoEstudio(rodada, 'camara', () => [{ t: 0.8, zoom: 108 }]);
    assert.equal(pontosDoEstudio(animada, id)[0].rotacaoY, 45);
    assert.equal(pontosDoEstudio(animada, 'camara')[0].zoom, 108);
    const semRotacao = mudarPontosDoEstudio(animada, id, () => []);
    assert.deepEqual(pontosDoEstudio(semRotacao, id), []);
    assert.equal(pontosDoEstudio(semRotacao, 'camara')[0].t, 0.8);
    assert.equal(semRotacao.camara, pronta.camara);
    assert.equal(semRotacao.objetos, pronta.objetos);
    assert.equal(mudarPontosDoEstudio(semRotacao, 'camara', () => []).estudio.estilo, undefined);
  });

  it('recupera a luz ao escolher um estúdio depois de guardar a cena livre', () => {
    const pronta = comCenaPronta(cena, 'foco');
    const luz = { azimute: -28, elevacao: 48 };
    const ajustada = { ...pronta, estudio: { ...pronta.estudio, luz } };
    const livre = semCenaPronta(normalizarCena(JSON.parse(JSON.stringify(ajustada))));
    const reaberta = normalizarCena(JSON.parse(JSON.stringify(livre)));
    assert.equal(reaberta.estudio, null);
    assert.equal(Object.hasOwn(comCenaPronta(reaberta, 'cor').estudio, 'luz'), false);
    const retomada = comCenaPronta(reaberta, 'foco');
    assert.deepEqual(retomada.estudio.luz, luz);
    assert.equal(Object.hasOwn(retomada, 'luzEstudio'), false);
    const reposta = { ...retomada, estudio: normalizarEstudio({ ...retomada.estudio, luz: undefined }) };
    assert.equal(Object.hasOwn(comCenaPronta(semCenaPronta(reposta), 'foco').estudio, 'luz'), false);
  });

  it('sem modelos, a cena fica como estava', () => {
    assert.equal(comCenaPronta(CENA_INICIAL, 'foco', {}), CENA_INICIAL);
    assert.equal(comCenaPronta(cena, 'outra', {}), cena);
  });

  it('os números dos objetos nunca se repetem', () => {
    assert.equal(proximoId([]), 'o1');
    assert.equal(proximoId([{ id: 'o2' }, { id: 'o9' }]), 'o10');
    const c = mudarItem(cena, 'o1', o => ({ ...o, x: 3 }));
    assert.equal(c.objetos[0].x, 3);
    assert.equal(cena.objetos[0].x, 1, 'a cena antiga não muda');
  });
});
