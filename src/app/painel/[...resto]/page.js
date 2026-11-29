'use client';

/**
 * Partes do menu que ainda não passaram para o painel novo: diz isso e
 * leva à página equivalente do painel antigo. Sai quando todas passarem.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MENU_PAINEL } from '@/lib/menuPainel';
import { usePainel } from '../PainelContexto';

/** A página do painel antigo que faz o mesmo: [para o superadmin, para os outros] */
const ANTIGAS = {
  aprovacoes:     ['/gestor/aprovacoes', '/gestor/aprovacoes'],
  meus_trabalhos: ['/utilizador/biblioteca', '/utilizador/biblioteca'],
  biblioteca:     ['/utilizador/biblioteca', '/utilizador/biblioteca'],
  programas:      ['/admin/programas', '/admin/programas'],
  modulos:        ['/admin/disciplinas', '/gestor/disciplinas'],
  projetos:       ['/admin/projetos', '/gestor/projetos'],
  membros:        ['/admin/utilizadores', '/gestor/utilizadores'],
  modelos:        ['/admin/modelos', '/gestor/modelos'],
  videos:         ['/admin/videos', '/gestor/videos'],
  criador:        ['/admin/video-creator', '/utilizador/video-creator'],
  entidade:       ['/admin/entidades', '/admin/entidades'],
  termos:         ['/admin/terminologia', '/admin/terminologia'],
  perfil:         ['/utilizador/perfil', '/utilizador/perfil'],
};

export default function AindaNoPainelAntigo() {
  const pathname = usePathname();
  const p = usePainel();

  const item = MENU_PAINEL.find(i => i.href === pathname);
  const visivel = p.itens.find(i => i.href === pathname);
  const titulo = item ? item.rotulo(p.termos, p.funcaoBase) : 'Página';
  const antiga = item && ANTIGAS[item.id]?.[p.superadmin ? 0 : 1];

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-tinta">{titulo}</h1>
      {!item ? (
        <p className="mt-2 text-sm text-cinza">Esta página não existe no painel.</p>
      ) : !visivel ? (
        <p className="mt-2 text-sm text-cinza">Não tens acesso a esta parte {p.entidade ? `em ${p.entidade.nome}` : ''}.</p>
      ) : (
        <div className="mt-4 rounded-xl border border-linha bg-superficie p-5">
          <p className="text-sm text-tinta-2">
            Esta parte ainda está a passar para o painel novo. Por agora, abre-a no painel antigo.
          </p>
          {antiga && <Link href={antiga} className="botao mt-4">Abrir no painel antigo →</Link>}
        </div>
      )}
    </div>
  );
}
