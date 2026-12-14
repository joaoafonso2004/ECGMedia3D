'use client';

import { Fragment, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { IDIOMAS, NOMES_IDIOMAS, guardarIdioma, idiomaDoLocale } from '@/lib/idiomas';

/**
 * Seletor PT | EN (maquete B07). Guarda a escolha num cookie e volta a pedir
 * a página ao servidor, que a devolve no outro idioma. O endereço não muda,
 * e o que estiver escrito num formulário também não se perde.
 */
export default function SeletorIdioma({ className = '' }) {
  const t = useTranslations('comum');
  const atual = idiomaDoLocale(useLocale());
  const router = useRouter();
  const [aMudar, iniciar] = useTransition();

  function mudar(idioma) {
    if (idioma === atual) return;
    guardarIdioma(idioma);
    iniciar(() => router.refresh());
  }

  return (
    <div role="group" aria-label={t('idioma')} aria-busy={aMudar} className={`flex shrink-0 items-center ${aMudar ? 'opacity-60' : ''} ${className}`}>
      {IDIOMAS.map((idioma, i) => (
        <Fragment key={idioma}>
          {i > 0 && <span aria-hidden="true" className="h-3.5 w-px bg-linha-2" />}
          <button
            type="button"
            lang={idioma}
            title={NOMES_IDIOMAS[idioma]}
            aria-label={NOMES_IDIOMAS[idioma]}
            aria-pressed={idioma === atual}
            onClick={() => mudar(idioma)}
            className={`h-10 px-2 text-sm transition-colors ${idioma === atual ? 'font-semibold text-tinta' : 'text-tinta-2 hover:text-tinta'}`}
          >
            {idioma.toUpperCase()}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
