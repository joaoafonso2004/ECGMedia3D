/**
 * As versões de um vídeo já gravado, para o guardar num trabalho: a que se vê
 * na página (até 1080p e dentro do limite de envio) e a pequena, sem som, que
 * toca no cartão. Partem do ficheiro gravado, e não da cena, que pode ter
 * mudado entretanto. Convertem-se no browser, com o Mediabunny.
 *
 * Os tamanhos e a qualidade decidem-se em lib/criadorVideo.js.
 */

import {
  BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output, Quality, WEBM, WebMOutputFormat, getFirstEncodableVideoCodec,
} from 'mediabunny';
import { FICHEIROS, versaoParaGuardar, versaoPequena } from '@/lib/criadorVideo';

// Só codecs que todos os browsers tocam: um cartão tem de funcionar em qualquer computador
const CODECS = { mp4: ['avc'], webm: ['vp9', 'vp8'] };

/** Converte o vídeo para esta versão ({ largura, altura, fps, bitrate }); com `som`, a música vai como está */
async function converter(blob, { largura, altura, fps, bitrate }, { ficheiros, som, onProgresso }) {
  let ficheiro = null, codec = null;
  for (const tipo of ficheiros) {
    codec = await getFirstEncodableVideoCodec(CODECS[tipo], { width: largura, height: altura });
    ficheiro = tipo;
    if (codec) break;
  }
  if (!codec) throw new Error('Este browser não converte o vídeo.');

  const input = new Input({ source: new BlobSource(blob), formats: [MP4, WEBM] });
  const output = new Output({
    format: ficheiro === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  try {
    const conversao = await Conversion.init({
      input,
      output,
      video: { width: largura, height: altura, fit: 'fill', frameRate: fps, codec, quality: new Quality({ bitrate }), keyFrameInterval: 1, forceTranscode: true },
      audio: som ? {} : { discard: true },
    });
    const perdidas = conversao.discardedTracks.filter(f => f.reason !== 'discarded_by_user');
    if (!conversao.isValid || perdidas.length) throw new Error('Este browser não converte o vídeo.');
    conversao.onProgress = onProgresso;
    await conversao.execute();
    return { blob: new Blob([output.target.buffer], { type: FICHEIROS.find(f => f.valor === ficheiro).mime }), ficheiro };
  } finally {
    input.dispose();
  }
}

/**
 * Prepara o vídeo para o trabalho e devolve { grande, pequeno }, dois ficheiros (File).
 *   gravado:    { blob, nome, ficheiro, largura, altura, fps, duracao, som }
 *   onProgresso: fração feita, de 0 a 1
 * O grande é o próprio ficheiro gravado, se já servir. O pequeno é null se o
 * browser não o conseguir fazer: o vídeo guarda-se na mesma, e o cartão fica com a capa.
 */
export async function prepararVersoes(gravado, onProgresso) {
  const { blob, nome, ficheiro, som } = gravado;
  const base = nome.replace(/\.[^.]+$/, '');
  const reduzida = versaoParaGuardar({ ...gravado, bytes: blob.size });
  const partes = reduzida ? 2 : 1;

  let grande = new File([blob], nome, { type: blob.type });
  if (reduzida) {
    const r = await converter(blob, reduzida, { ficheiros: [ficheiro], som, onProgresso: v => onProgresso?.(v / partes) });
    grande = new File([r.blob], nome, { type: r.blob.type });
  }
  const pequeno = await converter(grande, versaoPequena(gravado), {
    ficheiros: ['mp4', 'webm'], som: false, onProgresso: v => onProgresso?.((partes - 1 + v) / partes),
  }).then(r => new File([r.blob], `${base}-pequeno.${r.ficheiro}`, { type: r.blob.type }), () => null);
  return { grande, pequeno };
}
