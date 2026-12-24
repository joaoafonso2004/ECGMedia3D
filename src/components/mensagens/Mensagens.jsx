'use client';

/**
 * As mensagens em todo o site: o botão no canto e a janela. Só existem com
 * sessão iniciada; até lá, o código da janela nem é descarregado.
 */

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { escondeMensagens } from '@/lib/conversas';

const JanelaMensagens = dynamic(() => import('./JanelaMensagens'), { ssr: false });

export default function Mensagens() {
  const [eu, setEu] = useState(null);
  const caminho = usePathname();

  useEffect(() => {
    let ativo = true;
    const { data: { subscription } } = createSupabaseBrowser().auth.onAuthStateChange((_evento, sessao) => {
      setTimeout(() => { if (ativo) setEu(sessao?.user?.id ?? null); }, 0);
    });
    return () => { ativo = false; subscription.unsubscribe(); };
  }, []);

  if (!eu || escondeMensagens(caminho)) return null;
  return <JanelaMensagens key={eu} eu={eu} />;
}
