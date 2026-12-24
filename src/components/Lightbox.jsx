'use client';

/* eslint-disable @next/next/no-img-element -- endereços externos (R2, Supabase, outros sites) */
import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { tipoMedia } from '@/lib/media';
import { IconeAnterior, IconeFechar, IconeSeguinte } from './Icones';

function APreparar() {
  const t = useTranslations('site.galeria');
  return <p className="text-sm text-white/70">{t('aPreparar')}</p>;
}

const VisualizadorModelo = dynamic(() => import('./VisualizadorModelo'), {
  ssr: false,
  loading: () => <APreparar />,
});

/**
 * Ficheiro aberto em ecrã inteiro, com o anterior e o seguinte.
 *
 * itens: [{ id, url, tipo, titulo, descricao, autor, video }]
 * Um trabalho com vídeo tem dois botões em cima: o próprio ficheiro e o vídeo.
 * Teclado: ← → mudam, Esc fecha. Toque: deslizar para o lado muda,
 * deslizar para baixo fecha (exceto nos modelos 3D, onde arrastar roda o modelo).
 */
export default function Lightbox({ itens, indice, onMudar, onFechar }) {
  const t = useTranslations('site.galeria');
  const comum = useTranslations('comum');
  const nomeTipo = useTranslations('comum.tipos');
  const item = itens[indice];
  const total = itens.length;
  // O que se vê deste item: o ficheiro ou o seu vídeo. Ao mudar de item, volta ao ficheiro.
  const [videoDe, setVideoDe] = useState(null);
  const verVideo = Boolean(item?.video) && videoDe === item.id;
  const tipoFicheiro = tipoMedia(item);
  const tipo = verVideo ? 'video' : tipoFicheiro;
  const url = verVideo ? item.video.url : item?.url;
  const fecharRef = useRef(null);
  const toqueInicial = useRef(null);

  const anterior = useCallback(() => onMudar((indice - 1 + total) % total), [indice, total, onMudar]);
  const seguinte = useCallback(() => onMudar((indice + 1) % total), [indice, total, onMudar]);

  /* Teclado */
  useEffect(() => {
    function tecla(e) {
      if (e.key === 'Escape') onFechar();
      else if (e.key === 'ArrowLeft' && total > 1) anterior();
      else if (e.key === 'ArrowRight' && total > 1) seguinte();
    }
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [anterior, seguinte, onFechar, total]);

  /* A página por trás não faz scroll; ao fechar, o foco volta ao que estava */
  useEffect(() => {
    const antes = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    fecharRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      antes?.focus?.();
    };
  }, []);

  function inicioToque(e) {
    if (tipo === 'modelo') return;
    const p = e.touches[0];
    toqueInicial.current = { x: p.clientX, y: p.clientY };
  }
  function fimToque(e) {
    const inicio = toqueInicial.current;
    toqueInicial.current = null;
    if (!inicio) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - inicio.x;
    const dy = p.clientY - inicio.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) && total > 1) {
      if (dx < 0) seguinte(); else anterior();
    } else if (dy > 80 && dy > Math.abs(dx)) {
      onFechar();
    }
  }

  if (!item) return null;
  const parar = e => e.stopPropagation();
  const nome = item.titulo || nomeTipo(tipo);
  // A descrição ocupa espaço em baixo: o ficheiro encolhe para caber tudo no ecrã
  const altura = item.descricao ? 'max-h-[calc(100dvh-320px)]' : 'max-h-[calc(100dvh-190px)]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={nome}
      onClick={onFechar}
      className="fixed inset-0 z-[100] flex flex-col bg-[#0b0904]/95 text-white backdrop-blur-sm"
    >
      {/* Barra de cima */}
      <div className="flex items-center justify-between px-4 py-3 sm:px-6" onClick={parar}>
        <span className="min-w-11 font-mono text-sm tabular-nums text-white/70">{indice + 1} / {total}</span>
        {item.video && (
          <div role="group" aria-label={t('oQueVer')} className="flex gap-1 rounded-full bg-white/10 p-1">
            {[false, true].map(video => (
              <button
                key={String(video)}
                type="button"
                aria-pressed={verVideo === video}
                onClick={() => setVideoDe(video ? item.id : null)}
                className={`h-9 rounded-full px-4 text-sm font-medium transition-colors ${verVideo === video ? 'bg-white text-[#0b0904]' : 'text-white/80 hover:text-white'}`}
              >
                {nomeTipo(video ? 'video' : tipoFicheiro)}
              </button>
            ))}
          </div>
        )}
        <button
          ref={fecharRef}
          type="button"
          onClick={onFechar}
          aria-label={comum('fechar')}
          className="grid size-11 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
        >
          <IconeFechar tamanho={20} />
        </button>
      </div>

      {/* Ficheiro */}
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-4 sm:px-20"
        onTouchStart={inicioToque}
        onTouchEnd={fimToque}
      >
        <div onClick={parar} className="flex max-h-full w-full max-w-5xl items-center justify-center">
          {tipo === 'imagem' && (
            <img key={url} src={url} alt={item.titulo ?? ''} className={`${altura} max-w-full rounded-lg object-contain`} />
          )}
          {tipo === 'video' && (
            <video key={url} src={url} controls autoPlay loop playsInline className={`${altura} max-w-full rounded-lg`} />
          )}
          {tipo === 'modelo' && (
            <VisualizadorModelo key={url} url={url} titulo={nome} escuro className={`${item.descricao ? 'h-[min(calc(100dvh-330px),640px)]' : 'h-[min(68dvh,640px)]'} w-full rounded-xl`} />
          )}
          {tipo === 'outro' && (
            <a href={url} target="_blank" rel="noopener noreferrer" className="botao">{t('abrirFicheiro')}</a>
          )}
        </div>

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={e => { parar(e); anterior(); }}
              aria-label={t('anterior')}
              className="absolute left-4 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20 sm:grid"
            >
              <IconeAnterior tamanho={22} />
            </button>
            <button
              type="button"
              onClick={e => { parar(e); seguinte(); }}
              aria-label={t('seguinte')}
              className="absolute right-4 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20 sm:grid"
            >
              <IconeSeguinte tamanho={22} />
            </button>
          </>
        )}
      </div>

      {/* Legenda */}
      <div className="px-4 pb-6 pt-4 text-center" onClick={parar}>
        <h2 className="text-lg font-semibold">{nome}</h2>
        {item.autor && <p className="mt-0.5 text-sm text-white/60">{t('submetidoPor', { autor: item.autor })}</p>}
        {item.descricao && (
          <p tabIndex={0} className="mx-auto mt-2 max-h-[4.5rem] max-w-2xl overflow-y-auto whitespace-pre-line text-sm leading-6 text-white/80 focus-visible:outline-1 focus-visible:outline-white/60">
            {item.descricao}
          </p>
        )}
        {total > 1 && (
          <div className="mt-3 flex items-center justify-center gap-3 sm:hidden">
            <button type="button" onClick={anterior} aria-label={t('anterior')} className="grid size-10 place-items-center rounded-full bg-white/10">
              <IconeAnterior tamanho={18} />
            </button>
            <span className="text-xs text-white/50">{tipo === 'modelo' ? t('dicaSetas') : t('dicaDeslizar')}</span>
            <button type="button" onClick={seguinte} aria-label={t('seguinte')} className="grid size-10 place-items-center rounded-full bg-white/10">
              <IconeSeguinte tamanho={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
