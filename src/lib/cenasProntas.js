/**
 * Pontos de partida do criador de vídeo: movimentos prontos para um objeto ou
 * para a câmara (só valores nos mesmos campos que a pessoa pode mudar à mão),
 * e as cenas prontas (os estúdios do Blender). Testes em tests/cena_video.test.mjs.
 */

import { SEM_MOVIMENTO, itemDaCena, normalizarCamara, normalizarEstudio, normalizarObjeto, novoObjeto } from './cenaVideo.js';
import { estudioDisponivel } from './estudios/lista.js';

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
  const parado = { ...item, ...SEM_MOVIMENTO, ...(item.tipo === 'modelo' ? { clipe: -1 } : {}) };
  const normalizar = daCamara ? normalizarCamara : normalizarObjeto;
  return normalizar(pronto.de(parado, duracao), parado);
}

/* ─── Cenas inteiras ───────────────────────────────────────────── */

/** O modelo com que se está a trabalhar: o escolhido, ou o primeiro que houver */
function modeloPrincipal(cena, selecao) {
  const atual = itemDaCena(cena, selecao);
  return atual?.tipo === 'modelo' ? atual : cena.objetos.find(o => o.tipo === 'modelo') ?? null;
}

const soModelo = ({ fonte, nome }) => ({ tipo: 'modelo', fonte, nome });

/** Até `quantos` modelos: o principal, os outros da cena, e depois os da biblioteca (sem repetir) */
function elenco(principal, cena, biblioteca, quantos) {
  const daBiblioteca = biblioteca.map(m => ({ fonte: { origem: 'biblioteca', id: m.id }, nome: m.nome }));
  const vistos = new Set();
  return [principal, ...cena.objetos.filter(o => o.tipo === 'modelo'), ...daBiblioteca].filter(m => {
    const chave = JSON.stringify(m?.fonte);
    if (!m?.fonte || vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  }).slice(0, quantos).map(soModelo);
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
 * `biblioteca`: [{ id, nome }]. Só o modelo fica; o formato, o ficheiro e a qualidade ficam como estavam.
 * Sem nenhum modelo para usar, a cena fica igual.
 */
export function comCenaPronta(cena, valor, { selecao, biblioteca = [] } = {}) {
  const pronta = CENAS_PRONTAS.find(c => c.valor === valor);
  const principal = modeloPrincipal(cena, selecao) ?? elenco(null, cena, biblioteca, 1)[0];
  if (!pronta || !principal?.fonte) return cena;
  const { luzEstudio, ...livre } = cena;
  return {
    ...livre,
    duracao: pronta.duracao,
    estudio: normalizarEstudio({
      ...cena.estudio,
      id: valor,
      luz: cena.estudio?.id === valor ? cena.estudio.luz : luzEstudio?.id === valor ? luzEstudio.luz : undefined,
    }),
    objetos: [normalizarObjeto(soModelo(principal), novoObjeto({ tipo: 'modelo' }, 'o1'))],
  };
}

/** Volta à cena livre, com o modelo que estava no estúdio */
export function semCenaPronta(cena) {
  if (!cena.estudio) return cena;
  const { id, luz } = cena.estudio;
  return { ...cena, estudio: null, ...(luz && { luzEstudio: { id, luz } }) };
}
