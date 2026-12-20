'use client';

/**
 * Criador de vídeo: para quem tem a permissão "usar_criador_video" (item
 * "criador" do menu). O componente usa o three.js e o codificador de vídeo
 * do browser, por isso só é carregado no browser.
 */

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Restrito } from '@/components/painel/Pagina';

function AAbrir() {
  const t = useTranslations('criador.geral');
  return <p className="p-4 text-sm text-cinza sm:p-8">{t('aAbrir')}</p>;
}

const CriadorVideo = dynamic(() => import('@/components/criador-video/CriadorVideo'), {
  ssr: false,
  loading: () => <AAbrir />,
});

export default function PaginaCriador() {
  return (
    <Restrito item="criador">
      <CriadorVideo />
    </Restrito>
  );
}
