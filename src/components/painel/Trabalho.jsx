'use client';

/* eslint-disable @next/next/no-img-element -- endereços externos (Supabase, R2, outros sites) */

/*
 * Peças de um trabalho no painel, usadas nas Aprovações e em "Os meus
 * trabalhos": o estado, a miniatura e a pré-visualização do ficheiro.
 */

import dynamic from 'next/dynamic';
import { useFormatter, useTranslations } from 'next-intl';
import { tipoMedia } from '@/lib/media';
import { IconeCubo, IconePlay, IconeImagem } from '@/components/Icones';
import CapaModelo from '@/components/CapaModelo';

const VisualizadorModelo = dynamic(() => import('@/components/VisualizadorModelo'), {
  ssr: false,
  loading: () => <div className="size-full bg-mosaico" />,
});

/** data(d) → "14/12/2026" ('' se não houver data) */
export function useData() {
  const formato = useFormatter();
  return d => (d ? formato.dateTime(new Date(d), { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
}

const ESTILO_ESTADO = {
  pessoal: 'border-linha-2 text-cinza',
  pendente: 'border-amber-500/40 text-amber-700 dark:text-amber-300',
  aprovado: 'border-ecgm-g/40 text-ecgm-g',
  rejeitado: 'border-ecgm-r/40 text-ecgm-r',
};

const SIMBOLO_ESTADO = {
  pessoal: <circle cx="8" cy="8" r="4.5" />,
  pendente: <><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.2l2 1.3" /></>,
  aprovado: <path d="m3.5 8.5 3 3 6-7" />,
  rejeitado: <path d="m4.5 4.5 7 7m0-7-7 7" />,
};

/** O nome do estado segue o género do termo do trabalho ("Aprovada" num hospital) */
export function Estado({ estado, t }) {
  const texto = useTranslations('painel.trabalho');
  if (!ESTILO_ESTADO[estado]) return null;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${ESTILO_ESTADO[estado]}`}>
      <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {SIMBOLO_ESTADO[estado]}
      </svg>
      {texto(`estados.${estado}`, { genero: t.genero })}
    </span>
  );
}

/** Miniatura quadrada (listas) */
export function Miniatura({ item }) {
  const tipo = tipoMedia(item);
  return (
    <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-mosaico text-cinza">
      {tipo === 'imagem' && item.url
        ? <img src={item.url} alt="" className="size-full object-cover" loading="lazy" />
        : tipo === 'modelo' ? <CapaModelo item={item} className="size-full object-cover">
          <span className="grid size-full place-items-center"><IconeCubo tamanho={24} /></span>
        </CapaModelo>
        : tipo === 'video' ? <IconePlay tamanho={22} /> : <IconeImagem tamanho={22} />}
    </div>
  );
}

/** Capa larga (cartões): a imagem, o primeiro fragmento do vídeo, a capa do modelo 3D (ou o cubo, se não tiver) */
export function Capa({ item }) {
  const texto = useTranslations('painel.trabalho');
  const comum = useTranslations('comum');
  const tipo = tipoMedia(item);
  if (tipo === 'imagem' && item.url) {
    return <img src={item.url} alt="" className="size-full object-cover" loading="lazy" />;
  }
  if (tipo === 'video' && item.url) {
    return <video src={`${item.url}#t=0.001`} preload="metadata" muted playsInline className="size-full object-cover" />;
  }
  if (tipo === 'modelo') {
    return (
      <CapaModelo item={item} className="size-full object-cover">
        <span className="flex size-full flex-col items-center justify-center gap-2 text-cinza">
          <IconeCubo tamanho={34} />
          <span className="text-xs">{comum('tipos.modelo')}</span>
        </span>
      </CapaModelo>
    );
  }
  return (
    <span className="flex size-full flex-col items-center justify-center gap-2 text-cinza">
      <IconeImagem tamanho={30} />
      <span className="text-xs">{texto('semPrevisualizacao')}</span>
    </span>
  );
}

/** O ficheiro em grande: modelo 3D (roda com o rato), vídeo ou imagem */
export function Previsualizacao({ item }) {
  const texto = useTranslations('painel.trabalho');
  const tipo = tipoMedia(item);
  const caixa = 'aspect-[4/3] w-full overflow-hidden rounded-xl border border-linha bg-mosaico';
  if (!item.url) return <div className={`${caixa} grid place-items-center text-sm text-cinza`}>{texto('semFicheiro')}</div>;
  if (tipo === 'modelo') return <VisualizadorModelo key={item.url} url={item.url} titulo={texto('modelo', { titulo: item.titulo ?? '' })} className={caixa} />;
  if (tipo === 'video') return <video key={item.url} src={item.url} className={`${caixa} object-contain`} controls playsInline />;
  return <img src={item.url} alt={item.titulo ?? ''} className={`${caixa} object-contain`} />;
}
