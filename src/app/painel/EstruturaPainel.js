'use client';

/**
 * A estrutura do painel único: a barra lateral com o menu (das permissões
 * da pessoa e das partes ligadas no tipo, com os termos do tipo), o seletor
 * de entidade, o "ver como" do administrador da plataforma e a área
 * Plataforma. Os dados vêm do contexto (usePainel).
 */

import { Fragment, useEffect, useId } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import PainelEstrutura, { PainelAviso } from '@/components/painel/PainelEstrutura';
import { minuscula } from '@/lib/terminologia';
import { chaveDaPagina } from '@/lib/painel';
import { usePainel } from './PainelContexto';

const SELECT =
  'h-9 max-w-[220px] truncate rounded-[10px] border border-linha-2 bg-superficie pl-3 pr-8 text-[14px] text-tinta ' +
  'focus:border-acao focus:outline-none focus:ring-3 focus:ring-acao/15';

/** Itens da área "Plataforma" (só o administrador da plataforma) */
const PLATAFORMA = [
  { divider: true },
  { secao: 'Plataforma' },
  { label: 'Entidades', href: '/painel/plataforma/entidades', icone: 'edificio' },
  { label: 'Tipos de entidade', href: '/painel/plataforma/tipos', icone: 'camadas' },
];

function SeletorEntidade() {
  const { entidades, entidade, mudarEntidade } = usePainel();
  const id = useId(); // a barra aparece duas vezes (computador e telemóvel)
  if (entidades.length < 2) return null;
  return (
    <>
      <label className="sr-only" htmlFor={id}>Entidade</label>
      <select
        id={id}
        className={SELECT}
        value={entidade?.slug ?? ''}
        onChange={e => mudarEntidade(e.target.value)}
      >
        {entidades.map(e => <option key={e.slug} value={e.slug}>{e.nome}</option>)}
      </select>
    </>
  );
}

/** O administrador da plataforma pode ver o menu como cada função do tipo o vê */
function SeletorVerComo() {
  const { superadmin, funcoesDoTipo, verComo, setVerComo, termos } = usePainel();
  const id = useId();
  if (!superadmin || funcoesDoTipo.length === 0) return null;
  return (
    <>
      <label className="sr-only" htmlFor={id}>Ver o painel como</label>
      <select
        id={id}
        className={SELECT}
        value={verComo?.slug ?? ''}
        onChange={e => setVerComo(e.target.value || null)}
      >
        <option value="">Ver como: administrador</option>
        {funcoesDoTipo.map(f => (
          <option key={f.slug} value={f.slug}>Ver como: {termos[`funcao.${f.slug}`]?.singular ?? f.slug}</option>
        ))}
      </select>
    </>
  );
}

export default function EstruturaPainel({ children }) {
  const p = usePainel();
  const router = useRouter();
  const caminho = usePathname();

  useEffect(() => {
    if (p.semSessao) router.replace('/admin/login');
  }, [p.semSessao, router]);

  if (p.aCarregar) return <PainelAviso>A carregar o painel…</PainelAviso>;
  if (p.semSessao) return <PainelAviso>A redirecionar…</PainelAviso>;
  if (p.erro) return <PainelAviso>Não foi possível carregar o painel: {p.erro}</PainelAviso>;

  const itens = p.itens.map(i => (i.divisor
    ? { divider: true }
    : { label: i.rotulo, href: i.href, icone: i.icone, exato: i.href === '/painel' }));
  if (!p.entidade) itens.push({ label: 'Painel', href: '/painel', icone: 'grelha', exato: true });
  if (p.superadmin) itens.push(...PLATAFORMA);

  // Por baixo da marca: o tipo e a função principal ("Hospital · Diretor de serviço")
  const funcao = p.verComo ?? p.papel.atribuicoes[0]?.funcao;
  const nomeFuncao = funcao
    ? p.termos[`funcao.${funcao.slug}`]?.singular ?? funcao.slug
    : p.superadmin ? 'Administrador da plataforma' : null;
  const area = [p.tipo?.nome, nomeFuncao].filter(Boolean).join(' · ') || 'Painel';

  return (
    <PainelEstrutura
      area={area}
      itens={itens}
      hrefNotificacoes="/painel/notificacoes"
      barra={<><SeletorEntidade /><SeletorVerComo /></>}
    >
      {p.verComo && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-acao/20 bg-acao/8 px-4 py-2.5 text-[14px] text-tinta md:px-8">
          <span>
            Estás a ver o painel como <b>{nomeFuncao}</b> {p.termos.entidade.genero === 'f' ? 'desta' : 'deste'}{' '}
            {minuscula(p.termos.entidade.singular)}. Só o menu muda: continuas a poder tudo.
          </span>
          <button type="button" onClick={() => p.setVerComo(null)} className="font-medium text-acao hover:underline">
            Voltar ao meu
          </button>
        </div>
      )}
      {/* Outra entidade: a página abre do zero (chaveDaPagina) */}
      <Fragment key={chaveDaPagina(caminho, p.entidade?.id_entidade)}>{children}</Fragment>
    </PainelEstrutura>
  );
}

