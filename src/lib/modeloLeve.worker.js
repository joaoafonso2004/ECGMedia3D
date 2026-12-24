/* Alivia o modelo fora da página, para o formulário não prender (ver modeloLeve.js) */

import { aliviarModelo } from './modeloLeve.js';

/** A imagem em WebP, no máximo com `lado` píxeis; null se este browser não souber escrever WebP */
async function reduzirImagem(bytes, { mime, lado, qualidade }) {
  const imagem = await createImageBitmap(new Blob([bytes], { type: mime }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  try {
    const escala = Math.min(1, lado / Math.max(imagem.width, imagem.height));
    const tela = new OffscreenCanvas(Math.max(1, Math.round(imagem.width * escala)), Math.max(1, Math.round(imagem.height * escala)));
    const ctx = tela.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imagem, 0, 0, tela.width, tela.height);
    const blob = await tela.convertToBlob({ type: 'image/webp', quality: qualidade });
    return blob.type === 'image/webp' ? new Uint8Array(await blob.arrayBuffer()) : null;
  } finally {
    imagem.close();
  }
}

self.onmessage = async ({ data }) => {
  try {
    const leve = await aliviarModelo(new Uint8Array(data), { reduzirImagem: typeof OffscreenCanvas === 'undefined' ? null : reduzirImagem });
    self.postMessage({ leve }, leve ? [leve.buffer] : []);
  } catch (e) {
    self.postMessage({ erro: String(e?.message ?? e) });
  }
};
