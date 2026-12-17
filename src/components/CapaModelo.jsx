'use client';

/* eslint-disable @next/next/no-img-element -- imagem do armazenamento ou endereço local blob: */
import { useEffect, useRef, useState } from 'react';
import { ESTUDIO_INICIAL, estudioDisponivel } from '@/lib/estudios/lista';

const imagens = new Map();
const LIMITE_IMAGENS = 24;

export default function CapaModelo({ item, className = '', children }) {
  const { url, capa_url, estudio } = item;
  return (
    <ImagemDoModelo key={JSON.stringify([url, capa_url, estudio])}
      url={url} guardada={capa_url} estudio={estudioDisponivel(estudio) ? estudio : ESTUDIO_INICIAL} className={className}>
      {children}
    </ImagemDoModelo>
  );
}

function ImagemDoModelo({ url, guardada, estudio, className, children }) {
  const [falhou, setFalhou] = useState(false);
  const [gerada, setGerada] = useState(null);
  const caixa = useRef(null);
  const buscar = url && (!guardada || falhou);

  useEffect(() => {
    if (!buscar) return;
    const controlo = new AbortController();
    const sinal = controlo.signal;
    const chave = JSON.stringify([url, estudio]);
    let local;
    let observador;

    async function tirar() {
      try {
        let blob = imagens.get(chave);
        if (blob) {
          local = URL.createObjectURL(blob);
        } else {
          const { gerarCapa } = await import('@/lib/estudios/capa');
          const resultado = await gerarCapa({ url, estudio, largura: 640, altura: 360 }, { sinal });
          blob = resultado.blob;
          local = resultado.url;
        }
        if (sinal.aborted) {
          URL.revokeObjectURL(local);
          return;
        }
        imagens.delete(chave);
        imagens.set(chave, blob);
        if (imagens.size > LIMITE_IMAGENS) imagens.delete(imagens.keys().next().value);
        setGerada(local);
      } catch {
        // Um modelo inválido ou um browser sem WebGL mantém o ícone no cartão.
      }
    }

    if (typeof IntersectionObserver !== 'undefined') {
      observador = new IntersectionObserver(([entrada]) => {
        if (!entrada.isIntersecting || sinal.aborted) return;
        observador.disconnect();
        tirar();
      });
      observador.observe(caixa.current);
    } else {
      tirar();
    }

    return () => {
      controlo.abort();
      observador?.disconnect();
      if (local) URL.revokeObjectURL(local);
    };
  }, [buscar, url, estudio]);

  if (guardada && !falhou) {
    return <img src={guardada} alt="" className={className} loading="lazy" onError={() => setFalhou(true)} />;
  }
  return (
    <span ref={caixa} className="block size-full">
      {gerada ? <img src={gerada} alt="" className={className} /> : children}
    </span>
  );
}
