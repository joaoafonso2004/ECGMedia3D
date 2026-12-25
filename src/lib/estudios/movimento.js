/**
 * O movimento da câmara e do modelo nos estúdios: os trilhos que se podem animar, os
 * movimentos prontos e as contas para marcar, mover e ler os pontos ao longo do tempo.
 */

import { progressoDaTransicao, transicaoValida } from './transicoes.js';
import { ajustarFaixaDosPontos, normalizarIntervalo } from '../intervaloAnimacao.js';

const LIMITE_PONTOS = 150;
const DISTANCIA_PONTO = 0.002;

function trilho(campo, rotulo, min, max, unidade, base = 0, limites = [min, max]) {
  return { campo, rotulo, min: limites[0], max: limites[1], uso: [min, max], passo: 1, unidade, base };
}

export const TRILHOS = {
  camara: [
    trilho('azimute', 'Azimute', -45, 45, '°', 0, [-7200, 7200]),
    trilho('elevacao', 'Elevação', -25, 40, '°', 0, [-89, 85]),
    trilho('zoom', 'Zoom', 60, 160, '%', 100, [16, 1000]),
    trilho('x', 'Desvio horizontal', -40, 40, '%', 0, [-400, 400]),
    trilho('y', 'Desvio vertical', -40, 40, '%', 0, [-400, 400]),
  ],
  objeto: [
    trilho('rotacaoY', 'Rotação', -720, 720, '°', 0, [-7200, 7200]),
    trilho('rotacaoX', 'Inclinação', -180, 180, '°', 0, [-7200, 7200]),
    trilho('rotacaoZ', 'Giro lateral', -180, 180, '°', 0, [-7200, 7200]),
    trilho('escala', 'Escala', 20, 180, '%', 100, [0, 2000]),
    trilho('x', 'Horizontal', -100, 100, '%', 0, [-400, 400]),
    trilho('y', 'Elevar', 0, 150, '%', 0, [-400, 400]),
    trilho('z', 'Profundidade', -100, 100, '%', 0, [-1200, 140]),
  ],
};

const limitar = (valor, min, max) => Math.min(max, Math.max(min, valor));
const tempo = t => limitar(Number.isFinite(t) ? t : 0, 0, 1);
const registo = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

function valoresDosTrilhos(trilhos, valores, anteriores) {
  return Object.fromEntries(trilhos.map(({ campo, min, max, base }) => {
    const valor = valores?.[campo];
    return [campo, Number.isFinite(valor) ? limitar(valor, min, max) : (anteriores?.[campo] ?? base)];
  }));
}

function normalizarPontos(trilhos, entrada) {
  if (!Array.isArray(entrada)) return [];
  const pontos = new Map();
  for (const ponto of entrada) {
    if (!registo(ponto) || !Number.isFinite(ponto.t)) continue;
    if (!trilhos.some(({ campo }) => Number.isFinite(ponto[campo]))) continue;
    const t = tempo(ponto.t);
    pontos.set(t, { t, ...valoresDosTrilhos(trilhos, ponto),
      ...(transicaoValida(ponto.transicao) && { transicao: ponto.transicao }),
    });
    if (pontos.size === LIMITE_PONTOS) break;
  }
  return [...pontos.values()].sort((a, b) => a.t - b.t);
}

/** A chave de um nome, para os textos do ecrã: 'Volta 360°' → 'volta_360' */
const chaveDoNome = nome => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\W+/g, '_').replace(/^_|_$/g, '');

// Os instantes são frações da duração, para a mesma animação servir em vídeos de tamanhos diferentes.
// O nome e a descrição ficam em português; no ecrã, vêm das mensagens pelo `id`.
function predefinicao(tipo, nome, descricao, desenho, pontos) {
  return { id: chaveDoNome(nome), nome, descricao, desenho, pontos: normalizarPontos(TRILHOS[tipo], pontos) };
}

export const PREDEFINICOES = {
  camara: [
    predefinicao('camara', 'Aproximar', 'Passa de um plano aberto para o detalhe.', 'M7 17L25 5M16 5H25V14', [
      { t: 0, zoom: 90 }, { t: 1, zoom: 118 },
    ]),
    predefinicao('camara', 'Afastar', 'Começa perto e revela o cenário.', 'M25 5L7 17M7 8V17H16', [
      { t: 0, zoom: 120 }, { t: 1, zoom: 90 },
    ]),
    predefinicao('camara', 'Órbita', 'Contorna o modelo num arco de 32°.', 'M3 7Q16 23 29 7M21 7H29V15', [
      { t: 0, azimute: -16, elevacao: 3 }, { t: 1, azimute: 16, elevacao: 3 },
    ]),
    predefinicao('camara', 'Travelling', 'Atravessa a cena da esquerda para a direita.', 'M3 11H28M22 5L28 11L22 17', [
      { t: 0, x: -9 }, { t: 1, x: 9 },
    ]),
    predefinicao('camara', 'Elevação', 'Sobe gradualmente até mostrar o topo do objeto.', 'M5 18Q21 18 21 4M15 10L21 4L27 10', [
      { t: 0, elevacao: 0 }, { t: 1, elevacao: 18, zoom: 94 },
    ]),
    predefinicao('camara', 'Ida e volta', 'Aproxima, faz uma pausa no detalhe e regressa.', 'M3 17L13 5H19L29 17M21 17H29V9', [
      { t: 0, zoom: 94 }, { t: 0.4, zoom: 114 }, { t: 0.6, zoom: 114 }, { t: 1, zoom: 94 },
    ]),
  ],
  objeto: [
    predefinicao('objeto', 'Volta 360°', 'Acrescenta uma volta completa ao movimento do estúdio.', 'M12 17C-3 15 1 4 16 4S35 17 18 17M23 12L18 17L23 21', [
      { t: 0, rotacaoY: 0 }, { t: 1, rotacaoY: 360 },
    ]),
    predefinicao('objeto', 'Meia volta', 'Começa do lado oposto e roda até à posição original.', 'M3 16C3 1 29 1 29 16M24 11L29 16L32 10', [
      { t: 0, rotacaoY: -180 }, { t: 1, rotacaoY: 0 },
    ]),
    predefinicao('objeto', 'Vitrine', 'Mostra os dois lados e volta ao centro.', 'M3 8Q16 21 29 8M3 15V8H10M22 8H29V15', [
      { t: 0, rotacaoY: 0 }, { t: 0.3, rotacaoY: -38 }, { t: 0.7, rotacaoY: 38 }, { t: 1, rotacaoY: 0 },
    ]),
    predefinicao('objeto', 'Salto', 'Sobe e aterra com um segundo salto mais curto.', 'M2 18Q11 -10 20 18Q25 6 30 18', [
      { t: 0, y: 0 }, { t: 0.3, y: 0 }, { t: 0.5, y: 16 }, { t: 0.68, y: 0 }, { t: 0.78, y: 4 }, { t: 0.88, y: 0 }, { t: 1, y: 0 },
    ]),
    predefinicao('objeto', 'Balanço', 'Inclina o objeto para os dois lados e estabiliza.', 'M3 12Q9 -3 16 12T29 12', [
      { t: 0, rotacaoZ: 0 }, { t: 0.25, rotacaoZ: 8 }, { t: 0.55, rotacaoZ: -8 }, { t: 0.8, rotacaoZ: 3 }, { t: 1, rotacaoZ: 0 },
    ]),
    predefinicao('objeto', 'Crescer', 'Aumenta o tamanho com um pequeno ressalto no final.', 'M4 17H12V9H4ZM16 17H29V4H16Z', [
      { t: 0, escala: 60 }, { t: 0.6, escala: 106 }, { t: 0.8, escala: 98 }, { t: 1, escala: 100 },
    ]),
  ],
};

// O cartão ocupa quase toda a altura da imagem. Reserva espaço para a legenda e a saída do modelo.
const CAMARA_POST = PREDEFINICOES.camara.map(p => ({
  ...p,
  ...(p.id === 'orbita' && { descricao: 'Contorna o post num arco de 12°.', idDescricao: 'orbita_post' }),
  pontos: p.pontos.map(v => ({
    ...v, zoom: Math.min(100, 92 + Math.round((v.zoom - 100) * 0.4)),
    azimute: Math.round(v.azimute * 0.375), elevacao: Math.round(v.elevacao / 2),
  })),
}));

export function presetsDoEstudio(tipo, estudio) {
  return tipo === 'camara' && estudio === 'post' ? CAMARA_POST : PREDEFINICOES[tipo];
}

/** Cada aplicação dá ao aluno uma cópia independente dos pontos. */
export function aplicarMovimento(animacao, tipo, pontos) {
  return { ...animacao, [tipo]: normalizarPontos(TRILHOS[tipo], pontos), [campoIntervaloDoEstudio(tipo)]: undefined };
}

export const campoIntervaloDoEstudio = tipo => tipo === 'camara' ? 'intervaloCamara' : 'intervaloObjeto';

export function ajustarFaixaDoEstudio(animacao, base, tipo, lado, t, margem, esticar) {
  const campo = campoIntervaloDoEstudio(tipo);
  const originais = base[tipo] ?? [];
  const { pontos, intervalo } = ajustarFaixaDosPontos(originais, base[campo], {
    lado, t, margem, limite: 1, esticar, maxPontos: LIMITE_PONTOS,
    valores: instante => valorNoInstante(tipo, originais, instante),
  });
  return { ...animacao, [tipo]: pontos, [campo]: intervalo ?? undefined };
}

export function copiarTrilho(animacao, tipo) {
  const a = normalizarAnimacao(animacao);
  if (!a) return null;
  const fixar = tipo === 'camara' ? 'fixarCamara' : 'fixarObjeto';
  const instante = tipo === 'camara' ? 'instanteCamara' : 'instanteObjeto';
  if (!a[tipo].length && !a[fixar]) return null;
  const campo = campoIntervaloDoEstudio(tipo);
  return { [tipo]: a[tipo], [fixar]: a[fixar], [instante]: a[instante] ?? 0, ...(a[campo] && { [campo]: a[campo] }) };
}

export function movimentoEscolhido(tipo, pontos, estudio) {
  return presetsDoEstudio(tipo, estudio).find(p => p.pontos.length === pontos.length &&
    p.pontos.every((origem, i) => origem.t === pontos[i].t &&
      origem.transicao === pontos[i].transicao &&
      TRILHOS[tipo].every(({ campo }) => origem[campo] === pontos[i][campo])));
}

export function inverterMovimento(pontos) {
  return pontos.map(p => ({ ...p, t: Number((1 - p.t).toFixed(10)) })).reverse();
}

export function moverInstante(pontos, indice, t) {
  const margem = DISTANCIA_PONTO + 0.00001;
  const inicio = indice > 0 ? pontos[indice - 1].t + margem : 0;
  const fim = indice + 1 < pontos.length ? pontos[indice + 1].t - margem : 1;
  if (!pontos[indice] || inicio > fim) return pontos;
  return pontos.map((p, i) => i === indice ? { ...p, t: limitar(t, inicio, fim) } : p);
}

export function indiceNoInstante(pontos, t) {
  let indice = -1;
  let distancia = DISTANCIA_PONTO + Number.EPSILON;
  for (const [i, p] of pontos.entries()) {
    const diferenca = Math.abs(p.t - t);
    if (diferenca > distancia) continue;
    indice = i;
    distancia = diferenca;
  }
  return indice;
}

export function valorNoInstante(tipo, pontos, t) {
  const trilhos = TRILHOS[tipo];
  const instante = tempo(t);
  let anterior;
  let seguinte;
  for (const ponto of pontos ?? []) {
    if (ponto.t <= instante && (!anterior || ponto.t > anterior.t)) anterior = ponto;
    if (ponto.t >= instante && (!seguinte || ponto.t < seguinte.t)) seguinte = ponto;
  }
  if (!anterior || !seguinte || anterior.t === seguinte.t) {
    return valoresDosTrilhos(trilhos, anterior ?? seguinte);
  }

  const fracao = (instante - anterior.t) / (seguinte.t - anterior.t);
  const mistura = seguinte.transicao ? progressoDaTransicao(seguinte.transicao, fracao) : fracao * fracao * (3 - 2 * fracao);
  const inicio = valoresDosTrilhos(trilhos, anterior);
  const fim = valoresDosTrilhos(trilhos, seguinte);
  return Object.fromEntries(trilhos.map(({ campo }) => [
    campo, inicio[campo] + (fim[campo] - inicio[campo]) * mistura,
  ]));
}

export function marcarPonto(tipo, pontos, t, valores) {
  const trilhos = TRILHOS[tipo];
  const instante = tempo(t);
  const existentes = normalizarPontos(trilhos, pontos);
  const anteriores = valorNoInstante(tipo, existentes, instante);
  const indice = indiceNoInstante(existentes, instante);
  const restantes = existentes.filter((_, i) => i !== indice);
  const transicao = existentes[indice]?.transicao;
  const ponto = { t: instante, ...valoresDosTrilhos(trilhos, valores, anteriores), ...(transicao && { transicao }) };
  return [...restantes.slice(0, LIMITE_PONTOS - 1), ponto].sort((a, b) => a.t - b.t);
}

export function normalizarAnimacao(entrada) {
  if (!registo(entrada)) return undefined;
  const camara = normalizarPontos(TRILHOS.camara, entrada.camara);
  const objeto = normalizarPontos(TRILHOS.objeto, entrada.objeto);
  const fixarCamara = entrada.fixarCamara === true;
  const fixarObjeto = entrada.fixarObjeto === true;
  const intervaloCamara = camara.length >= 2 && normalizarIntervalo(entrada.intervaloCamara, 1);
  const intervaloObjeto = objeto.length >= 2 && normalizarIntervalo(entrada.intervaloObjeto, 1);
  if (!camara.length && !objeto.length && !fixarCamara && !fixarObjeto) return undefined;
  return {
    camara, objeto, fixarCamara, fixarObjeto,
    ...(intervaloCamara && { intervaloCamara }),
    ...(intervaloObjeto && { intervaloObjeto }),
    ...(fixarCamara && { instanteCamara: tempo(entrada.instanteCamara) }),
    ...(fixarObjeto && { instanteObjeto: tempo(entrada.instanteObjeto) }),
  };
}
