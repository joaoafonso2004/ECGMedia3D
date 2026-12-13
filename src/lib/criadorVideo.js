/**
 * Regras do ficheiro de vídeo do criador (/painel/criador): os formatos, a
 * qualidade, os tamanhos e o nome do ficheiro. O que se passa dentro do vídeo
 * (objetos, movimento, câmara) está em lib/cenaVideo.js. Não depende do
 * browser, por isso os testes correm em Node (tests/criador_video.test.mjs).
 */

/** Formatos do vídeo final; a pré-visualização tem a mesma forma */
export const FORMATOS = [
  { valor: '16:9', rotulo: '16:9 · horizontal (YouTube)', largura: 1920, altura: 1080 },
  { valor: '9:16', rotulo: '9:16 · vertical (TikTok, Reels)', largura: 1080, altura: 1920 },
  { valor: '1:1', rotulo: '1:1 · quadrado (Instagram)', largura: 1080, altura: 1080 },
  { valor: '4:5', rotulo: '4:5 · publicação (Instagram)', largura: 1080, altura: 1350 },
  { valor: '4:3', rotulo: '4:3 · apresentações', largura: 1440, altura: 1080 },
  { valor: '21:9', rotulo: '21:9 · cinema', largura: 2520, altura: 1080 },
];

/** Tipos de ficheiro: MP4 e WebM pelo codificador do browser (WebCodecs), GIF à parte */
export const FICHEIROS = [
  { valor: 'mp4', rotulo: 'MP4', mime: 'video/mp4' },
  { valor: 'webm', rotulo: 'WebM', mime: 'video/webm' },
  { valor: 'gif', rotulo: 'GIF', mime: 'image/gif' },
];

/** Qualidade: os píxeis do lado mais curto do vídeo */
export const RESOLUCOES = [
  { valor: 720, rotulo: '720p · mais rápido' },
  { valor: 1080, rotulo: '1080p · alta definição' },
  { valor: 1440, rotulo: '1440p · 2K' },
  { valor: 2160, rotulo: '2160p · 4K' },
];

export const FPS_POSSIVEIS = [24, 30, 60]; // imagens por segundo do MP4 e do WebM
export const FPS_GIF = 20; // o GIF conta o tempo em centésimos: 20 imagens por segundo dão 5 centésimos certos
const LARGURA_GIF = 480;

/* ─── Tamanhos ─────────────────────────────────────────────────── */

const formatoDe = valor => FORMATOS.find(f => f.valor === valor) ?? FORMATOS[0];
const par = n => Math.max(2, Math.round(n / 2) * 2); // os codificadores de vídeo pedem medidas pares

/** A forma do vídeo: largura / altura */
export const aspetoDe = formato => formatoDe(formato).largura / formatoDe(formato).altura;

/** Largura e altura do vídeo final, em píxeis (o GIF é mais pequeno, para não ficar enorme) */
export function tamanhoDeSaida(formato, ficheiro = 'mp4', resolucao = 1080) {
  const f = formatoDe(formato);
  if (ficheiro === 'gif') return { largura: LARGURA_GIF, altura: par((LARGURA_GIF * f.altura) / f.largura) };
  const vezes = resolucao / 1080;
  return { largura: par(f.largura * vezes), altura: par(f.altura * vezes) };
}

/** A maior caixa com a forma do formato que cabe em maxLargura × maxAltura */
export function tamanhoDaPrevia(formato, maxLargura, maxAltura) {
  const proporcao = aspetoDe(formato);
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
