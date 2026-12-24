'use client';

/**
 * O vídeo de um trabalho no seu cartão: ao passar o rato, a capa dá lugar à
 * versão pequena do vídeo, sem som e em ciclo. Começa a meio, que é o instante
 * da capa nos estúdios, por isso não se vê um salto.
 * Só descarrega quando se passa o rato. No telemóvel, e para quem pediu menos
 * movimento no sistema, fica a capa.
 */

import { useEffect, useRef, useState } from 'react';

/** O tempo com o rato em cima antes de descarregar (atravessar a grelha não conta) */
const ESPERA_MS = 120;

/**
 * Devolve { aTocar, eventos }: os eventos vão para o cartão inteiro, e `aTocar`
 * é o endereço da versão pequena enquanto o rato lá estiver (ou null).
 */
export function useVideoDoCartao(video) {
  const url = video?.url_pequeno ?? null;
  const [dentro, setDentro] = useState(false);
  const espera = useRef(null);
  useEffect(() => () => clearTimeout(espera.current), []);

  const entrar = e => {
    if (!url || e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    clearTimeout(espera.current);
    espera.current = setTimeout(() => setDentro(true), ESPERA_MS);
  };
  const sair = () => {
    clearTimeout(espera.current);
    setDentro(false);
  };
  return { aTocar: dentro ? url : null, eventos: { onPointerEnter: entrar, onPointerLeave: sair } };
}

/** O vídeo por cima da capa; só aparece quando já está a tocar */
export default function VideoDoCartao({ url }) {
  const [visivel, setVisivel] = useState(false);
  return (
    <video
      src={url}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      tabIndex={-1}
      onLoadedMetadata={e => { e.currentTarget.currentTime = e.currentTarget.duration / 2; }}
      onSeeked={e => { e.currentTarget.play().catch(() => {}); }}
      onPlaying={() => setVisivel(true)}
      className={`absolute inset-0 size-full object-cover transition-opacity duration-200 ${visivel ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}
