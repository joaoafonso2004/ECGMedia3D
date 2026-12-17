/*
 * A capa de um modelo 3D, tirada no browser de quem submete: o modelo é encaixado no estúdio
 * escolhido como o Blender faz (tamanho, sítio, câmara no instante da capa) e sai um JPEG.
 * Não há servidor nem espera: demora um ou dois segundos, sobretudo a carregar o estúdio.
 */

import * as THREE from 'three';
import { FRAME_CAPA } from './comum';
import { abrirPalco } from './palco';

export const LARGURA_CAPA = 1280;
export const ALTURA_CAPA = 800;

/** Se demorar mais do que isto, desiste-se (o trabalho guarda-se sem capa) */
const LIMITE_MS = 45_000;

// Uma capa de cada vez: trocar de estúdio várias vezes seguidas não abre vários contextos WebGL
let fila = Promise.resolve();

/**
 * Tira a capa do modelo em `url` no estúdio `estudio` (um dos ESTUDIOS de lista.js).
 * `post` são os textos do Sai do post (os outros estúdios ignoram-nos).
 * Devolve { blob (JPEG), url (endereço local para mostrar já) }.
 */
export function gerarCapa(opcoes, { sinal } = {}) {
  const vez = fila.then(async () => {
    sinal?.throwIfAborted();
    let limite;
    try {
      const blob = await Promise.race([
        tirarCapa(opcoes),
        new Promise((_, falhar) => { limite = setTimeout(() => falhar(new Error('A capa demorou demasiado.')), LIMITE_MS); }),
      ]);
      sinal?.throwIfAborted();
      return { blob, url: URL.createObjectURL(blob) };
    } finally {
      clearTimeout(limite);
    }
  });
  fila = vez.catch(() => {});
  return vez;
}

async function tirarCapa({ url, estudio, post = null, largura = LARGURA_CAPA, altura = ALTURA_CAPA, qualidade = 0.88, quadro = FRAME_CAPA }) {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  let palco = null;
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(largura, altura, false);
    palco = await abrirPalco({ renderer, estudio, url });
    if (post) palco.mudar({ post }); // os textos do Sai do post (textosDoPost, em lista.js)
    palco.desenhar(quadro);
    return await new Promise((resolve, reject) => canvas.toBlob(
      b => (b ? resolve(b) : reject(new Error('Não foi possível tirar a capa.'))),
      'image/jpeg', qualidade));
  } finally {
    palco?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
