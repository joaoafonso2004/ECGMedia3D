/**
 * Pontos de partida do criador de vídeo: movimentos prontos para um objeto ou
 * para a câmara, e cenas inteiras. São só valores nos mesmos campos que a
 * pessoa pode mudar à mão, por isso depois de escolher um pode continuar-se
 * a partir dele. Testes em tests/cena_video.test.mjs.
 */

import {
  CAMARA_INICIAL, LIMITES, SEM_MOVIMENTO, itemDaCena, normalizarAmbiente, normalizarCamara, normalizarObjeto, novoObjeto,
  proximoId, tamanhoDoModelo,
} from './cenaVideo.js';
import { aspetoDe } from './criadorVideo.js';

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

const tituloDe = modelo => (modelo?.nome || 'O teu título').slice(0, 24);
const entradaDoTexto = { pontos: [{ t: 0.6, escala: 0 }, { t: 1.4, escala: 0.8, transicao: 'mola' }] };

// de({ principal, varios, d, k }): d é a duração; k é a medida do vídeo (1 ou menos, num vídeo vertical, que é mais estreito)
export const CENAS_PRONTAS = [
  {
    valor: 'produto', rotulo: 'Anúncio', ajuda: 'O modelo num pódio, com o nome por cima e um chão de espelho.', duracao: 6,
    de: ({ principal, d, k }) => ({
      ambiente: { cor: '#0d1b24', cor2: '#2a8f9b', luz: 'dramatica', chao: 'espelho' },
      camara: { altura: 8, pontos: [{ t: 0, distancia: 1.9, angulo: -35 }, { t: d * 0.7, distancia: 1.1, angulo: 0, transicao: 'travar' }] },
      objetos: [
        { ...soModelo(principal), escala: 0.75, assente: true, y: -2.24 * k, movimentos: [{ tipo: 'rodar', velocidade: 0.6 }] },
        { tipo: 'forma', forma: 'podio', nome: 'Pódio', escala: 0.9, assente: true, y: -3 * k, aspeto: { material: 'metal', cor: '#c9c5bb' } },
        { tipo: 'texto', texto: tituloDe(principal), nome: 'Título', y: 3.5 * k, ...entradaDoTexto },
      ],
    }),
  },
  {
    valor: 'planetas', rotulo: 'Sistema solar', ajuda: 'Um modelo ao centro e os outros à volta, cada um com a sua órbita.', duracao: 10,
    de: ({ principal, varios, k }) => ({
      ambiente: { cor: '#05060f', cor2: '#1a1440', luz: 'fria', particulas: 'estrelas' },
      camara: { altura: 24, distancia: 1.35, movimentos: [{ tipo: 'rodar', velocidade: 0.5 }] },
      objetos: [
        { ...soModelo(principal), escala: 0.6, movimentos: [{ tipo: 'rodar', velocidade: 0.5 }] },
        ...varios(6).slice(1).map((m, i) => ({
          ...m, escala: 0.26, movimentos: [{ tipo: 'orbitar', forca: (1.1 + i * 0.5) * k, velocidade: 1.5 - i * 0.22 }, { tipo: 'rodar', velocidade: 1.5 }],
        })),
      ],
    }),
  },
  {
    valor: 'desfile', rotulo: 'Desfile', ajuda: 'Vários modelos em fila e a câmara a passar por eles.', duracao: 10,
    de: ({ varios, d, k }) => {
      const fila = varios(5);
      const largura = (fila.length - 1) * 6 * k;
      return {
        ambiente: { cor: '#f6f5f2', cor2: '#d9d4c7', luz: 'estudio', chao: 'sombra' },
        camara: { altura: 6, pontos: [{ t: 0.3, x: -largura / 2 }, { t: d - 0.5, x: largura / 2 }] },
        objetos: fila.map((m, i) => ({ ...m, escala: 0.8, assente: true, y: -3 * k, x: i * 6 * k - largura / 2, movimentos: [{ tipo: 'rodar', velocidade: 0.8 }] })),
      };
    },
  },
  {
    valor: 'danca', rotulo: 'Dança', ajuda: 'Cinco cópias do modelo a saltar em onda, com confetes.', duracao: 8,
    de: ({ principal, k }) => ({
      ambiente: { cor: '#1b0b2e', cor2: '#b3246b', luz: 'neon', chao: 'espelho', particulas: 'confetes' },
      camara: { altura: 9, distancia: 1.35, movimentos: [{ tipo: 'balancar' }] },
      objetos: Array.from({ length: 5 }, (_, i) => ({
        ...soModelo(principal), escala: 0.42, assente: true, x: (i - 2) * 2.9 * k, y: -3 * k, z: -Math.abs(i - 2) * 1.2,
        movimentos: [{ tipo: 'rodar', velocidade: 1 }], formulas: { y: `2.4*abs(sin(3*t - ${i * 0.6}))` },
      })),
    }),
  },
  {
    valor: 'impacto', rotulo: 'Título com impacto', ajuda: 'O título cai, a câmara treme e o modelo abre-se em peças.', duracao: 6,
    de: ({ principal, k }) => ({
      ambiente: { cor: '#120a08', cor2: '#7a2a12', luz: 'quente', particulas: 'faiscas' },
      camara: { movimentos: [{ tipo: 'tremer', forca: 4, velocidade: 3, inicio: 0.7, fim: 1.2 }] },
      objetos: [
        { tipo: 'texto', texto: tituloDe(principal).toUpperCase(), nome: 'Título', escala: tituloDe(principal).length > 9 ? 0.95 : 1.2, grossura: 0.6, aspeto: { material: 'metal', cor: '#f2b134' },
          pontos: [{ t: 0, y: 9, rx: -60 }, { t: 1.1, y: -3 * k, rx: 0, transicao: 'ressalto' }] },
        { ...soModelo(principal), escala: 0.75, y: k, movimentos: [{ tipo: 'rodar', velocidade: 0.7 }, { tipo: 'explodir', velocidade: 1.2, inicio: 1.6 }] },
      ],
    }),
  },
];

/**
 * Troca o que está na cena por uma cena pronta, feita com os modelos da pessoa.
 * `biblioteca`: [{ id, nome }]. O formato, o ficheiro e a qualidade ficam como estavam.
 * Sem nenhum modelo para usar, a cena fica igual.
 */
export function comCenaPronta(cena, valor, { selecao, biblioteca = [] } = {}) {
  const pronta = CENAS_PRONTAS.find(c => c.valor === valor);
  const principal = modeloPrincipal(cena, selecao) ?? elenco(null, cena, biblioteca, 1)[0];
  if (!pronta || !principal?.fonte) return cena;
  const d = Math.max(cena.duracao, pronta.duracao);
  const lado = tamanhoDoModelo(aspetoDe(cena.formato));
  const { ambiente, camara, objetos } = pronta.de({
    principal, d, k: lado / tamanhoDoModelo(1), varios: n => elenco(principal, cena, biblioteca, n),
  });
  const novos = [];
  for (const o of objetos.slice(0, LIMITES.objetos)) {
    novos.push(normalizarObjeto(o, novoObjeto({ tipo: o.tipo }, proximoId(novos))));
  }
  return {
    ...cena,
    duracao: d,
    ambiente: normalizarAmbiente({ intensidade: 1, chao: 'nenhum', alturaChao: -lado / 2, particulas: 'nenhumas', ...ambiente }, cena.ambiente),
    camara: normalizarCamara(camara, CAMARA_INICIAL),
    objetos: novos,
  };
}
