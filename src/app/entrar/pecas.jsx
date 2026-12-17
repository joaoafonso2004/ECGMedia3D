'use client';

/**
 * Peças comuns às páginas de entrada (Entrar, criar conta e a palavra-passe
 * nova): o ecrã com o cartão ao centro, os estilos dos campos e as caixas de aviso.
 */

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MarcaRGB } from '@/components/SiteHeader';
import BotaoTema from '@/components/BotaoTema';
import SeletorIdioma from '@/components/SeletorIdioma';

export const CAMPO =
  'h-11 w-full rounded-[10px] border border-linha-2 bg-superficie px-3.5 text-[15px] text-tinta ' +
  'placeholder:text-cinza focus:border-acao focus:outline-none focus:ring-3 focus:ring-acao/15';

export const ROTULO = 'mb-1.5 block text-[13px] font-medium text-tinta-2';

export const BOTAO =
  'h-11 w-full rounded-[10px] bg-acao text-[15px] font-medium text-white transition-colors ' +
  'hover:bg-acao-escuro disabled:cursor-not-allowed disabled:opacity-60';

/** O ecrã de entrada: "Voltar ao site", o idioma e o tema em cima, e o cartão com a marca */
export function EcraEntrada({ titulo, texto, children }) {
  const t = useTranslations('site.entrada');
  return (
    <div className="flex min-h-dvh flex-col bg-papel text-tinta">
      <div className="contentor flex w-full items-center justify-between pt-5 md:pt-7">
        <Link href="/" className="inline-flex items-center gap-2 text-[15px] font-medium text-tinta-2 hover:text-tinta">
          <span aria-hidden="true">←</span> {t('voltar')}
        </Link>
        <div className="flex items-center gap-2.5">
          <SeletorIdioma />
          <BotaoTema />
        </div>
      </div>

      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-8 sm:items-center sm:pt-0">
        <div className="w-full max-w-[400px] rounded-2xl border border-linha bg-superficie p-6 shadow-[0_1px_2px_rgb(11_9_4/0.04),0_12px_32px_-12px_rgb(11_9_4/0.12)] sm:p-8">
          <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-tinta">
            <MarcaRGB />
            ECGMedia3D
          </Link>

          <h1 className="mt-5 text-[28px] font-semibold leading-tight tracking-tight">{titulo}</h1>
          <p className="mt-1 text-[15px] text-tinta-2">{texto}</p>

          {children}
        </div>
      </main>
    </div>
  );
}

/** Caixa de aviso: tipo 'erro' (vermelha, lida logo) ou 'ok' (verde) */
export function Aviso({ tipo, children }) {
  const erro = tipo === 'erro';
  return (
    <div
      role={erro ? 'alert' : 'status'}
      className={`flex gap-2.5 rounded-[10px] border px-3.5 py-3 text-[14px] text-tinta ${
        erro ? 'border-ecgm-r/35 bg-ecgm-r/5' : 'border-ecgm-g/35 bg-ecgm-g/5'}`}
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
           className={`mt-px shrink-0 ${erro ? 'text-ecgm-r' : 'text-ecgm-g'}`}>
        <path d={erro ? 'M6 6l12 12M18 6 6 18' : 'm5 12.5 4.5 4.5L19 7.5'} />
      </svg>
      <p>{children}</p>
    </div>
  );
}
