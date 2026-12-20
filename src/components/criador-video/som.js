/**
 * A música do criador de vídeo: três músicas feitas na hora com o
 * sintetizador do browser (Web Audio), por isso sem direitos de autor, ou um
 * ficheiro de som do computador da pessoa. Nada é enviado para o servidor.
 */

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { intervaloDaMusica } from '@/lib/excertoMusica';
import { forcaDoSom } from '@/lib/ritmoMusica';

const TAXA = 48000; // amostras por segundo: a dos codificadores de vídeo
const FIM = 0.5;    // segundos a baixar o som no fim

/* ─── Instrumentos ─────────────────────────────────────────────── */

const frequencia = nota => 440 * 2 ** ((nota - 69) / 12); // número da nota (69 = lá) → hertz

/** Uma nota com subida e descida suaves */
function nota(c, saida, { n, t, dura, onda = 'triangle', forca = 0.2, subida = 0.01, corte = 6000 }) {
  const som = c.createOscillator();
  const filtro = c.createBiquadFilter();
  const volume = c.createGain();
  som.type = onda;
  som.frequency.value = frequencia(n);
  filtro.frequency.value = corte;
  volume.gain.setValueAtTime(0, t);
  volume.gain.linearRampToValueAtTime(forca, t + subida);
  volume.gain.setValueAtTime(forca, t + Math.max(subida, dura * 0.6));
  volume.gain.linearRampToValueAtTime(0.0001, t + dura);
  som.connect(filtro).connect(volume).connect(saida);
  som.start(t);
  som.stop(t + dura);
}

function bombo(c, saida, t, forca = 0.9, grave = 45) {
  const som = c.createOscillator();
  const volume = c.createGain();
  som.frequency.setValueAtTime(grave * 3.4, t);
  som.frequency.exponentialRampToValueAtTime(grave, t + 0.11);
  volume.gain.setValueAtTime(forca, t);
  volume.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
  som.connect(volume).connect(saida);
  som.start(t);
  som.stop(t + 0.45);
}

function ruido(c) {
  const b = c.createBuffer(1, TAXA, TAXA);
  const dados = b.getChannelData(0);
  let x = 1; // ao acaso, mas sempre igual
  for (let i = 0; i < dados.length; i++) {
    x = (x * 16807) % 2147483647;
    dados[i] = (x / 2147483647) * 2 - 1;
  }
  return b;
}

/** Prato e palma: ruído só com uma parte das frequências */
function pancada(c, saida, sopro, t, { forca, dura, corte, tipo = 'highpass' }) {
  const som = c.createBufferSource();
  const filtro = c.createBiquadFilter();
  const volume = c.createGain();
  som.buffer = sopro;
  filtro.type = tipo;
  filtro.frequency.value = corte;
  volume.gain.setValueAtTime(forca, t);
  volume.gain.exponentialRampToValueAtTime(0.001, t + dura);
  som.connect(filtro).connect(volume).connect(saida);
  som.start(t, 0, dura);
}

/* ─── Músicas ──────────────────────────────────────────────────── */

const MUSICAS = {
  batida(c, saida, duracao) {
    const tempo = 60 / 122;
    const sopro = ruido(c);
    const baixo = [33, 33, 41, 36]; // lá, lá, fá, dó
    const acordes = [[57, 60, 64], [57, 60, 64], [53, 57, 60], [55, 60, 64]];
    for (let i = 0; i * tempo < duracao; i++) {
      const t = i * tempo;
      const compasso = Math.floor(i / 4) % 4;
      bombo(c, saida, t, 0.85);
      pancada(c, saida, sopro, t + tempo / 2, { forca: 0.16, dura: 0.07, corte: 7500 });
      if (i % 2) pancada(c, saida, sopro, t, { forca: 0.4, dura: 0.16, corte: 1700, tipo: 'bandpass' });
      for (const meio of [0.5, 0.75]) nota(c, saida, { n: baixo[compasso], t: t + tempo * meio, dura: tempo * 0.24, onda: 'sawtooth', forca: 0.2, corte: 500 });
      if (i % 4 === 0 || i % 4 === 3) acordes[compasso].forEach(n => nota(c, saida, { n: n + 12, t: t + tempo / 2, dura: 0.22, onda: 'square', forca: 0.045, corte: 2600 }));
    }
  },
  calma(c, saida, duracao) {
    const compasso = 60 / 76 * 4;
    const acordes = [[48, 55, 59, 64], [45, 52, 60, 67], [41, 53, 57, 64], [43, 55, 59, 62]];
    for (let i = 0; i * compasso < duracao; i++) {
      const acorde = acordes[i % 4];
      const t = i * compasso;
      acorde.forEach(n => nota(c, saida, { n, t, dura: compasso * 1.15, onda: 'triangle', forca: 0.13, subida: 0.6, corte: 1400 }));
      for (let j = 0; j < 8; j++) {
        nota(c, saida, { n: acorde[[1, 2, 3, 2, 1, 3, 2, 3][j]] + 12, t: t + (compasso / 8) * j, dura: 0.7, onda: 'sine', forca: 0.13 });
      }
    }
  },
  epica(c, saida, duracao) {
    const tempo = 60 / 92;
    const sopro = ruido(c);
    const acordes = [[38, 50, 57, 62, 65], [34, 46, 53, 58, 62], [41, 53, 57, 60, 65], [36, 48, 55, 60, 64]];
    for (let i = 0; i * tempo < duracao; i++) {
      const t = i * tempo;
      if (i % 4 === 0) {
        acordes[Math.floor(i / 4) % 4].forEach((n, j) => nota(c, saida, { n, t, dura: tempo * 4.1, onda: 'sawtooth', forca: j ? 0.06 : 0.14, subida: 0.12, corte: 1500 }));
        pancada(c, saida, sopro, t, { forca: 0.18, dura: 0.9, corte: 4500 });
      }
      const pancadas = [[0, 1], [0, 0.6], [0, 0.8, 0.5, 0.5], [0, 0.6, 0.5, 0.7, 0.75, 0.8]][i % 4];
      for (let j = 0; j < pancadas.length; j += 2) bombo(c, saida, t + tempo * pancadas[j], pancadas[j + 1], 38);
    }
  },
};

/** Prepara o som que a pré-visualização e a gravação partilham. */
async function desenhar({ musica, ficheiro, duracao, inicio, fim, repete }) {
  const c = new OfflineAudioContext(2, Math.ceil(duracao * TAXA), TAXA);
  const saida = c.createGain();
  const trecho = ficheiro && musica === 'ficheiro' ? intervaloDaMusica(inicio, fim, ficheiro.duration) : null;
  const termina = trecho && !repete ? Math.min(duracao, trecho.duracao) : duracao;
  saida.gain.setValueAtTime(0.9, 0);
  saida.gain.setValueAtTime(0.9, Math.max(0, termina - Math.min(FIM, termina / 2)));
  saida.gain.linearRampToValueAtTime(0, termina);
  const limite = c.createDynamicsCompressor(); // junta tudo sem passar do máximo
  saida.connect(limite).connect(c.destination);
  if (trecho) {
    const som = c.createBufferSource();
    som.buffer = ficheiro;
    som.loop = repete;
    som.loopStart = trecho.inicio;
    som.loopEnd = trecho.fim;
    som.connect(saida);
    som.start(0, trecho.inicio, termina);
  } else {
    MUSICAS[musica](c, saida, duracao);
  }
  return c.startRendering();
}

/** Abre um ficheiro de som do computador (MP3, WAV, M4A…) */
export async function abrirSom(ficheiro) {
  const c = new OfflineAudioContext(2, 1, TAXA);
  return c.decodeAudioData(await ficheiro.arrayBuffer());
}

/**
 * A música do vídeo, pronta a tocar e a gravar: { buffer, forca }, ou null.
 * forca(t) é a força do som nesse instante, de 0 a 1.
 */
export function useMusica(cena, ficheiro) {
  const t = useTranslations('criador.erros');
  const { musica, duracao, musicaInicio: inicio, musicaFim: fim, musicaRepete: repete } = cena;
  const pedido = useMemo(() => ({ musica, ficheiro, duracao, inicio, fim, repete }), [musica, ficheiro, duracao, inicio, fim, repete]);
  const [pronta, setPronta] = useState(null);
  const haMusica = musica === 'ficheiro' ? Boolean(ficheiro) : Object.hasOwn(MUSICAS, musica);
  useEffect(() => {
    if (!haMusica) return undefined;
    let ativo = true;
    // Espera um pouco: enquanto se arrasta a duração, não desenha a música a cada passo
    const espera = setTimeout(() => {
      desenhar(pedido)
        .then(buffer => { if (ativo) setPronta({ pedido, musica: { buffer, forca: forcaDoSom(buffer.getChannelData(0), TAXA) } }); })
        .catch(() => { if (ativo) setPronta({ pedido, erro: true }); });
    }, 150);
    return () => {
      ativo = false;
      clearTimeout(espera);
    };
  }, [haMusica, pedido]);
  const resultado = haMusica && pronta?.pedido === pedido ? pronta : null;
  return { musica: resultado?.musica ?? null, aPreparar: haMusica && !resultado, erro: resultado?.erro ? t('musica') : undefined };
}

/** Toca a música na pré-visualização */
export class Leitor {
  ativar() {
    this.contexto ??= new AudioContext();
    if (this.contexto.state !== 'running') this.contexto.resume().catch(() => {});
  }
  tocar(buffer, t, volume) {
    this.parar();
    this.ativar();
    this.som = this.contexto.createBufferSource();
    this.som.buffer = buffer;
    this.ganho = this.contexto.createGain();
    this.ganho.gain.value = volume;
    this.som.connect(this.ganho).connect(this.contexto.destination);
    this.som.start(0, Math.max(0, Math.min(t, buffer.duration)));
  }
  parar() {
    try { this.som?.stop(); } catch { /* já tinha parado */ }
    this.som?.disconnect();
    this.ganho?.disconnect();
    this.som = null;
    this.ganho = null;
  }
  fechar() {
    this.parar();
    this.contexto?.close().catch(() => {});
    this.contexto = null;
  }
}

/** Uma cópia do som com o volume escolhido, para o ficheiro de vídeo */
export function comVolume(buffer, volume) {
  const copia = new AudioBuffer({ length: buffer.length, numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate });
  for (let canal = 0; canal < buffer.numberOfChannels; canal++) {
    copia.copyToChannel(buffer.getChannelData(canal).map(x => x * volume), canal);
  }
  return copia;
}
