'use client';

/* Início do painel: as funções da pessoa na entidade, os números e o que espera por ela */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { minuscula, maiuscula, nesteTermo, oTermo } from '@/lib/terminologia';
import { ondeVale } from '@/lib/painel';
import { usePainel } from './PainelContexto';

const contagem = consulta => consulta.then(r => r.count ?? 0);

/** Os números da entidade e o que espera pela pessoa (sem mexer no estado) */
async function buscarNumeros({ idEntidade, idUtilizador, aprova, submete }) {
  const sb = createSupabaseBrowser();
  const { data: programas } = await sb.from('programa').select('id_programa').eq('id_entidade', idEntidade);
  const idsProgramas = (programas ?? []).map(p => p.id_programa);
  const { data: modulos } = idsProgramas.length
    ? await sb.from('modulo').select('id_modulo').in('id_programa', idsProgramas)
    : { data: [] };
  const idsModulos = (modulos ?? []).map(m => m.id_modulo);
  const contar = (tabela, filtros) => idsModulos.length
    ? contagem(filtros(sb.from(tabela).select('*', { count: 'exact', head: true }).in('id_modulo', idsModulos)))
    : Promise.resolve(0);

  const [projetos, aprovados, porAprovar, meusPendentes] = await Promise.all([
    contar('projetos', q => q),
    contar('media_items', q => q.eq('status', 'aprovado')),
    aprova ? contar('media_items', q => q.eq('status', 'pendente')) : Promise.resolve(null),
    submete
      ? contagem(sb.from('media_items').select('*', { count: 'exact', head: true }).eq('id_autor', idUtilizador).eq('status', 'pendente'))
      : Promise.resolve(null),
  ]);
  return { programas: idsProgramas.length, modulos: idsModulos.length, projetos, aprovados, porAprovar, meusPendentes };
}

function Numero({ valor, rotulo, href }) {
  const conteudo = (
    <>
      <b className="block text-3xl font-semibold tracking-tight tabular-nums text-tinta">{valor ?? '…'}</b>
      <span className="text-sm text-cinza">{rotulo}</span>
    </>
  );
  const cls = 'block rounded-xl border border-linha bg-superficie px-6 py-5';
  return href
    ? <Link href={href} className={`${cls} transition hover:border-linha-2 hover:shadow-sm`}>{conteudo}</Link>
    : <div className={cls}>{conteudo}</div>;
}

export default function PainelInicio() {
  const p = usePainel();
  const [numeros, setNumeros] = useState(null);

  const idEntidade = p.entidade?.id_entidade;
  const aprova = p.tem('aprovar_trabalhos') && p.config.aprovacao;
  const submete = p.tem('submeter_trabalhos');

  useEffect(() => {
    if (!idEntidade) return;
    let ativo = true;
    buscarNumeros({ idEntidade, idUtilizador: p.utilizador.id, aprova, submete })
      .then(n => { if (ativo) setNumeros(n); });
    return () => { ativo = false; };
  }, [idEntidade, p.utilizador.id, aprova, submete]);

  const t = p.termos;
  const primeiroNome = p.utilizador.nome.split(/\s+/)[0] || 'olá';

  if (!p.entidade) {
    return (
      <div className="mx-auto max-w-3xl p-4 sm:p-8">
        <h1 className="text-2xl font-bold text-tinta">Olá, {primeiroNome}</h1>
        <p className="mt-2 text-sm text-cinza">
          Ainda não pertences a nenhuma entidade. Quando alguém te der uma função, ela aparece aqui.
        </p>
      </div>
    );
  }

  // Plural com concordância: "1 trabalho por aprovar", "2 submissões por aprovar"
  const quantos = (n, termo) => `${n === 1 ? termo.singular : termo.plural}`;
  const n = numeros;

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <p className="text-sm text-cinza">{p.tipo?.nome ?? maiuscula(t.entidade.singular)} · {p.entidade.nome}</p>
      <h1 className="mt-1 text-2xl font-bold text-tinta">Olá, {primeiroNome}</h1>

      {/* As funções da pessoa nesta entidade */}
      <section aria-labelledby="titulo-funcoes" className="mt-6 rounded-xl border border-linha bg-superficie p-5">
        <h2 id="titulo-funcoes" className="text-sm font-semibold text-tinta">
          As tuas funções {nesteTermo(t.entidade)}
        </h2>
        {p.verComo ? (
          <p className="mt-2 text-sm text-cinza">
            A ver como <b className="font-medium text-tinta">{t[`funcao.${p.verComo.slug}`]?.singular ?? p.verComo.slug}</b>:
            o menu mostra só o que esta função pode fazer.
          </p>
        ) : p.papel.atribuicoes.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {p.papel.atribuicoes.map((a, i) => (
              <li key={i} className="rounded-full bg-mosaico px-3 py-1 text-sm text-tinta-2">
                <b className="font-medium text-tinta">{t[`funcao.${a.funcao.slug}`]?.singular ?? a.funcao.slug}</b>
                {' · '}{ondeVale(a, { programas: p.programas, modulos: p.modulos, entidade: p.entidade })}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-cinza">
            {p.superadmin
              ? `Não tens funções ${nesteTermo(t.entidade)}, mas, como administrador da plataforma, vês e geres tudo.`
              : `Ainda não tens funções ${nesteTermo(t.entidade)}. Fala com quem gere ${oTermo(t.entidade)}.`}
          </p>
        )}
      </section>

      {/* O que espera pela pessoa */}
      {(aprova || submete) && (
        <section aria-label="Por fazer" className="mt-6 grid gap-4 sm:grid-cols-2">
          {aprova && (
            <Numero
              valor={n?.porAprovar}
              rotulo={`${minuscula(quantos(n?.porAprovar, t.trabalho))} por aprovar`}
              href="/painel/aprovacoes"
            />
          )}
          {submete && (
            <Numero
              valor={n?.meusPendentes}
              rotulo={`${minuscula(quantos(n?.meusPendentes, t.trabalho))} ${
                (t.trabalho.genero === 'f' ? 'enviada' : 'enviado') + (n?.meusPendentes === 1 ? '' : 's')
              } por ti, à espera de aprovação`}
              href="/painel/trabalhos"
            />
          )}
        </section>
      )}

      {/* Os números da entidade, com os termos do tipo */}
      <section aria-label="Números" className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Numero valor={n?.programas} rotulo={minuscula(quantos(n?.programas, t.programa))} />
        <Numero valor={n?.modulos} rotulo={minuscula(quantos(n?.modulos, t.modulo))} />
        <Numero valor={n?.projetos} rotulo={minuscula(quantos(n?.projetos, t.projeto))} />
        <Numero
          valor={n?.aprovados}
          rotulo={`${minuscula(quantos(n?.aprovados, t.trabalho))} ${t.biblioteca.genero === 'f' ? 'na' : 'no'} ${minuscula(t.biblioteca.singular)}`}
        />
      </section>

      <p className="mt-8 text-sm">
        <Link href={`/${p.entidade.slug}`} className="font-medium text-acao hover:underline">
          Ver {oTermo(t.entidade)} no site →
        </Link>
      </p>
    </div>
  );
}
