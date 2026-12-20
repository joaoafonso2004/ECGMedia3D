'use client';

import { useTranslations } from 'next-intl';

// [teclas, ação]: sem teclas, o nome delas também muda com o idioma (criador.atalhos.teclas)
const ATALHOS = [
  ['G', 'mover'],
  ['R', 'rodar'],
  ['S', 'escalar'],
  ['X / Y / Z', 'eixo'],
  [null, 'confirmar'],
  [null, 'cancelar'],
  ['Shift + D / Ctrl + D', 'duplicar'],
  ['X / Delete / Backspace', 'retirar'],
  ['I', 'marcar'],
  [null, 'duracao'],
  [null, 'esticar'],
  [null, 'ver'],
  ['Ctrl + Z', 'anular'],
  ['Ctrl + Shift + Z / Ctrl + Y', 'refazer'],
  ['Ctrl + S', 'guardar'],
  ['?', 'mostrar'],
];

export default function AjudaAtalhos({ ref }) {
  const t = useTranslations('criador.atalhos');
  return (
    <dialog ref={ref} aria-labelledby="atalhos-criador-titulo"
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-linha bg-superficie p-5 text-tinta shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between gap-3">
        <h2 id="atalhos-criador-titulo" className="font-semibold">{t('titulo')}</h2>
        <form method="dialog">
          <button type="submit" className="botao h-8 px-3 text-xs" autoFocus>{t('fechar')}</button>
        </form>
      </div>
      <p className="mt-2 text-sm text-cinza">{t('intro')}</p>
      <dl className="mt-3 divide-y divide-linha text-sm">
        {ATALHOS.map(([teclas, acao]) => (
          <div className="grid gap-1 py-1.5 sm:grid-cols-[12.5rem_1fr]" key={acao}>
            <dt><kbd className="rounded border border-linha bg-papel px-1.5 py-0.5 text-xs text-tinta">{teclas ?? t(`teclas.${acao}`)}</kbd></dt>
            <dd className="text-tinta-2">{t(`acoes.${acao}`)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-cinza">{t('notaMac')}</p>
      <p className="mt-2 text-xs text-cinza">{t('notaLinha')}</p>
    </dialog>
  );
}
