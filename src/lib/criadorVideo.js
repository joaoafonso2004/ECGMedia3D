/**
 * Regras do criador de vídeo (/painel/criador): os formatos, as animações,
 * os limites de cada campo, o movimento do modelo em cada instante e os
 * tamanhos do vídeo final. Não depende do browser nem do three.js, por isso
 * os testes correm em Node (tests/criador_video.test.mjs).
 *
 * O assistente (lib/assistente.js) preenche os campos através de
 * normalizarConfiguracao: o que vem de fora passa sempre por aqui.
 */

/** Formatos do vídeo final; a pré-visualização tem a mesma forma */
export const FORMATOS = [
  { valor: '16:9', rotulo: '16:9 · horizontal (YouTube)', largura: 1920, altura: 1080 },
  { valor: '9:16', rotulo: '9:16 · vertical (TikTok, Reels)', largura: 1080, altura: 1920 },
  { valor: '1:1', rotulo: '1:1 · quadrado (Instagram)', largura: 1080, altura: 1080 },
  { valor: '4:3', rotulo: '4:3 · apresentações', largura: 1440, altura: 1080 },
];

/** Movimentos do modelo; "modelo" toca a animação que vem dentro do GLB */
export const ANIMACOES = [
  { valor: 'zoom', rotulo: 'Entrada com zoom' },
  { valor: 'rotacao', rotulo: 'Rotação' },
  { valor: 'flutuar', rotulo: 'Flutuar' },
  { valor: 'pulsar', rotulo: 'Pulsar' },
  { valor: 'modelo', rotulo: 'Animação do modelo' },
  { valor: 'nenhuma', rotulo: 'Parado' },
];

/** Tipos de ficheiro: MP4 e WebM pelo codificador do browser (WebCodecs), GIF à parte */
export const FICHEIROS = [
  { valor: 'mp4', rotulo: 'MP4', mime: 'video/mp4', codec: 'avc' },
  { valor: 'webm', rotulo: 'WebM', mime: 'video/webm', codec: 'vp9' },
  { valor: 'gif', rotulo: 'GIF', mime: 'image/gif', codec: null },
];

export const LIMITES = {
  duracao: { min: 2, max: 20 },       // segundos
  velocidade: { min: 0.25, max: 3 },  // 1 = normal
  escala: { min: 0.1, max: 5 },
  titulo: 80,                          // caracteres
};

export const FPS = 30;
export const FPS_GIF = 20; // o GIF conta o tempo em centésimos: 20 imagens por segundo dão 5 centésimos certos
export const LARGURA_GIF = 480;

export const CONFIG_INICIAL = {
  formato: '16:9',
  animacao: 'zoom',
  velocidade: 1,
  duracao: 5,
  escala: 1,
  corFundo: '#0b0904',
  ficheiro: 'mp4',
  titulo: '',
};

/* ─── Movimento do modelo ──────────────────────────────────────── */

// A câmara está perto da origem e olha para Z_FIM; o modelo entra de Z_INICIO
export const Z_INICIO = -40;
export const Z_FIM = -8;
export const FOV = 35;            // graus, na vertical
export const ALTURA_CAMARA = 0.6;
export const LIMITE_POSICAO = 6;  // até onde se pode arrastar o modelo, para cada lado

const ALTURA_VISIVEL = 2 * Math.abs(Z_FIM) * Math.tan((FOV * Math.PI) / 360); // da cena, onde o modelo para
const OCUPA = 0.6; // na escala 1, o modelo ocupa 60% do lado mais curto do vídeo

/** O tamanho (em unidades da cena) do lado maior do modelo na escala 1, para esta forma de vídeo (largura / altura) */
export function tamanhoDoModelo(aspeto) {
  return OCUPA * ALTURA_VISIVEL * Math.min(1, aspeto > 0 ? aspeto : 1);
}

/** Quanto anda o modelo (em unidades da cena) por cada píxel arrastado na pré-visualização */
export function unidadesPorPixel(alturaPx) {
  return alturaPx > 0 ? ALTURA_VISIVEL / alturaPx : 0;
}

/** A posição depois de arrastar dx × dy píxeis (para baixo no ecrã é para baixo na cena) */
export function arrastar(posicao, dxPx, dyPx, alturaPx) {
  const u = unidadesPorPixel(alturaPx);
  const limitar = n => Math.min(LIMITE_POSICAO, Math.max(-LIMITE_POSICAO, n));
  return { x: limitar(posicao.x + dxPx * u), y: limitar(posicao.y - dyPx * u) };
}
const ESCALA_INICIO = 0.3;
const CICLO_ZOOM = 4;       // segundos: entra, roda uma volta, sai
const FIM_ENTRADA = 0.33;   // fração do ciclo
const FIM_VOLTA = 0.67;

const misturar = (a, b, p) => a + (b - a) * p;
// Acelera e trava (ease in-out cúbico)
const suave = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Onde está o modelo ao fim de `segundos`: { posicao: [x, y, z], escala, rotacaoY }.
 * `escala` já é a escala final (a escolhida vezes a que põe o modelo com ~2 unidades).
 */
export function transformar(segundos, { animacao, escala, velocidade = 1 }) {
  const t = Math.max(0, segundos) * velocidade;
  switch (animacao) {
    case 'zoom': {
      const c = (t % CICLO_ZOOM) / CICLO_ZOOM;
      if (c < FIM_ENTRADA) {
        const p = suave(c / FIM_ENTRADA);
        return { posicao: [0, 0, misturar(Z_INICIO, Z_FIM, p)], escala: misturar(ESCALA_INICIO, escala, p), rotacaoY: 0 };
      }
      if (c < FIM_VOLTA) {
        const p = (c - FIM_ENTRADA) / (FIM_VOLTA - FIM_ENTRADA);
        return { posicao: [0, 0, Z_FIM], escala, rotacaoY: p * Math.PI * 2 };
      }
      const p = suave((c - FIM_VOLTA) / (1 - FIM_VOLTA));
      return { posicao: [0, 0, misturar(Z_FIM, Z_INICIO, p)], escala: misturar(escala, ESCALA_INICIO, p), rotacaoY: Math.PI * 2 };
    }
    case 'rotacao':
      return { posicao: [0, 0, Z_FIM], escala, rotacaoY: t * 1.5 };
    case 'flutuar':
      return { posicao: [0, Math.sin(t * 1.5) * 0.5, Z_FIM], escala, rotacaoY: 0 };
    case 'pulsar':
      return { posicao: [0, 0, Z_FIM], escala: escala * (1 + Math.sin(t * 2) * 0.08), rotacaoY: 0 };
    default:
      return { posicao: [0, 0, Z_FIM], escala, rotacaoY: 0 };
  }
}

/* ─── Tamanhos ─────────────────────────────────────────────────── */

const formatoDe = valor => FORMATOS.find(f => f.valor === valor) ?? FORMATOS[0];
const par = n => Math.max(2, Math.round(n / 2) * 2); // os codificadores de vídeo pedem medidas pares

/** Largura e altura do vídeo final, em píxeis (o GIF é mais pequeno, para não ficar enorme) */
export function tamanhoDeSaida(formato, ficheiro = 'mp4') {
  const f = formatoDe(formato);
  if (ficheiro !== 'gif') return { largura: f.largura, altura: f.altura };
  return { largura: LARGURA_GIF, altura: par((LARGURA_GIF * f.altura) / f.largura) };
}

/** A maior caixa com a forma do formato que cabe em maxLargura × maxAltura */
export function tamanhoDaPrevia(formato, maxLargura, maxAltura) {
  const f = formatoDe(formato);
  const proporcao = f.largura / f.altura;
  let largura = Math.max(0, maxLargura);
  let altura = largura / proporcao;
  if (altura > maxAltura) {
    altura = Math.max(0, maxAltura);
    largura = altura * proporcao;
  }
  return { largura: Math.floor(largura), altura: Math.floor(altura) };
}

/**
 * Para a imagem ou o vídeo de fundo cobrir o vídeo todo sem se deformar
 * (como object-fit: cover): o que sobra corta-se dos lados ou em cima e em baixo.
 * Devolve o repeat e o offset da textura do three.js.
 */
export function coberturaDaTextura(larguraFundo, alturaFundo, larguraTela, alturaTela) {
  if (!larguraFundo || !alturaFundo || !larguraTela || !alturaTela) return { repeat: [1, 1], offset: [0, 0] };
  const fundo = larguraFundo / alturaFundo;
  const tela = larguraTela / alturaTela;
  if (tela > fundo) {
    const y = fundo / tela;
    return { repeat: [1, y], offset: [0, (1 - y) / 2] };
  }
  const x = tela / fundo;
  return { repeat: [x, 1], offset: [(1 - x) / 2, 0] };
}

/** Nome do ficheiro descarregado: o título sem acentos nem símbolos */
export function nomeDoFicheiro(titulo, ficheiro) {
  const base = String(titulo ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .toLowerCase().slice(0, 60);
  return `${base || 'video'}-media3d.${ficheiro}`;
}

/* ─── Validar os campos ────────────────────────────────────────── */

const entre = (n, { min, max }) => Math.min(max, Math.max(min, n));
const arredondar = (n, casas) => Math.round(n * 10 ** casas) / 10 ** casas;

function numero(valor) {
  const n = typeof valor === 'string' ? Number(valor.replace(',', '.')) : valor;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function cor(valor) {
  if (typeof valor !== 'string') return null;
  const v = valor.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map(c => c + c).join('')}`;
  return null;
}

/** Cada campo: o valor aceite, ou null se não servir */
const VALIDAR = {
  formato: v => (FORMATOS.some(f => f.valor === v) ? v : null),
  animacao: v => (ANIMACOES.some(a => a.valor === v) ? v : null),
  ficheiro: v => (typeof v === 'string' && FICHEIROS.some(f => f.valor === v.toLowerCase()) ? v.toLowerCase() : null),
  duracao: v => (numero(v) === null ? null : Math.round(entre(numero(v), LIMITES.duracao))),
  velocidade: v => (numero(v) === null ? null : arredondar(entre(numero(v), LIMITES.velocidade), 2)),
  escala: v => (numero(v) === null ? null : arredondar(entre(numero(v), LIMITES.escala), 1)),
  corFundo: cor,
  titulo: v => (typeof v === 'string' ? v.trim().slice(0, LIMITES.titulo) : null),
};

export const CAMPOS = Object.keys(VALIDAR);

/**
 * Junta `entrada` (só alguns campos, de onde vierem) a `base`.
 * Devolve { configuracao, validos, ignorados }:
 *   validos   — os campos de entrada que ficaram (já corrigidos para os limites);
 *   ignorados — os que vinham mas não serviam (um formato que não existe…).
 * Campos que não são do criador não contam.
 */
export function normalizarConfiguracao(entrada, base = CONFIG_INICIAL) {
  const validos = {};
  const ignorados = [];
  if (entrada && typeof entrada === 'object' && !Array.isArray(entrada)) {
    for (const campo of CAMPOS) {
      if (!(campo in entrada) || entrada[campo] === null || entrada[campo] === undefined) continue;
      const valor = VALIDAR[campo](entrada[campo]);
      if (valor === null) ignorados.push(campo);
      else validos[campo] = valor;
    }
  }
  return { configuracao: { ...base, ...validos }, validos, ignorados };
}
