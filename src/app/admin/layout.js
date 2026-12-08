'use client';

/*
 * /admin: só ficam a entrada (/admin/login) e o criador de vídeo do
 * administrador da plataforma, até ser refeito (Fase 3). O resto passou
 * para o painel (/painel) e as páginas antigas redirecionam (next.config.mjs).
 */

import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import PainelEstrutura, { PainelAviso } from '@/components/painel/PainelEstrutura';

function IconGrid() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm11 0h7v7h-7v-7z" />
    </svg>
  );
}
function IconVideo() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round"
        d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 9.75v9A2.25 2.25 0 004.5 18.75z" />
    </svg>
  );
}

const NAV_ITEMS = [
  { label: 'Voltar ao painel', href: '/painel',              Icon: IconGrid },
  { label: 'Criador de vídeo', href: '/admin/video-creator', Icon: IconVideo },
];

export default function AdminLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const entrada = pathname === '/admin/login';
  const [acesso, setAcesso] = useState(null); // null: a verificar

  useEffect(() => {
    if (entrada) return;
    let ativo = true;
    (async () => {
      const supabase = createSupabaseBrowser();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push('/admin/login'); return; }
      const { data: superadmin } = await supabase.rpc('e_superadmin');
      if (!ativo) return;
      if (superadmin) setAcesso(true);
      else router.push('/painel');
    })();
    return () => { ativo = false; };
  }, [entrada, router]);

  // A entrada não tem menu
  if (entrada) return <>{children}</>;
  if (!acesso) return <PainelAviso>A verificar permissões…</PainelAviso>;

  return (
    <PainelEstrutura area="Administração" itens={NAV_ITEMS} hrefNotificacoes="/painel/notificacoes">
      {children}
    </PainelEstrutura>
  );
}
