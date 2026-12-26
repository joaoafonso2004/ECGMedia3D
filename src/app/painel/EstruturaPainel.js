'use client';

/**
 * A estrutura do painel único: a barra lateral com o menu (das permissões
 * da pessoa e das partes ligadas no tipo, com os termos do tipo), o seletor
 * de entidade, o "ver como" do administrador da plataforma e a área
 * Plataforma. Os dados vêm do contexto (usePainel).
 */

import { Fragment, useEffect, useId } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import PainelEstrutura, { PainelAviso } from '@/components/painel/PainelEstrutura';
import { minuscula } from '@/lib/terminologia';
import { chaveDaPagina, tituloDaPagina } from '@/lib/painel';
import { usePainel } from './PainelContexto';

const SELECT =
  'h-9 max-w-[220px] truncate rounded-[10px] border border-linha-2 bg-superficie pl-3 pr-8 text-[14px] text-tinta ' +
  'focus:border-acao focus:outline-none focus:ring-3 focus:ring-acao/15';

/** Itens da área "Plataforma" (só o administrador da plataforma) */
const itensDaPlataforma = texto => [
  { divider: true },
  { secao: texto('plataforma') },
  { label: texto('entidades'), href: '/painel/plataforma/entidades', icone: 'edificio' },
  { label: texto('tipos'), href: '/painel/plataforma/tipos', icone: 'camadas' },
];

function SeletorEntidade() {
  const texto = useTranslations('painel.estrutura');
  const { entidades, entidade, mudarEntidade } = usePainel();
  const id = useId(); // a barra aparece duas vezes (computador e telemóvel)
  if (entidades.length < 2) return null;
  return (
    <>
      <label className="sr-only" htmlFor={id}>{texto('entidade')}</label>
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
  const texto = useTranslations('painel.estrutura');
  const { superadmin, funcoesDoTipo, verComo, setVerComo, termos } = usePainel();
  const id = useId();
  if (!superadmin || funcoesDoTipo.length === 0) return null;
  return (
    <>
      <label className="sr-only" htmlFor={id}>{texto('verPainelComo')}</label>
      <select
        id={id}
        className={SELECT}
        value={verComo?.slug ?? ''}
        onChange={e => setVerComo(e.target.value || null)}
      >
        <option value="">{texto('verComoAdministrador')}</option>
        {funcoesDoTipo.map(f => (
          <option key={f.slug} value={f.slug}>{texto('verComo', { funcao: termos[`funcao.${f.slug}`]?.singular ?? f.slug })}</option>
        ))}
      </select>
    </>
  );
}

/**
 * Põe o nome da página no separador do browser. Os nomes seguem os termos da
 * entidade, que só se sabem aqui. O sino junta-lhe o número de avisos por ler,
 * "(2) Disciplinas — ECGMedia3D", e esse número mantém-se.
 */
function TituloDoSeparador({ titulo }) {
  useEffect(() => {
    let contador = '';
    const por = () => {
      const [, escrito, resto] = document.title.match(/^(\(\d+\+?\)\s*)?(.*)$/s);
      // Com o nosso título, o contador é o que o sino lá pôs (ou tirou)
      if (escrito || resto === titulo) contador = escrito ?? '';
      if (resto !== titulo) document.title = contador + titulo;
    };
    por();
    // Ao mudar de página, o Next volta a pôr o título geral do site
    const observador = new MutationObserver(por);
    observador.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observador.disconnect();
  }, [titulo]);
  return null;
}

export default function EstruturaPainel({ children }) {
  const texto = useTranslations('painel.estrutura');
  const p = usePainel();
  const router = useRouter();
  const caminho = usePathname();

  useEffect(() => {
    if (p.semSessao) router.replace('/entrar');
  }, [p.semSessao, router]);

  if (p.aCarregar) return <PainelAviso>{texto('aCarregar')}</PainelAviso>;
  if (p.semSessao) return <PainelAviso>{texto('aRedirecionar')}</PainelAviso>;
  if (p.erro) return <PainelAviso>{texto('erro', { erro: p.erro })}</PainelAviso>;

  const itens = p.itens.map(i => (i.divisor
    ? { divider: true }
    : { label: i.rotulo, href: i.href, icone: i.icone, exato: i.href === '/painel' }));
  if (!p.entidade) itens.push({ label: texto('titulo'), href: '/painel', icone: 'grelha', exato: true });
  if (p.superadmin) itens.push(...itensDaPlataforma(texto));

  // Por baixo da marca: o tipo e a função principal ("Hospital · Diretor de serviço")
  const funcao = p.verComo ?? p.papel.atribuicoes[0]?.funcao;
  const nomeFuncao = funcao
    ? p.termos[`funcao.${funcao.slug}`]?.singular ?? funcao.slug
    : p.superadmin ? texto('administrador') : null;
  const area = [p.tipo && p.nomeDoTipo, nomeFuncao].filter(Boolean).join(' · ') || texto('titulo');

  return (
    <PainelEstrutura
      area={area}
      itens={itens}
      hrefNotificacoes="/painel/notificacoes"
      barra={<><SeletorEntidade /><SeletorVerComo /></>}
    >
      <TituloDoSeparador titulo={tituloDaPagina(caminho, itens, texto('titulo'))} />
      {p.verComo && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-acao/20 bg-acao/8 px-4 py-2.5 text-[14px] text-tinta md:px-8">
          <span>
            {texto.rich('aVerComo', {
              funcao: nomeFuncao, entidade: minuscula(p.termos.entidade.singular), genero: p.termos.entidade.genero,
              b: partes => <b>{partes}</b>,
            })}
          </span>
          <button type="button" onClick={() => p.setVerComo(null)} className="font-medium text-acao hover:underline">
            {texto('voltarAoMeu')}
          </button>
        </div>
      )}
      {/* Outra entidade: a página abre do zero (chaveDaPagina) */}
      <Fragment key={chaveDaPagina(caminho, p.entidade?.id_entidade)}>{children}</Fragment>
    </PainelEstrutura>
  );
}

