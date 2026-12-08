'use client';

/**
 * Caminhos do painel sem página própria. O criador de vídeo abre o antigo
 * (o do administrador da plataforma ou o da área pessoal), porque só é
 * refeito na Fase 3. O resto não existe.
 */

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { MENU_PAINEL } from '@/lib/menuPainel';
import { usePainel } from '../PainelContexto';

/** O criador de vídeo antigo: [para o administrador da plataforma, para os outros] */
const CRIADOR_ANTIGO = ['/admin/video-creator', '/utilizador/video-creator'];

export default function SemPagina() {
  const pathname = usePathname();
  const router = useRouter();
  const p = usePainel();

  const item = MENU_PAINEL.find(i => i.href === pathname);
  const visivel = p.itens.some(i => i.href === pathname);
  const atalho = item?.id === 'criador' && visivel ? CRIADOR_ANTIGO[p.superadmin ? 0 : 1] : null;

  useEffect(() => {
    if (atalho) router.replace(atalho);
  }, [atalho, router]);

  if (atalho) return <p className="p-4 text-sm text-cinza sm:p-8">A abrir o criador de vídeo…</p>;

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-tinta">{item ? item.rotulo(p.termos, p.funcaoBase) : 'Página não encontrada'}</h1>
      <p className="mt-2 text-sm text-cinza">
        {item
          ? `Não tens acesso a esta parte${p.entidade ? ` em ${p.entidade.nome}` : ''}.`
          : 'Esta página não existe no painel.'}
      </p>
      <Link href="/painel" className="botao mt-4">Voltar ao painel</Link>
    </div>
  );
}
