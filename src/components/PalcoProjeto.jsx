'use client';

/* eslint-disable @next/next/no-img-element -- endereços externos (R2, Supabase, outros sites) */
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { tipoDoUrl } from '@/lib/media';
import { CENARIOS, CENARIO_INICIAL } from '@/lib/cenarios';
import { IconeCubo } from './Icones';

const VisualizadorModelo = dynamic(() => import('./VisualizadorModelo'), {
  ssr: false,
  loading: () => <div className="size-full bg-mosaico" />,
});

/**
 * Recurso principal da página do projeto.
 * Com modelo 3D: visualizador, com a escolha do cenário por baixo (a imagem do projeto fica como alternativa).
 * Sem modelo: a imagem ou o vídeo do projeto.
 */
export default function PalcoProjeto({ modelo = null, capa = null, titulo }) {
  const t = useTranslations('site.projeto');
  const nomeCenario = useTranslations('site.cenarios');
  const [cenario, setCenario] = useState(CENARIO_INICIAL);
  const caixa = 'aspect-[4/3] w-full overflow-hidden sm:rounded-xl sm:border sm:border-linha';
  const tipoCapa = tipoDoUrl(capa);

  if (modelo) {
    return (
      <>
        <VisualizadorModelo
          key={modelo}
          url={modelo}
          imagem={tipoCapa === 'imagem' ? capa : null}
          titulo={t('modelo', { titulo })}
          cenario={cenario}
          className={caixa}
        />
        <div role="group" aria-label={nomeCenario('titulo')} className="mt-3 flex flex-wrap items-center gap-2 px-4 sm:px-0">
          <span className="mr-1 text-sm text-cinza">{nomeCenario('titulo')}</span>
          {CENARIOS.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCenario(c.id)}
              aria-pressed={cenario === c.id}
              className={`inline-flex h-11 items-center gap-2 rounded-lg border px-3.5 text-[15px] font-medium transition-colors
                          ${cenario === c.id ? 'border-tinta bg-tinta text-papel' : 'border-linha-2 bg-superficie text-tinta hover:border-tinta'}`}
            >
              <span aria-hidden="true" className="size-4 rounded-full border border-current/40" style={{ backgroundColor: c.fundo }} />
              {nomeCenario(c.id)}
            </button>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className={`relative bg-mosaico ${caixa}`}>
      {tipoCapa === 'imagem' && <img src={capa} alt={titulo} className="size-full object-cover" />}
      {tipoCapa === 'video' && (
        <video src={capa} className="size-full object-cover" controls autoPlay muted loop playsInline />
      )}
      {(!tipoCapa || tipoCapa === 'modelo') && (
        <span aria-hidden="true" className="absolute inset-0 grid place-items-center text-tinta/25">
          <IconeCubo tamanho={56} espessura={1.1} />
        </span>
      )}
    </div>
  );
}
