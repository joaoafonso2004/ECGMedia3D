/**
 * A cena do criador de vídeo (/painel/criador): os objetos, a câmara, o
 * ambiente e onde está cada coisa em cada instante. Só contas e regras, sem
 * browser nem three.js, por isso os testes correm em Node
 * (tests/cena_video.test.mjs).
 *
 * O movimento de um objeto (ou da câmara) junta três camadas, e cada uma
 * pode estar vazia:
 *   1. pontos     — onde está em certos instantes; entre dois pontos, passa de um ao outro;
 *   2. movimentos — os que se repetem (rodar, flutuar, orbitar…), tantos quantos se quiser;
 *   3. fórmulas   — contas com o tempo, para qualquer caminho que não exista feito.
 *
 * Numa cena pronta (`estudio`), o vídeo é um dos estúdios do Blender com o
 * primeiro modelo da cena: a câmara, a luz e o movimento são do estúdio.
 *
 * Tudo o que vem de fora (um ficheiro de cena, o assistente) passa pelas
 * funções "normalizar", que só deixam entrar o que existe e dentro dos limites.
 */

import { FICHEIROS, FORMATOS, FPS_POSSIVEIS, RESOLUCOES, aspetoDe } from './criadorVideo.js';
import { MAX_FORMULA, calcular, erroDaFormula } from './formula.js';
import { CORES_DO_PAPEL, estudioDisponivel } from './estudios/lista.js';
import { normalizarEstilo } from './estudios/estilos.js';
import { ajustarFaixaDoEstudio, marcarPonto as marcarPontoDoEstudio } from './estudios/movimento.js';
import { progressoDaTransicao } from './estudios/transicoes.js';
import { normalizarSeguintes } from './sequenciaAnimacao.js';
import { ajustarFaixaDosPontos, instanteNoIntervalo, normalizarIntervalo } from './intervaloAnimacao.js';

/* ─── Medidas da cena ──────────────────────────────────────────── */

export const ALTURA_CENA = 10; // à distância normal, o vídeo mostra 10 unidades de altura: de -5 (em baixo) a 5 (em cima)
export const FOV = 35;         // da câmara, em graus, na vertical
export const DISTANCIA = ALTURA_CENA / 2 / Math.tan((FOV * Math.PI) / 360);
const OCUPA = 0.6;             // no tamanho 1, um modelo ocupa 60% do lado mais curto do vídeo

/** O lado maior de um modelo no tamanho 1, em unidades da cena, para esta forma de vídeo (largura / altura) */
export const tamanhoDoModelo = aspeto => OCUPA * ALTURA_CENA * Math.min(1, aspeto > 0 ? aspeto : 1);

/** Quantas unidades anda um objeto por cada píxel arrastado na pré-visualização */
export const unidadesPorPixel = (alturaPx, distancia = 1) => (alturaPx > 0 ? (ALTURA_CENA * distancia) / alturaPx : 0);

/* ─── O que se pode mudar ──────────────────────────────────────── */

export const LIMITES = {
  duracao: { min: 1, max: 60 }, // segundos
  objetos: 12,
  pontos: 40,                   // por objeto
  movimentos: 8,                // por objeto
  titulo: 80,
  texto: 60,
  velocidade: { min: 0, max: 10 },
  forca: { min: 0, max: 10 },
  intensidade: { min: 0, max: 3 },
  grossura: { min: 0.02, max: 2 },
};

/**
 * Os valores de um objeto que se podem animar; os ângulos são em graus.
 * min/max: até onde se aceita; uso: o intervalo do deslizador no painel;
 * vezes: as fórmulas multiplicam este valor (nos outros, somam-se).
 */
export const CANAIS = {
  x: { rotulo: 'Para os lados', min: -40, max: 40, uso: [-10, 10], passo: 0.1, base: 0 },
  y: { rotulo: 'Altura', min: -40, max: 40, uso: [-6, 6], passo: 0.1, base: 0 },
  z: { rotulo: 'Longe / perto', min: -120, max: 14, uso: [-30, 12], passo: 0.1, base: 0 },
  rx: { rotulo: 'Inclinar', min: -7200, max: 7200, uso: [-180, 180], passo: 1, base: 0, unidade: '°' },
  ry: { rotulo: 'Virar', min: -7200, max: 7200, uso: [-360, 360], passo: 1, base: 0, unidade: '°' },
  rz: { rotulo: 'Tombar', min: -7200, max: 7200, uso: [-180, 180], passo: 1, base: 0, unidade: '°' },
  escala: { rotulo: 'Tamanho', min: 0, max: 20, uso: [0, 4], passo: 0.05, base: 1, unidade: '×', vezes: true },
  opacidade: { rotulo: 'Opacidade', min: 0, max: 1, uso: [0, 1], passo: 0.05, base: 1, vezes: true },
  explodir: { rotulo: 'Separar peças', min: 0, max: 5, uso: [0, 2], passo: 0.05, base: 0 },
};

export const CANAIS_CAMARA = {
  angulo: { rotulo: 'À volta', min: -7200, max: 7200, uso: [-180, 180], passo: 1, base: 0, unidade: '°' },
  altura: { rotulo: 'De baixo / de cima', min: -85, max: 85, uso: [-60, 85], passo: 1, base: 4, unidade: '°' },
  distancia: { rotulo: 'Distância', min: 0.1, max: 6, uso: [0.2, 4], passo: 0.05, base: 1, unidade: '×', vezes: true },
  x: { rotulo: 'Apontar para os lados', min: -40, max: 40, uso: [-10, 10], passo: 0.1, base: 0 },
  y: { rotulo: 'Apontar para cima', min: -40, max: 40, uso: [-6, 6], passo: 0.1, base: 0 },
};

/** Como se chega a um ponto, vindo do anterior */
export const TRANSICOES = [
  { valor: 'suave', rotulo: 'Suave' },
  { valor: 'linear', rotulo: 'Sempre à mesma velocidade' },
  { valor: 'acelerar', rotulo: 'A acelerar' },
  { valor: 'travar', rotulo: 'A travar' },
  { valor: 'mola', rotulo: 'Com mola' },
  { valor: 'ressalto', rotulo: 'Com ressalto' },
  { valor: 'corte', rotulo: 'De repente' },
];

const EIXOS = { y: 'para cima e para baixo', x: 'para os lados', z: 'para a frente e para trás' };

/** Movimentos que se repetem; juntam-se uns aos outros. A força 1 e a velocidade 1 são as normais. */
export const MOVIMENTOS = [
  { tipo: 'rodar', rotulo: 'Rodar', ajuda: 'À velocidade 1, dá uma volta em 4 segundos.', semForca: true,
    eixos: { y: 'como um pião', x: 'para a frente', z: 'como um relógio' } },
  { tipo: 'flutuar', rotulo: 'Flutuar', ajuda: 'Vai e vem, devagar.', eixos: EIXOS },
  { tipo: 'saltar', rotulo: 'Saltar', ajuda: 'Salta e cai no mesmo sítio.' },
  { tipo: 'orbitar', rotulo: 'Andar à volta', ajuda: 'Faz um círculo à volta do sítio onde está.',
    eixos: { y: 'deitado, como um planeta', z: 'de frente, como uma roda' } },
  { tipo: 'balancar', rotulo: 'Balançar', ajuda: 'Inclina-se para um lado e para o outro.',
    eixos: { z: 'para os lados', y: 'a virar', x: 'para a frente e para trás' } },
  { tipo: 'pulsar', rotulo: 'Pulsar', ajuda: 'Aumenta e diminui.' },
  { tipo: 'tremer', rotulo: 'Tremer', ajuda: 'Treme, como num terramoto.' },
  { tipo: 'piscar', rotulo: 'Piscar', ajuda: 'Desaparece e aparece.' },
  { tipo: 'explodir', rotulo: 'Abrir em peças', ajuda: 'As peças afastam-se e voltam a juntar-se.' },
  { tipo: 'musica', rotulo: 'Dançar com a música', ajuda: 'Cresce e salta quando o som é mais forte. Precisa de uma música, em Vídeo.', semVelocidade: true },
];

export const MOVIMENTOS_CAMARA = [
  { tipo: 'rodar', rotulo: 'Dar a volta', ajuda: 'À velocidade 1, dá uma volta em 12 segundos.', semForca: true },
  { tipo: 'balancar', rotulo: 'Ir de um lado ao outro', ajuda: 'Vê a cena de um lado e do outro.' },
  { tipo: 'flutuar', rotulo: 'Subir e descer', ajuda: 'Vê a cena mais de cima e mais de baixo.' },
  { tipo: 'pulsar', rotulo: 'Aproximar e afastar', ajuda: 'Chega-se à frente e recua.' },
  { tipo: 'tremer', rotulo: 'Câmara na mão', ajuda: 'Treme um pouco, como se alguém a segurasse.' },
];

export const MATERIAIS = [
  { valor: 'original', rotulo: 'Original' },
  { valor: 'liso', rotulo: 'Cor lisa' },
  { valor: 'metal', rotulo: 'Metal' },
  { valor: 'vidro', rotulo: 'Vidro' },
  { valor: 'desenho', rotulo: 'Desenho animado' },
  { valor: 'arame', rotulo: 'Malha de arame' },
  { valor: 'raiox', rotulo: 'Raio-X' },
];

export const FORMAS = [
  { valor: 'cubo', rotulo: 'Cubo' },
  { valor: 'esfera', rotulo: 'Esfera' },
  { valor: 'cilindro', rotulo: 'Cilindro' },
  { valor: 'cone', rotulo: 'Cone' },
  { valor: 'anel', rotulo: 'Anel' },
  { valor: 'cristal', rotulo: 'Cristal' },
  { valor: 'podio', rotulo: 'Pódio' },
];

export const LETRAS = [
  { valor: 'simples', rotulo: 'Simples' },
  { valor: 'classica', rotulo: 'Clássica' },
];

export const LUZES = [
  { valor: 'estudio', rotulo: 'Estúdio' },
  { valor: 'quente', rotulo: 'Pôr do sol' },
  { valor: 'fria', rotulo: 'Noite fria' },
  { valor: 'dramatica', rotulo: 'Dramática' },
  { valor: 'neon', rotulo: 'Néon' },
];

export const CHAOS = [
  { valor: 'nenhum', rotulo: 'Sem chão' },
  { valor: 'sombra', rotulo: 'Sombra' },
  { valor: 'espelho', rotulo: 'Espelho' },
];

export const PARTICULAS = [
  { valor: 'nenhumas', rotulo: 'Nada' },
  { valor: 'estrelas', rotulo: 'Estrelas' },
  { valor: 'neve', rotulo: 'Neve' },
  { valor: 'confetes', rotulo: 'Confetes' },
  { valor: 'faiscas', rotulo: 'Faíscas' },
];

/** As músicas são tocadas pelo próprio site (components/criador-video/som.js), por isso não têm direitos de autor */
export const MUSICAS = [
  { valor: 'nenhuma', rotulo: 'Sem música' },
  { valor: 'batida', rotulo: 'Batida' },
  { valor: 'calma', rotulo: 'Calma' },
  { valor: 'epica', rotulo: 'Épica' },
  { valor: 'ficheiro', rotulo: 'Do meu computador' },
];

/* ─── Valores iniciais ─────────────────────────────────────────── */

const bases = canais => Object.fromEntries(Object.entries(canais).map(([c, d]) => [c, d.base]));
export const SEM_MOVIMENTO = { movimentos: [], pontos: [], formulas: {} };

export const CAMARA_INICIAL = { ...bases(CANAIS_CAMARA), ...SEM_MOVIMENTO };

export const CENA_INICIAL = {
  versao: 1,
  titulo: '',
  formato: '16:9',
  ficheiro: 'mp4',
  resolucao: 1080,
  fps: 30,
  duracao: 5,
  ciclo: false, // ciclo perfeito: os movimentos que se repetem acertam as voltas, para o fim ligar ao início
  musica: 'nenhuma',
  musicaInicio: 0,
  musicaFim: null,
  musicaRepete: true,
  volume: 0.8,
  ambiente: { cor: '#0b0904', cor2: null, luz: 'estudio', intensidade: 1, chao: 'nenhum', alturaChao: -3, particulas: 'nenhumas' },
  camara: CAMARA_INICIAL,
  objetos: [],
  estudio: null, // a cena pronta: { id, cor, nome, texto, luz?, clipe?, seguintes? }, ou null na cena livre
};

/** Um objeto novo, completo. `dados` traz pelo menos o tipo: 'modelo', 'texto' ou 'forma' */
export function novoObjeto(dados, id = 'o1') {
  const tipo = dados.tipo ?? 'modelo';
  return {
    id,
    tipo,
    nome: '',
    ...(tipo === 'modelo' ? { fonte: null, clipe: -1 } : {}), // clipe: a animação do ficheiro que toca (-1 = nenhuma); seguintes?: as que vêm depois (sequenciaAnimacao.js)
    ...(tipo === 'texto' ? { texto: 'Olá', letra: 'simples', grossura: 0.3 } : {}),
    ...(tipo === 'forma' ? { forma: 'cubo' } : {}),
    ...bases(CANAIS),
    assente: false, // a posição é a do centro do objeto; assente = a da base dele (para o pousar num chão)
    entra: 0,
    sai: null, // null = fica até ao fim
    aspeto: { material: tipo === 'modelo' ? 'original' : 'liso', cor: tipo === 'texto' ? '#ffffff' : '#2a8f9b' },
    ...SEM_MOVIMENTO,
    ...dados,
  };
}

export function proximoId(objetos) {
  const maior = objetos.reduce((n, o) => Math.max(n, Number(/^o(\d+)$/.exec(o.id)?.[1] ?? 0)), 0);
  return `o${maior + 1}`;
}

/* ─── Onde está cada coisa em cada instante ────────────────────── */

const VOLTA = Math.PI * 2;
const misturar = (a, b, k) => a + (b - a) * k;
const limitar = (n, { min, max }) => Math.min(max, Math.max(min, n));

export function intervaloDoMovimento(movimento, duracao) {
  return {
    inicio: Math.min(movimento.inicio, duracao),
    fim: Math.min(movimento.fim ?? duracao, duracao),
  };
}

export function mudarLimiteDoMovimento(movimento, lado, t, duracao) {
  const { inicio, fim } = intervaloDoMovimento(movimento, duracao);
  const margem = 0.05;
  if (lado === 'inicio') {
    const novo = limitar(t, { min: 0, max: Math.max(0, fim - margem) });
    return { ...movimento, inicio: novo };
  }
  if (inicio >= duracao - margem) return movimento;
  const novo = limitar(t, { min: inicio + margem, max: duracao });
  return { ...movimento, fim: novo === duracao ? null : novo };
}

export const VELOCIDADE_MAX_ESTICADA = 12000;

/** Altera a velocidade para percorrer a mesma parte do efeito no novo intervalo. */
export function redimensionarMovimento(movimento, lado, t, cena, daCamara, esticar) {
  const novo = mudarLimiteDoMovimento(movimento, lado, t, cena.duracao);
  const anterior = intervaloDoMovimento(movimento, cena.duracao);
  const atual = intervaloDoMovimento(novo, cena.duracao);
  if (anterior.inicio === atual.inicio && anterior.fim === atual.fim) return movimento;
  if (movimento.tipo === 'musica' || anterior.fim <= anterior.inicio) return novo;
  const frequencia = (daCamara ? FREQUENCIA_CAMARA : FREQUENCIA)[movimento.tipo];
  if (!frequencia) return novo;
  const velocidadeEfetiva = m => m.tipo === 'tremer' ? m.velocidade : frequenciaDoMovimento(m, frequencia, cena) / frequencia;
  const anteriorVelocidade = velocidadeEfetiva(movimento);
  if (!esticar && anteriorVelocidade === velocidadeEfetiva(novo)) return novo;
  const fator = esticar ? (anterior.fim - anterior.inicio) / (atual.fim - atual.inicio) : 1;
  const velocidade = Math.min(VELOCIDADE_MAX_ESTICADA, anteriorVelocidade * fator);
  return {
    ...novo, velocidade, esticado: true,
    ...(movimento.tipo === 'tremer' && { faseTremer: movimento.faseTremer ?? movimento.inicio * movimento.velocidade }),
  };
}

export function ajustarFaixaDoItem(item, base, lado, t, margem, duracao, esticar) {
  const { pontos, intervalo } = ajustarFaixaDosPontos(base.pontos, base.intervaloPontos, {
    lado, t, margem, limite: duracao, esticar, maxPontos: LIMITES.pontos,
    valores: instante => valoresDosPontos(base, canaisDe(base), instante),
  });
  return { ...item, pontos, intervaloPontos: intervalo ?? undefined };
}

/** Os valores no instante t só com os pontos (ou os valores fixos, se não houver pontos) */
export function valoresDosPontos(item, canais, t) {
  const nomes = Object.keys(canais);
  const de = origem => Object.fromEntries(nomes.map(c => [c, origem[c]]));
  const { pontos } = item;
  if (!pontos.length) return de(item);
  const i = pontos.findIndex(p => p.t > t);
  if (i === 0) return de(pontos[0]);
  if (i < 0) return de(pontos.at(-1));
  const a = pontos[i - 1];
  const b = pontos[i];
  const k = progressoDaTransicao(b.transicao, (t - a.t) / (b.t - a.t));
  return Object.fromEntries(nomes.map(c => [c, misturar(a[c], b[c], k)]));
}

/** Um tremor que não parece repetir-se, mas é sempre igual no mesmo instante (a gravação sai como a pré-visualização) */
const tremor = (t, semente) => (Math.sin(t * 37.7 + semente) + Math.sin(t * 61.3 + semente * 2.1) + Math.sin(t * 23.9 + semente * 3.7)) / 3;

/** Voltas por segundo de cada movimento, à velocidade 1 */
const FREQUENCIA = {
  rodar: 0.25, flutuar: 0.24, saltar: 0.8, orbitar: 0.2, balancar: 0.35, pulsar: 0.5, tremer: 1, piscar: 0.75, explodir: 0.2,
};
const FREQUENCIA_CAMARA = { rodar: 1 / 12, balancar: 0.12, flutuar: 0.12, pulsar: 0.15, tremer: 1 };

/**
 * O tempo de um movimento, ou null se ainda não começou:
 *   fase   — em radianos, para os que vão e vêm;
 *   voltas — quantas já deu (no fim do movimento, para);
 *   peso   — vai de 1 a 0 a seguir ao fim, para acabar sem um salto.
 */
function frequenciaDoMovimento(m, frequencia, { duracao, ciclo }) {
  const f = frequencia * m.velocidade;
  return ciclo && !m.esticado && f > 0 && m.inicio === 0 && m.fim === null
    ? Math.max(1, Math.round(f * duracao)) / duracao : f;
}

function ritmo(m, t, frequencia, cena) {
  if (t < m.inicio) return null;
  const f = frequenciaDoMovimento(m, frequencia, cena);
  const acabou = m.fim !== null && t > m.fim;
  return {
    fase: (t - m.inicio) * f * VOLTA * m.sentido,
    voltas: ((acabou ? m.fim : t) - m.inicio) * f * m.sentido,
    peso: acabou ? Math.max(0, 1 - (t - m.fim) / 0.3) : 1,
  };
}

const instanteDoTremor = (m, t) => m.faseTremer === undefined
  ? t * m.velocidade
  : m.faseTremer + (t - m.inicio) * m.velocidade;

function comFormulas(v, formulas, canais, t, cena) {
  for (const [canal, formula] of Object.entries(formulas)) {
    const r = canais[canal] ? calcular(formula, { t, d: cena.duracao, som: somEm(cena, t) }) : null;
    if (r !== null) v[canal] = canais[canal].vezes ? v[canal] * r : v[canal] + r;
  }
  for (const [c, limites] of Object.entries(canais)) v[c] = limitar(v[c], limites);
  return v;
}

/** A força do som da música no instante t, de 0 a 1 (cena.som é a função que a dá; sem música, é 0) */
const somEm = (cena, t) => cena.som?.(t) ?? 0;

/** O estado de um objeto no instante t: todos os CANAIS e `visivel`. Da cena só usa { duracao, ciclo, som }. */
export function estadoDoObjeto(objeto, t, cena) {
  const v = valoresDosPontos(objeto, CANAIS, instanteNoIntervalo(t, objeto.intervaloPontos));
  objeto.movimentos.forEach((m, i) => {
    const r = ritmo(m, t, FREQUENCIA[m.tipo], cena);
    if (!r) return;
    const forca = m.forca * r.peso;
    const onda = Math.sin(r.fase);                // de -1 a 1
    const abreEFecha = (1 - Math.cos(r.fase)) / 2; // de 0 a 1 e outra vez a 0
    switch (m.tipo) {
      case 'rodar': v[`r${m.eixo}`] += r.voltas * 360; break;
      case 'flutuar': v[m.eixo] += onda * forca; break;
      case 'saltar': v.y += Math.abs(Math.sin(r.fase / 2)) * forca * 2; break;
      case 'orbitar': {
        const raio = m.forca * 3;
        const angulo = r.voltas * VOLTA;
        v.x += Math.sin(angulo) * raio;
        v[m.eixo === 'z' ? 'y' : 'z'] += Math.cos(angulo) * raio;
        break;
      }
      case 'balancar': v[`r${m.eixo}`] += onda * forca * 20; break;
      case 'pulsar': v.escala *= Math.max(0, 1 + onda * forca * 0.15); break;
      case 'tremer':
        v.x += tremor(instanteDoTremor(m, t), i + 1) * forca * 0.25;
        v.y += tremor(instanteDoTremor(m, t), i + 5) * forca * 0.25;
        v.rz += tremor(instanteDoTremor(m, t), i + 9) * forca * 4;
        break;
      case 'piscar': v.opacidade *= 1 - abreEFecha * Math.min(1, forca); break;
      case 'explodir': v.explodir += abreEFecha * forca; break;
      case 'musica': {
        const som = somEm(cena, t) * forca;
        v.escala *= 1 + som * 0.2;
        v.y += som * 0.7;
        break;
      }
      default:
    }
  });
  comFormulas(v, objeto.formulas, CANAIS, t, cena);
  v.visivel = t >= objeto.entra && (objeto.sai === null || t < objeto.sai);
  return v;
}

/** Se o objeto chega a abrir-se em peças (só então vale a pena dividi-lo) */
export const separaPecas = o => o.explodir > 0 || 'explodir' in o.formulas
  || o.movimentos.some(m => m.tipo === 'explodir') || o.pontos.some(p => p.explodir > 0);

/** A câmara no instante t: os CANAIS_CAMARA, a posição no espaço e o ponto para onde olha */
export function estadoDaCamara(camara, t, cena) {
  const v = valoresDosPontos(camara, CANAIS_CAMARA, instanteNoIntervalo(t, camara.intervaloPontos));
  camara.movimentos.forEach((m, i) => {
    const r = ritmo(m, t, FREQUENCIA_CAMARA[m.tipo], cena);
    if (!r) return;
    const forca = m.forca * r.peso;
    const onda = Math.sin(r.fase);
    switch (m.tipo) {
      case 'rodar': v.angulo += r.voltas * 360; break;
      case 'balancar': v.angulo += onda * forca * 35; break;
      case 'flutuar': v.altura += onda * forca * 20; break;
      case 'pulsar': v.distancia *= Math.max(0.1, 1 - onda * forca * 0.25); break;
      case 'tremer': // bem mais devagar do que o tremor dos objetos
        v.x += tremor(instanteDoTremor(m, t) * 0.12, i + 2) * forca * 0.15;
        v.y += tremor(instanteDoTremor(m, t) * 0.12, i + 7) * forca * 0.15;
        break;
      default:
    }
  });
  comFormulas(v, camara.formulas, CANAIS_CAMARA, t, cena);
  const a = (v.angulo * Math.PI) / 180;
  const h = (v.altura * Math.PI) / 180;
  const raio = DISTANCIA * v.distancia;
  return {
    ...v,
    posicao: [v.x + Math.sin(a) * Math.cos(h) * raio, v.y + Math.sin(h) * raio, Math.cos(a) * Math.cos(h) * raio],
    alvo: [v.x, v.y, 0],
  };
}

/* ─── Mudar a cena (dá sempre uma cena nova; a antiga fica para o Desfazer) ── */

const arredondar = (n, casas = 3) => Math.round(n * 10 ** casas) / 10 ** casas + 0; // + 0: nunca dá "menos zero"

/** Os canais de um objeto ou da câmara (só os objetos têm tipo) */
export const canaisDe = item => ('tipo' in item ? CANAIS : CANAIS_CAMARA);

export const itemDaCena = (cena, id) => (id === 'camara' ? cena.camara : cena.objetos.find(o => o.id === id) ?? null);

/** Troca um objeto (pelo id) ou a câmara (id 'camara') pelo que a função devolver */
export function mudarItem(cena, id, mudanca) {
  if (id === 'camara') return { ...cena, camara: mudanca(cena.camara) };
  return { ...cena, objetos: cena.objetos.map(o => (o.id === id ? mudanca(o) : o)) };
}

const MESMO_PONTO = 0.04; // segundos: mais perto do que isto, é o mesmo ponto
const limitados = (valores, canais) => Object.fromEntries(
  Object.entries(valores).filter(([c]) => canais[c]).map(([c, v]) => [c, arredondar(limitar(v, canais[c]))]));

/** O índice do ponto que está no instante t, ou -1 */
export const pontoEm = (item, t) => item.pontos.findIndex(p => Math.abs(p.t - t) < MESMO_PONTO);

/** Marca (ou muda) um ponto no instante t: fica com os valores que o item tem aí, mais os de `valores` */
export function marcarPonto(item, t, valores = {}) {
  const canais = canaisDe(item);
  const atual = item.pontos[pontoEm(item, t)];
  if (!atual && item.pontos.length >= LIMITES.pontos) return item;
  const instante = atual?.t ?? arredondar(Math.max(0, t));
  const novo = {
    transicao: 'suave', ...atual,
    ...limitados(valoresDosPontos(item, canais, instante), canais), ...limitados(valores, canais), t: instante,
  };
  return { ...item, pontos: [...item.pontos.filter(p => p !== atual), novo].sort((a, b) => a.t - b.t) };
}

/** Muda valores do item: no ponto do instante t, se o item tiver pontos; senão, os valores fixos */
export const mudarValores = (item, t, valores) => (
  item.pontos.length ? marcarPonto(item, t, valores) : { ...item, ...limitados(valores, canaisDe(item)) });

/** Tira um ponto. Ao tirar o último, o item fica parado onde esse ponto estava. */
export function tirarPonto(item, indice) {
  const tirado = item.pontos[indice];
  const pontos = item.pontos.filter((_, i) => i !== indice);
  return {
    ...item, ...(tirado && !pontos.length ? limitados(tirado, canaisDe(item)) : {}),
    ...(pontos.length < 2 && item.intervaloPontos && { intervaloPontos: undefined }), pontos,
  };
}

/** Muda o instante de um ponto, sem passar por cima dos vizinhos nem sair do vídeo */
export function moverPonto(item, indice, t, duracao) {
  const min = indice > 0 ? item.pontos[indice - 1].t + MESMO_PONTO : 0;
  const max = indice < item.pontos.length - 1 ? item.pontos[indice + 1].t - MESMO_PONTO : duracao;
  const novo = arredondar(Math.max(min, Math.min(max, t)));
  return { ...item, pontos: item.pontos.map((p, i) => (i === indice ? { ...p, t: novo } : p)) };
}

/** Pousa o objeto no chão: a posição passa a ser a da base dele */
export const pousar = (objeto, altura) => ({ ...objeto, assente: true, y: altura, pontos: objeto.pontos.map(p => ({ ...p, y: altura })) });

/** Tira de debaixo do chão o que acabaria lá (a base fica, no mínimo, à altura dele); o resto não muda */
function porCimaDoChao(objeto, altura, formato) {
  const fim = objeto.pontos.at(-1) ?? objeto;
  const meiaAltura = (objeto.tipo === 'texto' ? 0.6 : tamanhoDoModelo(aspetoDe(formato)) / 2) * fim.escala;
  if (objeto.assente || fim.y - meiaAltura >= altura) return objeto;
  const subir = y => Math.max(y, altura);
  return { ...objeto, assente: true, y: subir(objeto.y), pontos: objeto.pontos.map(p => ({ ...p, y: subir(p.y) })) };
}

/**
 * Muda o chão. Ao pôr um chão numa cena que não tinha, ele fica à altura
 * certa para o formato, o que está ao centro, parado na altura, pousa nele, e
 * nada fica escondido debaixo dele.
 */
export function comChao(cena, chao) {
  const { ambiente } = cena;
  if (chao === 'nenhum' || ambiente.chao !== 'nenhum') return { ...cena, ambiente: { ...ambiente, chao } };
  const alturaChao = arredondar(-tamanhoDoModelo(aspetoDe(cena.formato)) / 2, 1);
  return {
    ...cena,
    ambiente: { ...ambiente, chao, alturaChao },
    objetos: cena.objetos.map(o => (o.tipo !== 'texto' && !o.assente && o.y === 0 && !o.pontos.length
      ? pousar(o, alturaChao) : porCimaDoChao(o, alturaChao, cena.formato))),
  };
}

/* ─── Validar o que vem de fora ────────────────────────────────── */

const ehObjeto = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function numero(valor) {
  const n = typeof valor === 'string' && valor.trim() ? Number(valor.replace(',', '.')) : valor;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

const entre = (valor, limites, casas = 3) => {
  const n = numero(valor);
  return n === null ? null : arredondar(limitar(n, limites), casas);
};

/** "#FFF" → "#ffffff"; null se não for uma cor */
export function validarCor(valor) {
  if (typeof valor !== 'string') return null;
  const v = valor.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map(c => c + c).join('')}`;
  return null;
}

const daLista = (lista, valor) => (lista.some(i => i.valor === valor) ? valor : null);
const textoCurto = (valor, maximo) => (typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim().slice(0, maximo) : null);
const INSTANTE = { min: 0, max: LIMITES.duracao.max };

/** Um movimento completo, ou null se não existir. `lista`: MOVIMENTOS ou MOVIMENTOS_CAMARA */
export function normalizarMovimento(m, lista = MOVIMENTOS) {
  const regra = ehObjeto(m) ? lista.find(x => x.tipo === m.tipo) : null;
  if (!regra) return null;
  const velocidade = numero(m.velocidade) ?? 1;
  const inicio = entre(m.inicio, INSTANTE) ?? 0;
  const fim = entre(m.fim, INSTANTE);
  const esticado = m.esticado === true;
  const faseTremer = m.tipo === 'tremer' && esticado ? numero(m.faseTremer) : null;
  return {
    tipo: regra.tipo,
    ...(regra.eixos ? { eixo: Object.hasOwn(regra.eixos, m.eixo) ? m.eixo : Object.keys(regra.eixos)[0] } : {}),
    forca: entre(m.forca, LIMITES.forca) ?? 1,
    velocidade: esticado ? limitar(Math.abs(velocidade), { min: 0, max: VELOCIDADE_MAX_ESTICADA }) : entre(Math.abs(velocidade), LIMITES.velocidade),
    sentido: velocidade < 0 || m.sentido === -1 ? -1 : 1, // uma velocidade negativa é andar ao contrário
    inicio,
    fim: fim !== null && fim > inicio ? fim : null,
    ...(esticado && { esticado }),
    ...(faseTremer !== null && { faseTremer: limitar(faseTremer, { min: 0, max: LIMITES.duracao.max * VELOCIDADE_MAX_ESTICADA }) }),
  };
}

/** Pontos com todos os valores: o que faltar num ponto vem do ponto anterior (ou dos valores do item) */
function normalizarPontos(pontos, canais, item) {
  const porInstante = new Map();
  for (const p of pontos.filter(ehObjeto)) {
    const t = entre(p.t, INSTANTE);
    if (t !== null) porInstante.set(t, p);
  }
  let antes = item;
  return [...porInstante].sort((a, b) => a[0] - b[0]).slice(0, LIMITES.pontos).map(([t, p]) => {
    const valores = Object.fromEntries(Object.entries(canais).map(([c, limites]) => [c, entre(p[c], limites) ?? antes[c]]));
    antes = valores;
    return { t, transicao: daLista(TRANSICOES, p.transicao) ?? 'suave', ...valores };
  });
}

/** Só as fórmulas que fazem sentido, dos canais que existem */
function normalizarFormulas(formulas, canais) {
  return Object.fromEntries(Object.entries(formulas)
    .filter(([c, f]) => Object.hasOwn(canais, c) && typeof f === 'string' && f.length <= MAX_FORMULA && !erroDaFormula(f))
    .map(([c, f]) => [c, f.trim()]));
}

/** A parte comum aos objetos e à câmara: os valores, os movimentos, os pontos e as fórmulas que vierem */
function normalizarMovimentacao(entrada, base, canais, lista) {
  const valores = {};
  for (const [c, limites] of Object.entries(canais)) {
    const v = entre(entrada[c], limites);
    if (v !== null) valores[c] = v;
  }
  const r = { ...valores };
  if (Array.isArray(entrada.movimentos)) {
    r.movimentos = entrada.movimentos.map(m => normalizarMovimento(m, lista)).filter(Boolean).slice(0, LIMITES.movimentos);
  }
  if (Array.isArray(entrada.pontos)) {
    r.pontos = normalizarPontos(entrada.pontos, canais, { ...base, ...valores });
    const intervalo = r.pontos.length >= 2 && normalizarIntervalo(entrada.intervaloPontos, LIMITES.duracao.max);
    if (intervalo || base.intervaloPontos) r.intervaloPontos = intervalo || undefined;
  } else if ('intervaloPontos' in entrada) {
    r.intervaloPontos = normalizarIntervalo(entrada.intervaloPontos, LIMITES.duracao.max) ?? undefined;
  }
  if (!Array.isArray(entrada.pontos) && Object.keys(valores).length) r.pontos = base.pontos.map(p => ({ ...p, ...valores })); // para se notar num item com pontos
  if (ehObjeto(entrada.formulas)) r.formulas = normalizarFormulas(entrada.formulas, canais);
  return r;
}

export const normalizarCamara = (entrada, base = CAMARA_INICIAL) => (
  ehObjeto(entrada) ? { ...base, ...normalizarMovimentacao(entrada, base, CANAIS_CAMARA, MOVIMENTOS_CAMARA) } : base);

/** O número de uma animação do ficheiro (-1 = nenhuma) */
const LIMITES_CLIPE = { min: -1, max: 50 };
const seguintesDe = lista => normalizarSeguintes(lista, c => entre(c, LIMITES_CLIPE, 0), LIMITES.duracao.max);

/** De onde vem um modelo: da biblioteca (pelo número) ou do computador (pela chave do ficheiro em memória) */
function normalizarFonte(f) {
  if (!ehObjeto(f)) return null;
  if (f.origem === 'biblioteca' && Number.isInteger(f.id) && f.id > 0) return { origem: 'biblioteca', id: f.id };
  if (f.origem === 'local' && typeof f.chave === 'string') return { origem: 'local', chave: f.chave.slice(0, 80) };
  return null;
}

/** Junta `entrada` (só o que vier e servir) ao objeto `base`, que tem de estar completo (novoObjeto) */
export function normalizarObjeto(entrada, base) {
  const r = { ...base, ...normalizarMovimentacao(entrada, base, CANAIS, MOVIMENTOS) };
  r.nome = textoCurto(entrada.nome, LIMITES.titulo) ?? r.nome;
  if (typeof entrada.assente === 'boolean') r.assente = entrada.assente;
  r.entra = entre(entrada.entra, INSTANTE) ?? r.entra;
  if ('sai' in entrada) r.sai = entre(entrada.sai, INSTANTE);
  if (r.sai !== null && r.sai <= r.entra) r.sai = null;
  if (ehObjeto(entrada.aspeto)) {
    const cor = validarCor(entrada.aspeto.cor);
    const material = daLista(MATERIAIS, entrada.aspeto.material);
    // Pedir só uma cor é pintar o modelo: com o material original, ela não se via
    r.aspeto = { material: material ?? (cor && r.aspeto.material === 'original' ? 'liso' : r.aspeto.material), cor: cor ?? r.aspeto.cor };
  }
  if (r.tipo === 'modelo') {
    r.fonte = normalizarFonte(entrada.fonte) ?? r.fonte;
    r.clipe = entre(entrada.clipe, LIMITES_CLIPE, 0) ?? r.clipe;
    if ('seguintes' in entrada) {
      const seguintes = seguintesDe(entrada.seguintes);
      if (seguintes.length) r.seguintes = seguintes;
      else delete r.seguintes;
    }
  } else if (r.tipo === 'texto') {
    r.texto = textoCurto(entrada.texto, LIMITES.texto) || r.texto;
    r.letra = daLista(LETRAS, entrada.letra) ?? r.letra;
    r.grossura = entre(entrada.grossura, LIMITES.grossura) ?? r.grossura;
  } else {
    r.forma = daLista(FORMAS, entrada.forma) ?? r.forma;
  }
  return r;
}

export function normalizarAmbiente(entrada, base = CENA_INICIAL.ambiente) {
  if (!ehObjeto(entrada)) return base;
  return {
    cor: validarCor(entrada.cor) ?? base.cor,
    cor2: 'cor2' in entrada ? validarCor(entrada.cor2) : base.cor2, // a segunda cor de um fundo em degradê; null = uma cor só
    luz: daLista(LUZES, entrada.luz) ?? base.luz,
    intensidade: entre(entrada.intensidade, LIMITES.intensidade) ?? base.intensidade,
    chao: daLista(CHAOS, entrada.chao) ?? base.chao,
    alturaChao: entre(entrada.alturaChao, CANAIS.y) ?? base.alturaChao,
    particulas: daLista(PARTICULAS, entrada.particulas) ?? base.particulas,
  };
}

/** Os campos do vídeo (formato, duração, música, título…): só os que vierem e servirem */
export function normalizarVideo(entrada) {
  if (!ehObjeto(entrada)) return {};
  const fps = numero(entrada.fps);
  const r = {
    formato: daLista(FORMATOS, entrada.formato),
    ficheiro: daLista(FICHEIROS, String(entrada.ficheiro).toLowerCase()),
    resolucao: daLista(RESOLUCOES, numero(entrada.resolucao)),
    fps: FPS_POSSIVEIS.includes(fps) ? fps : null,
    duracao: entre(entrada.duracao, LIMITES.duracao, 1),
    ciclo: typeof entrada.ciclo === 'boolean' ? entrada.ciclo : null,
    musica: daLista(MUSICAS, entrada.musica),
    musicaInicio: Number.isFinite(entrada.musicaInicio) ? Math.max(0, entrada.musicaInicio) : null,
    musicaFim: Number.isFinite(entrada.musicaFim) && entrada.musicaFim > 0 ? entrada.musicaFim : null,
    musicaRepete: typeof entrada.musicaRepete === 'boolean' ? entrada.musicaRepete : null,
    volume: entre(entrada.volume, { min: 0, max: 1 }),
    titulo: textoCurto(entrada.titulo, LIMITES.titulo),
  };
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null));
}

export const TIPOS_DE_OBJETO = ['modelo', 'texto', 'forma'];

/** Uma cena inteira, vinda de um ficheiro; null se não for uma cena */
export const LIMITES_LUZ_ESTUDIO = {
  azimute: { min: -180, max: 180 },
  elevacao: { min: 10, max: 80 },
};

function normalizarLuzEstudio(luz) {
  if (!ehObjeto(luz)) return null;
  const azimute = entre(luz.azimute, LIMITES_LUZ_ESTUDIO.azimute);
  const elevacao = entre(luz.elevacao, LIMITES_LUZ_ESTUDIO.elevacao);
  return azimute === null || elevacao === null ? null : { azimute, elevacao };
}

/** A cena pronta em que o vídeo é feito (um estúdio de estudios/lista.js), ou null para a cena livre */
export function normalizarEstudio(e) {
  if (!ehObjeto(e) || !estudioDisponivel(e.id)) return null;
  const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const luz = normalizarLuzEstudio(e.luz);
  const estilo = normalizarEstilo(e.estilo);
  const subtitulo = texto(e.subtitulo, 60);
  const clipe = entre(e.clipe, LIMITES_CLIPE, 0);
  const seguintes = clipe === null ? [] : seguintesDe(e.seguintes);
  return {
    id: e.id,
    cor: Object.hasOwn(CORES_DO_PAPEL, e.cor) ? e.cor : 'terracota', // o papel do estúdio Cor
    nome: texto(e.nome, 30),    // o nome e o texto do post (Sai do post); vazios, ficam os de origem
    texto: texto(e.texto, 120),
    ...(subtitulo && { subtitulo }),
    ...(luz && { luz }),
    ...(estilo && { estilo }),
    ...(clipe !== null && { clipe }),
    ...(seguintes.length > 0 && { seguintes }),
  };
}

/**
 * A animação do ficheiro que o modelo toca no estúdio (-1 = nenhuma): a escolhida no estúdio, a que
 * ele já tocava na cena livre ou, sem nenhuma escolha, a primeira.
 */
export function clipeDoEstudio(estudio, modelo) {
  return estudio?.clipe ?? Math.max(modelo?.clipe ?? 0, 0);
}

const SEM_SEGUINTES = []; // sempre a mesma lista, para o estúdio não se atualizar sem razão

/** As animações que vêm depois dessa: as do estúdio ou, sem escolha feita nele, as da cena livre */
export function seguintesDoEstudio(estudio, modelo) {
  const de = Number.isInteger(estudio?.clipe) ? estudio : modelo?.clipe >= 0 ? modelo : null;
  return de?.seguintes ?? SEM_SEGUINTES;
}

/** A linha do tempo usa segundos. Os dois movimentos do estúdio guardam frações da duração. */
export function pontosDoEstudio(cena, id) {
  const tipo = id === 'camara' ? 'camara' : 'objeto';
  return cena.estudio?.estilo?.animacao?.[tipo] ?? [];
}

export function mudarPontosDoEstudio(cena, id, transformar) {
  if (!cena.estudio) return cena;
  const tipo = id === 'camara' ? 'camara' : 'objeto';
  const estilo = cena.estudio.estilo;
  const animacao = { ...estilo?.animacao, [tipo]: transformar(pontosDoEstudio(cena, id), tipo) };
  return { ...cena, estudio: normalizarEstudio({ ...cena.estudio, estilo: { ...estilo, animacao } }) };
}

export function marcarPontoNaCena(cena, id, t) {
  if (!itemDaCena(cena, id)) return cena;
  return cena.estudio
    ? mudarPontosDoEstudio(cena, id, (pontos, tipo) => marcarPontoDoEstudio(tipo, pontos, t / cena.duracao))
    : mudarItem(cena, id, item => marcarPonto(item, t));
}

export function redimensionarFaixaDoEstudio(cena, base, id, lado, t, margem, esticar) {
  if (!cena.estudio || cena.estudio.id !== base.estudio?.id) return cena;
  const tipo = id === 'camara' ? 'camara' : 'objeto';
  const estilo = cena.estudio.estilo;
  const animacao = ajustarFaixaDoEstudio(estilo?.animacao ?? {}, base.estudio.estilo?.animacao ?? {},
    tipo, lado, t / cena.duracao, margem / cena.duracao, esticar);
  return { ...cena, estudio: normalizarEstudio({ ...cena.estudio, estilo: { ...estilo, animacao } }) };
}

export function normalizarCena(entrada) {
  if (!ehObjeto(entrada) || !Array.isArray(entrada.objetos)) return null;
  const estudio = normalizarEstudio(entrada.estudio);
  const luzGuardada = estudio ? null : normalizarEstudio(entrada.luzEstudio);
  const objetos = [];
  for (const o of entrada.objetos.filter(x => ehObjeto(x) && TIPOS_DE_OBJETO.includes(x.tipo)).slice(0, LIMITES.objetos)) {
    const id = /^o\d{1,4}$/.test(o.id) && !objetos.some(x => x.id === o.id) ? o.id : proximoId(objetos);
    objetos.push(normalizarObjeto(o, novoObjeto({ tipo: o.tipo }, id)));
  }
  return {
    ...CENA_INICIAL,
    ...normalizarVideo(entrada),
    ambiente: normalizarAmbiente(entrada.ambiente),
    camara: normalizarCamara(entrada.camara),
    objetos,
    estudio,
    ...(luzGuardada?.luz && { luzEstudio: { id: luzGuardada.id, luz: luzGuardada.luz } }),
  };
}
