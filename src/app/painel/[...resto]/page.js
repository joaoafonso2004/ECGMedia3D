'use client';

/**
 * Caminhos do painel sem página própria: um item do menu a que a pessoa não
 * tem acesso nesta entidade, ou um endereço que não existe.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MENU_PAINEL } from '@/lib/menuPainel';
import { usePainel } from '../PainelContexto';

export default function SemPagina() {
  const pathname = usePathname();
  const p = usePainel();
  const item = MENU_PAINEL.find(i => i.href === pathname);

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
