/** Rodapé das páginas públicas. */

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MarcaRGB } from './SiteHeader';

export default function SiteFooter() {
  const t = useTranslations('site.rodape');

  return (
    <footer className="mt-24 border-t border-linha bg-superficie">
      <div className="contentor grid gap-7 pt-12 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-tinta">
            <MarcaRGB />
            ECGMedia3D
          </Link>
          <p className="mt-3 max-w-[36ch] text-[15px] text-tinta-2">
            {t('descricao')}
          </p>
        </div>
        <div>
          <h2 className="mb-2.5 text-[13px] font-medium text-cinza">{t('explorar')}</h2>
          <Link href="/#entidades" className="block py-1 text-[15px] text-tinta-2 hover:text-acao">{t('entidades')}</Link>
          <Link href="/#como-funciona" className="block py-1 text-[15px] text-tinta-2 hover:text-acao">{t('comoFunciona')}</Link>
        </div>
        <div>
          <h2 className="mb-2.5 text-[13px] font-medium text-cinza">{t('plataforma')}</h2>
          <Link href="/entrar" className="block py-1 text-[15px] text-tinta-2 hover:text-acao">{t('entrar')}</Link>
        </div>
      </div>
      <div className="contentor mt-10 flex flex-wrap justify-between gap-4 border-t border-linha py-5 text-[13px] text-cinza">
        <span className="inline-flex items-baseline gap-2.5">
          <b className="text-[19px] font-bold tracking-tight text-tinta">unipvc</b>
          {t('credito')}
        </span>
        <span>© {new Date().getFullYear()} ECGMedia3D</span>
      </div>
    </footer>
  );
}
