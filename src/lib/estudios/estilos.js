import { normalizarAnimacao } from './movimento.js';

/** Escolhas comuns aos seis estúdios. Uma cena antiga continua sem estilo. */
export const ESTILO_BASE = {
  fundo: 'original', tom: '#32b5ce', intensidade: 65, velocidade: 100,
  movimento: 'original', forca: 55, cor: 'original',
  titulo: '', autor: '', legenda: 'nenhuma', posicao: 'esquerda', tamanho: 100, corTexto: '#ffffff',
  transicao: 'nenhuma', duracao: 10,
};

const opcoes = lista => Object.entries(lista).map(([valor, rotulo]) => ({ valor, rotulo }));
export const FUNDOS = opcoes({ original: 'Sem efeito', aurora: 'Aurora', luzes: 'Luzes desfocadas', grelha: 'Grelha técnica', raios: 'Raios de luz', estrelas: 'Poeira estelar' });
export const MOVIMENTOS = opcoes({ original: 'Do estúdio', aproximar: 'Aproximação', afastar: 'Afastamento', balanco: 'Travelling lateral', pulsar: 'Vaivém' });
export const CORES = opcoes({ original: 'Natural', cinema: 'Cinema', quente: 'Quente', frio: 'Frio', mono: 'Preto e branco' });
export const LEGENDAS = opcoes({ nenhuma: 'Sem texto', faixa: 'Faixa contínua', entrada: 'Título de abertura', creditos: 'Créditos finais' });
export const POSICOES = opcoes({ esquerda: 'Esquerda', centro: 'Centro', direita: 'Direita' });
export const TRANSICOES = opcoes({ nenhuma: 'Sem transição', preto: 'Para preto', branco: 'Para branco', cortina: 'Cortina' });

function estilo(valor, rotulo, descricao, amostra, ajustes) {
  const visuais = { ...ESTILO_BASE };
  delete visuais.titulo;
  delete visuais.autor;
  return { valor, rotulo, descricao, amostra, opcoes: { ...visuais, ...ajustes } };
}

export const ESTILOS = [
  estilo('original', 'Original', 'Luz e movimento do estúdio', 'linear-gradient(135deg,#faf9f5,#b9b6ae)', {}),
  estilo('polar', 'Polar', 'Aurora e movimento lateral', 'linear-gradient(125deg,#092940,#19bea8,#9675ff)', {
    fundo: 'aurora', tom: '#21d6b4', movimento: 'balanco', cor: 'frio', legenda: 'faixa', transicao: 'preto',
  }),
  estilo('dourado', 'Hora dourada', 'Luzes quentes e aproximação', 'radial-gradient(circle at 65% 30%,#fff5b3,#f3ae63 30%,#693344)', {
    fundo: 'luzes', tom: '#ffb856', movimento: 'aproximar', cor: 'quente', legenda: 'entrada', transicao: 'branco', velocidade: 75,
  }),
  estilo('tecnico', 'Projeto', 'Grelha e identificação do trabalho', 'repeating-linear-gradient(90deg,#468bb9 0 1px,transparent 1px 9px),repeating-linear-gradient(#468bb9 0 1px,#143750 1px 9px)', {
    fundo: 'grelha', tom: '#59beff', movimento: 'afastar', intensidade: 50, legenda: 'faixa', transicao: 'cortina', forca: 35,
  }),
  estilo('palco', 'Estreia', 'Feixes de luz e contraste de cinema', 'linear-gradient(115deg,#231525,#d33765,#ffdbb5,#75253b)', {
    fundo: 'raios', tom: '#ff756b', movimento: 'pulsar', cor: 'cinema', legenda: 'entrada', transicao: 'preto', posicao: 'centro',
  }),
  estilo('cosmos', 'Cosmos', 'Partículas, tons frios e créditos', 'radial-gradient(ellipse at 30% 110%,#dabfff,#785ad7,#11173a)', {
    fundo: 'estrelas', tom: '#ad99ff', movimento: 'aproximar', cor: 'frio', legenda: 'creditos', transicao: 'preto', intensidade: 85, posicao: 'centro',
  }),
];

const escolhas = { fundo: FUNDOS, movimento: MOVIMENTOS, cor: CORES, legenda: LEGENDAS, posicao: POSICOES, transicao: TRANSICOES };
const limites = { intensidade: [0, 100], velocidade: [25, 200], forca: [0, 100], tamanho: [60, 140], duracao: [5, 30] };

export function normalizarEstilo(valor) {
  if (!valor || typeof valor !== 'object') return undefined;
  const e = { ...ESTILO_BASE };
  const animacao = normalizarAnimacao(valor.animacao);
  if (animacao) e.animacao = animacao;
  if (valor.dancar === true) e.dancar = true;
  for (const [k, lista] of Object.entries(escolhas)) {
    if (lista.some(o => o.valor === valor[k])) e[k] = valor[k];
  }
  for (const [k, [min, max]] of Object.entries(limites)) {
    if (Number.isFinite(valor[k])) e[k] = Math.min(max, Math.max(min, Math.round(valor[k])));
  }
  for (const k of ['tom', 'corTexto']) {
    if (typeof valor[k] === 'string' && /^#[0-9a-f]{6}$/i.test(valor[k])) e[k] = valor[k];
  }
  if (typeof valor.titulo === 'string') e.titulo = valor.titulo.slice(0, 60);
  if (typeof valor.autor === 'string') e.autor = valor.autor.slice(0, 42);
  return Object.keys(e).some(k => e[k] !== ESTILO_BASE[k]) ? e : undefined;
}

/** Deslocamentos como fração da largura do enquadramento e da distância ao modelo. */
export function deslocamentoCamara({ movimento, forca }, t) {
  const f = forca / 100;
  const s = t * t * (3 - 2 * t);
  switch (movimento) {
    case 'aproximar': return [0, f * (0.12 - 0.21 * s)];
    case 'afastar': return [0, f * (0.21 * s - 0.09)];
    case 'balanco': return [f * 0.075 * (1 - 2 * s), f * 0.04];
    case 'pulsar': return [0, f * 0.08 * Math.cos(2 * Math.PI * t)];
    default: return [0, 0];
  }
}

export function visibilidadeTexto(legenda, t) {
  const suave = v => {
    const x = Math.max(0, Math.min(1, v));
    return x * x * (3 - 2 * x);
  };
  if (legenda === 'entrada') return 1 - suave((t - 0.29) / 0.1);
  if (legenda === 'creditos') return suave((t - 0.61) / 0.1);
  return legenda === 'faixa' ? 1 : 0;
}
