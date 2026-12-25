/**
 * Pontos de partida do criador de vídeo: movimentos prontos para um objeto ou
 * para a câmara (só valores nos mesmos campos que a pessoa pode mudar à mão),
 * e as cenas prontas (os estúdios do Blender). Testes em tests/cena_video.test.mjs.
 */

import {
  ALTURA_CENA, CAMARA_INICIAL, CENA_INICIAL, LIMITES, SEM_MOVIMENTO, estadoDaCamara, estadoDoObjeto,
  itemDaCena, normalizarCamara, normalizarEstudio, normalizarObjeto, novoObjeto, proximoId,
} from './cenaVideo.js';
import { ESTUDIO_INICIAL, estudioDisponivel } from './estudios/lista.js';

/* ─── Movimentos de um objeto ──────────────────────────────────── */
// de(o, d): o é o objeto parado (os pontos partem da posição e do tamanho dele) e d a duração do vídeo

export const MOVIMENTOS_PRONTOS = [
  { valor: 'rotacao', rotulo: 'Rotação', ajuda: 'Roda no mesmo sítio.',
    de: () => ({ movimentos: [{ tipo: 'rodar' }] }) },
  { valor: 'zoom', rotulo: 'Entrada com zoom', ajuda: 'Vem de longe e dá uma volta.',
    de: (o, d) => ({ pontos: [{ t: 0, z: -90, escala: o.escala * 0.3 }, { t: d * 0.4, z: o.z, escala: o.escala }, { t: d, ry: o.ry + 360 }] }) },
  { valor: 'flutuar', rotulo: 'Flutuar', ajuda: 'Sobe e desce enquanto roda devagar.',
    de: () => ({ movimentos: [{ tipo: 'flutuar' }, { tipo: 'rodar', velocidade: 0.4 }] }) },
  { valor: 'pirueta', rotulo: 'Saltar com pirueta', ajuda: 'Dá uma volta em cada salto.',
    de: () => ({ movimentos: [{ tipo: 'saltar' }, { tipo: 'rodar', velocidade: 3.2 }] }) },
  { valor: 'queda', rotulo: 'Cair do céu', ajuda: 'Cai, ressalta e fica.',
    de: (o, d) => ({ pontos: [{ t: 0, y: 9, rz: o.rz - 30 }, { t: Math.min(1.6, d * 0.5), y: o.y, rz: o.rz, transicao: 'ressalto' }] }) },
  { valor: 'pecas', rotulo: 'Abrir em peças', ajuda: 'As peças separam-se e voltam a juntar-se.',
    de: () => ({ movimentos: [{ tipo: 'explodir' }, { tipo: 'rodar', velocidade: 0.4 }] }) },
  { valor: 'helice', rotulo: 'Subir em hélice', ajuda: 'Sobe às voltas, com uma fórmula.',
    de: () => ({ formulas: { x: '3*sin(2.5*t)', z: '3*cos(2.5*t)', y: '7*p - 3.5' }, movimentos: [{ tipo: 'rodar', velocidade: 1.6 }] }) },
  { valor: 'oito', rotulo: 'Desenhar um oito', ajuda: 'Segue o desenho de um 8, com uma fórmula.',
    de: () => ({ formulas: { x: '3*sin(1.5*t)', y: '1.8*sin(3*t)', rz: '-18*cos(1.5*t)' } }) },
  { valor: 'passagem', rotulo: 'Atravessar o ecrã', ajuda: 'Entra por um lado e sai pelo outro.',
    de: (o, d) => ({ pontos: [{ t: 0, x: -14 }, { t: d, x: 14, ry: o.ry + 360, transicao: 'linear' }] }) },
  { valor: 'mergulho', rotulo: 'Vir contra a câmara', ajuda: 'Aproxima-se até passar por nós.',
    de: (o, d) => ({ pontos: [{ t: 0, z: -80 }, { t: d, z: 14, rz: o.rz + 180, transicao: 'acelerar' }] }) },
  { valor: 'pulsar', rotulo: 'Pulsar', ajuda: 'Aumenta e diminui, como um coração.',
    de: () => ({ movimentos: [{ tipo: 'pulsar', velocidade: 2 }] }) },
  { valor: 'ficheiro', rotulo: 'Animação do ficheiro', ajuda: 'A que vem dentro do modelo, se ele trouxer uma.', soModelos: true,
    de: () => ({ clipe: 0 }) },
  { valor: 'parado', rotulo: 'Parado', ajuda: 'Não mexe.',
    de: () => ({}) },
];

export const MOVIMENTOS_PRONTOS_CAMARA = [
  { valor: 'parada', rotulo: 'Parada', ajuda: 'A câmara não mexe.',
    de: () => ({}) },
  { valor: 'volta', rotulo: 'Volta completa', ajuda: 'Dá uma volta à cena durante o vídeo.',
    de: (c, d) => ({ movimentos: [{ tipo: 'rodar', velocidade: 12 / d }] }) },
  { valor: 'aproximar', rotulo: 'Aproximação', ajuda: 'Começa longe e chega-se à frente.',
    de: (c, d) => ({ pontos: [{ t: 0, distancia: c.distancia * 2.2 }, { t: d * 0.8, distancia: c.distancia * 0.85 }] }) },
  { valor: 'grua', rotulo: 'Grua', ajuda: 'Começa por cima e desce.',
    de: (c, d) => ({ pontos: [{ t: 0, altura: 78, distancia: c.distancia * 1.5 }, { t: d * 0.7, altura: c.altura, distancia: c.distancia }] }) },
  { valor: 'passeio', rotulo: 'Passeio', ajuda: 'Anda de um lado para o outro e sobe um pouco.',
    de: () => ({ movimentos: [{ tipo: 'balancar' }, { tipo: 'flutuar', velocidade: 0.7, forca: 0.6 }] }) },
  { valor: 'mao', rotulo: 'Câmara na mão', ajuda: 'Treme um pouco, como num vídeo de telemóvel.',
    de: () => ({ movimentos: [{ tipo: 'tremer' }] }) },
];

/** Põe um movimento pronto num objeto ou na câmara, no lugar do movimento que lá estava */
export function comMovimentoPronto(item, valor, duracao) {
  const daCamara = !('tipo' in item);
  const pronto = (daCamara ? MOVIMENTOS_PRONTOS_CAMARA : MOVIMENTOS_PRONTOS).find(m => m.valor === valor);
  if (!pronto) return item;
  const { intervaloPontos, seguintes, ...resto } = item;
  const parado = { ...resto, ...SEM_MOVIMENTO, ...(item.tipo === 'modelo' ? { clipe: -1 } : {}) };
  const normalizar = daCamara ? normalizarCamara : normalizarObjeto;
  return normalizar(pronto.de(parado, duracao), parado);
}

/* ─── Cenas inteiras ───────────────────────────────────────────── */

/** O modelo com que se está a trabalhar: o escolhido, ou o primeiro que houver */
function modeloPrincipal(cena, selecao) {
  const atual = itemDaCena(cena, selecao);
  return atual?.tipo === 'modelo' ? atual : cena.objetos.find(o => o.tipo === 'modelo') ?? null;
}

// O palco tem a sua própria escala. Os desvios da cena livre passam a frações do enquadramento.
const percentagem = n => 100 * n / ALTURA_CENA;
const ajustarCamara = v => ({
  azimute: v.angulo, elevacao: v.altura - CAMARA_INICIAL.altura, zoom: 100 / v.distancia,
  x: percentagem(v.x), y: percentagem(v.y),
});
const ajustarModelo = v => ({
  rotacaoX: v.rx, rotacaoY: v.ry, rotacaoZ: v.rz, escala: 100 * v.escala,
  x: percentagem(v.x), y: percentagem(v.y), z: percentagem(v.z),
});

function pontosParaEstudio(item, cena, estado, adaptar) {
  const recorte = item.intervaloPontos;
  const dinamico = recorte || item.movimentos.length > 0 || Object.keys(item.formulas).length > 0;
  const converter = (segundos, transicao) => ({
    t: segundos / cena.duracao, ...adaptar(estado(item, segundos, cena)), ...(transicao && { transicao }),
  });
  if (!dinamico) {
    const poses = item.pontos.filter(p => p.t <= cena.duracao);
    if (item.pontos.some(p => p.t > cena.duracao)) poses.push({ t: cena.duracao, transicao: 'suave' });
    if (poses.length) return poses.map(p => converter(p.t, p.transicao));
    const pose = converter(0);
    return Object.entries(pose).some(([campo, valor]) => valor !== (['zoom', 'escala'].includes(campo) ? 100 : 0)) ? [pose] : [];
  }

  const instantes = new Set([0, cena.duracao]);
  for (const p of item.pontos) if (p.t < cena.duracao) instantes.add(p.t);
  if (recorte) {
    instantes.add(Math.min(cena.duracao, recorte.inicio));
    instantes.add(Math.min(cena.duracao, recorte.fim));
  }
  for (const m of item.movimentos) {
    if (m.inicio < cena.duracao) {
      instantes.add(m.inicio);
      if (m.inicio > 0) instantes.add(Math.max(0, m.inicio - 0.001));
    }
    if (m.fim != null && m.fim < cena.duracao) instantes.add(m.fim);
  }
  const fixos = new Set([...instantes].map(t => t / cena.duracao));
  for (let i = 1; i < 80; i++) instantes.add(cena.duracao * i / 80);
  const pontos = [...instantes].sort((a, b) => a - b).map(t => converter(t, 'linear'));
  const campos = Object.keys(adaptar(estado(item, 0, cena)));
  // Retira amostras redundantes quando o movimento já é linear entre dois pontos.
  const simples = pontos.reduce((lista, seguinte) => {
    while (lista.length >= 2 && !fixos.has(lista.at(-1).t)) {
      const a = lista.at(-2);
      const b = lista.at(-1);
      const k = (b.t - a.t) / (seguinte.t - a.t);
      if (!campos.every(c => Math.abs(b[c] - (a[c] + (seguinte[c] - a[c]) * k)) < 0.02)) break;
      lista.pop();
    }
    lista.push(seguinte);
    return lista;
  }, []);
  const mesmaPose = (a, b) => campos.every(c => Math.abs(a[c] - b[c]) < 0.00001);
  while (simples.length > 2 && mesmaPose(simples[0], simples[1])) simples.shift();
  while (simples.length > 2 && mesmaPose(simples.at(-2), simples.at(-1))) simples.pop();
  return simples.length === 2 && mesmaPose(simples[0], simples[1]) ? [simples[0]] : simples;
}

// As cenas prontas são os estúdios do Blender (estudios/), desenhados no browser com o modelo da pessoa.
// O vídeo é a animação do Blender (150 imagens, 5 s a 30 por segundo), esticada pela duração escolhida.
export const CENAS_PRONTAS = [
  { valor: 'claro', rotulo: 'Estúdio claro', ajuda: 'Fundo branco infinito e um pódio, com luz suave de estúdio.', duracao: 5 },
  { valor: 'escuro', rotulo: 'Vidro escuro', ajuda: 'O modelo flutua sobre um chão negro e polido, entre duas barras de luz.', duracao: 5 },
  { valor: 'betao', rotulo: 'Betão e luz', ajuda: 'Arquitetura de betão, sol rasante e reflexos de água.', duracao: 5 },
  { valor: 'cor', rotulo: 'Cor', ajuda: 'Editorial a uma só cor, com plintos e um arco, e a cor do papel à escolha.', duracao: 5 },
  { valor: 'foco', rotulo: 'Foco', ajuda: 'Palco negro em que um projetor se acende sobre o modelo.', duracao: 5 },
  { valor: 'post', rotulo: 'Sai do post', ajuda: 'O modelo rompe o ecrã de um post de rede social e salta cá para fora.', duracao: 5 },
].filter(c => estudioDisponivel(c.valor));

/**
 * Põe a cena num estúdio pronto, com o modelo escolhido (ou o primeiro que houver na cena ou na biblioteca).
 * O primeiro modelo é o que aparece no estúdio. Os outros objetos continuam na cena livre.
 * Sem nenhum modelo para usar, a cena fica igual.
 */
export function comCenaPronta(cena, valor, { selecao, biblioteca = [], som } = {}) {
  const pronta = CENAS_PRONTAS.find(c => c.valor === valor);
  if (!pronta || valor === cena.estudio?.id) return cena;
  const primeiro = biblioteca[0];
  const principal = modeloPrincipal(cena, selecao) ?? (primeiro && cena.objetos.length < LIMITES.objetos
    ? novoObjeto({ tipo: 'modelo', fonte: { origem: 'biblioteca', id: primeiro.id }, nome: primeiro.nome }, proximoId(cena.objetos))
    : null);
  if (!principal?.fonte) return cena;
  const { luzEstudio, ...livre } = cena;
  const ativa = { duracao: cena.duracao, ciclo: cena.ciclo, som };
  const estilo = cena.estudio?.estilo ?? (!cena.estudio ? {
    animacao: {
      camara: pontosParaEstudio(cena.camara, ativa, estadoDaCamara, ajustarCamara),
      objeto: pontosParaEstudio(principal, ativa, estadoDoObjeto, ajustarModelo),
    },
  } : undefined);
  return {
    ...livre,
    estudio: normalizarEstudio({
      ...cena.estudio,
      id: valor,
      estilo,
      luz: cena.estudio?.luz ?? (luzEstudio?.id === valor ? luzEstudio.luz : undefined),
    }),
    objetos: [principal, ...cena.objetos.filter(o => o.id !== principal.id)],
  };
}

/** A cena com que se começa o vídeo de um trabalho: o modelo dele, no estúdio da capa */
export function cenaDoTrabalho({ id_media_items: id, titulo, estudio }) {
  const modelo = novoObjeto({ tipo: 'modelo', fonte: { origem: 'biblioteca', id }, nome: titulo ?? '' });
  return comCenaPronta({ ...CENA_INICIAL, objetos: [modelo] }, estudioDisponivel(estudio) ? estudio : ESTUDIO_INICIAL);
}

/** Volta à cena livre, com o modelo que estava no estúdio */
export function semCenaPronta(cena) {
  if (!cena.estudio) return cena;
  const { id, luz } = cena.estudio;
  return { ...cena, estudio: null, ...(luz && { luzEstudio: { id, luz } }) };
}
