/**
 * Gravar o vídeo do criador, no próprio browser e sem enviar nada:
 *   - MP4 (H.264) e WebM (VP9) com o codificador de vídeo do browser
 *     (WebCodecs), através do Mediabunny;
 *   - GIF com o gifenc (uma paleta de 256 cores por imagem).
 *
 * A cena é desenhada uma imagem de cada vez, no tamanho final do vídeo
 * (1920 × 1080, por exemplo), com o relógio parado no instante dessa
 * imagem. Por isso o vídeo sai sempre certo, mesmo num computador lento.
 */

import {
  BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, getFirstEncodableVideoCodec,
} from 'mediabunny';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { FICHEIROS, FPS, FPS_GIF, tamanhoDeSaida } from '@/lib/criadorVideo';

export class GravacaoCancelada extends Error {
  constructor() {
    super('Gravação cancelada.');
    this.name = 'GravacaoCancelada';
  }
}

const CODECS = { mp4: ['avc', 'hevc'], webm: ['vp9', 'vp8', 'av1'] };

/** Se este browser consegue gravar vídeo (WebCodecs); o GIF funciona sempre */
export const gravaVideo = () => typeof window !== 'undefined' && 'VideoEncoder' in window;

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

/** Desenha a imagem do instante `t` (em segundos) */
async function desenhar(get, relogio, video, t) {
  relogio.current.fixo = t;
  await posicionarVideo(video, t);
  get().advance(t);
}

async function gravarVideo({ get, relogio, video, config, largura, altura, onProgresso, sinal }) {
  const codec = await getFirstEncodableVideoCodec(CODECS[config.ficheiro], { width: largura, height: altura });
  if (!codec) {
    throw new Error(config.ficheiro === 'mp4'
      ? 'Este browser não consegue gravar MP4. Escolhe WebM ou GIF, ou abre o criador no Chrome ou no Edge.'
      : 'Este browser não consegue gravar WebM. Escolhe MP4 ou GIF.');
  }
  const output = new Output({
    format: config.ficheiro === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const fonte = new CanvasSource(get().gl.domElement, { codec, quality: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(fonte, { frameRate: FPS });
  await output.start();

  const total = Math.max(1, Math.round(config.duracao * FPS));
  try {
    for (let i = 0; i < total; i++) {
      if (sinal?.aborted) throw new GravacaoCancelada();
      const t = i / FPS;
      await desenhar(get, relogio, video, t);
      await fonte.add(t, 1 / FPS);
      onProgresso?.((i + 1) / total);
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  return new Blob([output.target.buffer], { type: FICHEIROS.find(f => f.valor === config.ficheiro).mime });
}

async function gravarGif({ get, relogio, video, config, largura, altura, onProgresso, sinal }) {
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  const contexto = tela.getContext('2d', { willReadFrequently: true });
  const gif = GIFEncoder();

  const total = Math.max(1, Math.round(config.duracao * FPS_GIF));
  for (let i = 0; i < total; i++) {
    if (sinal?.aborted) throw new GravacaoCancelada();
    const t = i / FPS_GIF;
    await desenhar(get, relogio, video, t);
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

/**
 * Grava o vídeo e devolve o ficheiro (Blob).
 *   get     — o acesso ao estado do canvas (Cena, onCriada)
 *   relogio — o mesmo ref que a Cena lê
 *   video   — o vídeo de fundo, se houver
 *   config  — formato, duração e ficheiro (lib/criadorVideo)
 *   sinal   — AbortSignal para cancelar
 */
export async function gravar({ get, relogio, video = null, config, onProgresso, sinal }) {
  const { largura, altura } = tamanhoDeSaida(config.formato, config.ficheiro);
  const estado = get();
  const { gl, camera } = estado;
  const antes = { dpr: gl.getPixelRatio(), largura: estado.size.width, altura: estado.size.height, aspeto: camera.aspect };

  // Para o desenho contínuo da pré-visualização e desenha no tamanho final
  estado.setFrameloop('never');
  gl.setPixelRatio(1);
  gl.setSize(largura, altura, false);
  camera.aspect = largura / altura;
  camera.updateProjectionMatrix();

  const args = { get, relogio, video, config, largura, altura, onProgresso, sinal };
  try {
    return config.ficheiro === 'gif' ? await gravarGif(args) : await gravarVideo(args);
  } finally {
    relogio.current.fixo = null;
    gl.setPixelRatio(antes.dpr);
    gl.setSize(antes.largura, antes.altura, false);
    camera.aspect = antes.aspeto;
    camera.updateProjectionMatrix();
    get().setFrameloop('always');
    get().invalidate();
    video?.play().catch(() => {});
  }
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
