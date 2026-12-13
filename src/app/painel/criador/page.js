'use client';

/**
 * Criador de vídeo: para quem tem a permissão "usar_criador_video" (item
 * "criador" do menu). O componente usa o three.js e o codificador de vídeo
 * do browser, por isso só é carregado no browser.
 */

import dynamic from 'next/dynamic';
import { Restrito } from '@/components/painel/Pagina';

const CriadorVideo = dynamic(() => import('@/components/criador-video/CriadorVideo'), {
  ssr: false,
  loading: () => <p className="p-4 text-sm text-cinza sm:p-8">A abrir o criador de vídeo…</p>,
});

export default function PaginaCriador() {
  return (
    <Restrito item="criador">
      <CriadorVideo />
    </Restrito>
  );
}
