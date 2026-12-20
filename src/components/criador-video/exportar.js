/**
 * Gravar o vídeo do criador, no próprio browser e sem enviar nada:
 *   - MP4 (H.264) e WebM (VP9) com o codificador de vídeo do browser
 *     (WebCodecs), através do Mediabunny, com a música se houver;
 *   - GIF com o gifenc (uma paleta de 256 cores por imagem);
 *   - PNG: a imagem de um só instante.
 *
 * A cena é desenhada uma imagem de cada vez, no tamanho final do vídeo
 * (até 3840 × 2160), com o relógio parado no instante dessa imagem. Por isso
 * o vídeo sai sempre certo, mesmo num computador lento.
 */

import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat,
  getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from 'mediabunny';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { FICHEIROS, FPS_GIF, tamanhoDeSaida } from '@/lib/criadorVideo';

/**
 * Um erro com texto para a pessoa: `chave` é o texto em criador.erros, no
 * idioma do site, e `valores` o que ele leva (o ecrã é que o escreve).
 */
export class ErroDoCriador extends Error {
  constructor(chave, valores = {}) {
    super(chave);
    this.name = 'ErroDoCriador';
    this.chave = chave;
    this.valores = valores;
  }
}

export class GravacaoCancelada extends ErroDoCriador {
  constructor() {
    super('cancelada');
    this.name = 'GravacaoCancelada';
  }
}

const CODECS = { mp4: ['avc', 'hevc'], webm: ['vp9', 'vp8', 'av1'] };
const CODECS_SOM = { mp4: ['aac', 'opus'], webm: ['opus', 'vorbis'] };

/** Põe o vídeo de fundo no instante certo (e espera que lá chegue) */
async function posicionarVideo(video, segundos) {
  if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
  video.pause();
  const alvo = segundos % video.duration;
  if (Math.abs(video.currentTime - alvo) < 0.001) return;
  await new Promise(resolve => {
    const fim = () => resolve();
    video.addEventListener('seeked', fim, { once: true });
    setTimeout(fim, 500); // um vídeo que não responde não prende a gravação
    video.currentTime = alvo;
  });
}

/** Põe o desenho com estes píxeis, sem mexer no tamanho com que aparece na página */
function acertarTamanho({ gl, camera }, largura, altura) {
  if (gl.domElement.width === largura && gl.domElement.height === altura && gl.getPixelRatio() === 1) return;
  gl.setPixelRatio(1);
  gl.setSize(largura, altura, false);
  camera.aspect = largura / altura;
  camera.updateProjectionMatrix();
}

/**
 * Desenha a imagem do instante `t` (em segundos). Acerta sempre o tamanho: se a
 * página mudar de largura a meio da gravação (a janela, a barra de
 * deslocamento), o desenho voltaria ao tamanho do ecrã.
 */
async function desenhar({ get, relogio, video, largura, altura }, t) {
  relogio.current.fixo = t;
  await posicionarVideo(video, t);
  acertarTamanho(get(), largura, altura);
  get().advance(t);
}

/** A faixa de som, ou null se o vídeo não tiver música. */
async function faixaDeSom(som, ficheiro) {
  if (!som) return null;
  const codec = await getFirstEncodableAudioCodec(CODECS_SOM[ficheiro], {
    numberOfChannels: som.numberOfChannels, sampleRate: som.sampleRate,
  });
  if (!codec) throw new ErroDoCriador('semSom', { formato: ficheiro.toUpperCase(), outro: ficheiro === 'mp4' ? 'WebM' : 'MP4' });
  return new AudioBufferSource({ codec, quality: QUALITY_HIGH });
}

async function gravarVideo(args) {
  const { get, som, config, largura, altura, onProgresso, sinal } = args;
  const { fps, duracao, ficheiro } = config;
  const codec = await getFirstEncodableVideoCodec(CODECS[ficheiro], { width: largura, height: altura });
  if (!codec) {
    throw new ErroDoCriador(altura > 1080 && largura > 1080 ? 'qualidade' : ficheiro === 'mp4' ? 'semMp4' : 'semWebm');
  }
  const output = new Output({
    format: ficheiro === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const imagens = new CanvasSource(get().gl.domElement, { codec, quality: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(imagens, { frameRate: fps });
  const musica = await faixaDeSom(som, ficheiro);
  if (musica) output.addAudioTrack(musica);
  await output.start();

  const total = Math.max(1, Math.round(duracao * fps));
  try {
    // O som entra ao mesmo tempo que as imagens: o ficheiro é escrito pela ordem do tempo
    const somPronto = musica ? musica.add(som).then(() => musica.close()) : Promise.resolve();
    somPronto.catch(() => {}); // o erro trata-se abaixo, no await
    for (let i = 0; i < total; i++) {
      if (sinal?.aborted) throw new GravacaoCancelada();
      const t = i / fps;
      await desenhar(args, t);
      await imagens.add(t, 1 / fps);
      onProgresso?.((i + 1) / total);
    }
    await somPronto;
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  return new Blob([output.target.buffer], { type: FICHEIROS.find(f => f.valor === ficheiro).mime });
}

async function gravarGif(args) {
  const { get, config, largura, altura, onProgresso, sinal } = args;
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  const contexto = tela.getContext('2d', { willReadFrequently: true });
  const gif = GIFEncoder();

  const total = Math.max(1, Math.round(config.duracao * FPS_GIF));
  for (let i = 0; i < total; i++) {
    if (sinal?.aborted) throw new GravacaoCancelada();
    const t = i / FPS_GIF;
    await desenhar(args, t);
    contexto.drawImage(get().gl.domElement, 0, 0, largura, altura);
    const { data } = contexto.getImageData(0, 0, largura, altura);
    const paleta = quantize(data, 256);
    gif.writeFrame(applyPalette(data, paleta), largura, altura, { palette: paleta, delay: 1000 / FPS_GIF });
    onProgresso?.((i + 1) / total);
    await new Promise(r => setTimeout(r, 0)); // deixa a página responder (a barra de progresso, o Cancelar)
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

/** Para o desenho contínuo, faz o trabalho no tamanho final e deixa a pré-visualização como estava */
async function noTamanhoFinal({ get, relogio, video, largura, altura }, trabalho) {
  const { gl } = get();
  const densidade = gl.getPixelRatio();
  get().setFrameloop('never');
  acertarTamanho(get(), largura, altura);
  try {
    return await trabalho();
  } finally {
    relogio.current.fixo = null;
    const { size, camera } = get(); // o tamanho de agora, que pode ter mudado entretanto
    gl.setPixelRatio(densidade);
    gl.setSize(size.width, size.height, false);
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
    get().setFrameloop('always');
    get().invalidate();
    video?.play().catch(() => {});
  }
}

/**
 * Grava o vídeo e devolve o ficheiro (Blob).
 *   get     — o acesso ao estado do canvas (Cena, onCriada)
 *   relogio — o mesmo ref que a Cena lê
 *   video   — o vídeo de fundo, se houver
 *   som     — a música (AudioBuffer), se houver
 *   config  — formato, resolução, imagens por segundo, duração e ficheiro
 *   sinal   — AbortSignal para cancelar
 */
export function gravar({ get, relogio, video = null, som = null, config, onProgresso, sinal }) {
  const tamanho = tamanhoDeSaida(config.formato, config.ficheiro, config.resolucao);
  const args = { get, relogio, video, som, config, ...tamanho, onProgresso, sinal };
  return noTamanhoFinal(args, () => (config.ficheiro === 'gif' ? gravarGif(args) : gravarVideo(args)));
}

/** A imagem (PNG) do instante t, com a qualidade do vídeo */
export function fotografar({ get, relogio, video = null, config, t }) {
  const args = { get, relogio, video, ...tamanhoDeSaida(config.formato, 'mp4', config.resolucao) };
  return noTamanhoFinal(args, async () => {
    await desenhar(args, t);
    return new Promise((resolve, reject) => {
      get().gl.domElement.toBlob(b => (b ? resolve(b) : reject(new ErroDoCriador('imagem'))), 'image/png');
    });
  });
}

/** Descarrega o ficheiro no computador da pessoa */
export function descarregar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
