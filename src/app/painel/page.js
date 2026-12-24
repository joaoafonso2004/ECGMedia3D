'use client';

/* Início do painel: as funções da pessoa na entidade, os números e o que espera por ela */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { minuscula } from '@/lib/terminologia';
import { ondeVale } from '@/lib/painel';
import { contarPedidos, semColunasDoVideo } from '@/lib/videoDoTrabalho';
import { usePainel } from './PainelContexto';

const contagem = consulta => consulta.then(r => r.count ?? 0);

/** Os pedidos à espera: um trabalho e o vídeo que foi com ele são um só */
async function contarPendentes(sb, filtro) {
  const consulta = colunas => filtro(sb.from('media_items').select(colunas).eq('status', 'pendente'));
  let r = await consulta('id_media_items, id_trabalho');
  if (semColunasDoVideo(r.error)) r = await consulta('id_media_items');
  return contarPedidos(r.data ?? []);
}

/** Os trabalhos aprovados, sem contar os vídeos à parte (sem a migração do vídeo, não há nada a descontar) */
async function contarAprovados(sb, idsModulos) {
  if (!idsModulos.length) return 0;
  const consulta = () => sb.from('media_items').select('*', { count: 'exact', head: true }).in('id_modulo', idsModulos).eq('status', 'aprovado');
  const r = await consulta().is('id_trabalho', null);
  return (r.error ? await consulta() : r).count ?? 0;
}

/** Os números da entidade e o que espera pela pessoa (sem mexer no estado) */
async function buscarNumeros({ idEntidade, idUtilizador, aprova, submete }) {
  const sb = createSupabaseBrowser();
  const { data: programas } = await sb.from('programa').select('id_programa').eq('id_entidade', idEntidade);
  const idsProgramas = (programas ?? []).map(p => p.id_programa);
  const { data: modulos } = idsProgramas.length
    ? await sb.from('modulo').select('id_modulo').in('id_programa', idsProgramas)
    : { data: [] };
  const idsModulos = (modulos ?? []).map(m => m.id_modulo);

  const [projetos, aprovados, porAprovar, meusPendentes] = await Promise.all([
    idsModulos.length ? contagem(sb.from('projetos').select('*', { count: 'exact', head: true }).in('id_modulo', idsModulos)) : 0,
    contarAprovados(sb, idsModulos),
    !aprova ? null : idsModulos.length ? contarPendentes(sb, q => q.in('id_modulo', idsModulos)) : 0,
    submete ? contarPendentes(sb, q => q.eq('id_autor', idUtilizador)) : null,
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
  const texto = useTranslations('painel.inicio');
  const estrutura = useTranslations('painel.estrutura');
  const textoFuncoes = useTranslations('painel.funcoes');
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
  const primeiroNome = p.utilizador.nome.trim().split(/\s+/)[0];
  const ola = primeiroNome ? texto('ola', { nome: primeiroNome }) : texto('olaSemNome');

  if (!p.entidade) {
    return (
      <div className="mx-auto max-w-3xl p-4 sm:p-8">
        <h1 className="text-2xl font-bold text-tinta">{ola}</h1>
        <p className="mt-2 text-sm text-cinza">{estrutura('semEntidadeTexto')}</p>
      </div>
    );
  }

  // Plural com concordância: "1 trabalho por aprovar", "2 submissões por aprovar"
  const quantos = (n, termo) => minuscula(n === 1 ? termo.singular : termo.plural);
  const n = numeros;
  const entidade = { entidade: minuscula(t.entidade.singular), genero: t.entidade.genero };

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <p className="text-sm text-cinza">{p.nomeDoTipo} · {p.entidade.nome}</p>
      <h1 className="mt-1 text-2xl font-bold text-tinta">{ola}</h1>

      {/* As funções da pessoa nesta entidade */}
      <section aria-labelledby="titulo-funcoes" className="mt-6 rounded-xl border border-linha bg-superficie p-5">
        <h2 id="titulo-funcoes" className="text-sm font-semibold text-tinta">
          {texto('funcoes', entidade)}
        </h2>
        {p.verComo ? (
          <p className="mt-2 text-sm text-cinza">
            {texto.rich('aVerComo', {
              funcao: t[`funcao.${p.verComo.slug}`]?.singular ?? p.verComo.slug,
              b: partes => <b className="font-medium text-tinta">{partes}</b>,
            })}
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
            {p.superadmin ? textoFuncoes('administrador', entidade) : textoFuncoes('nenhuma', entidade)}
          </p>
        )}
      </section>

      {/* O que espera pela pessoa */}
      {(aprova || submete) && (
        <section aria-label={texto('porFazer')} className="mt-6 grid gap-4 sm:grid-cols-2">
          {aprova && (
            <Numero
              valor={n?.porAprovar}
              rotulo={texto('porAprovar', { trabalhos: quantos(n?.porAprovar, t.trabalho) })}
              href="/painel/aprovacoes"
            />
          )}
          {submete && (
            <Numero
              valor={n?.meusPendentes}
              rotulo={n?.meusPendentes === 1
                ? texto('enviado', { trabalho: minuscula(t.trabalho.singular), genero: t.trabalho.genero })
                : texto('enviados', { trabalhos: minuscula(t.trabalho.plural), genero: t.trabalho.genero })}
              href="/painel/trabalhos"
            />
          )}
        </section>
      )}

      {/* Os números da entidade, com os termos do tipo */}
      <section aria-label={texto('numeros')} className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Numero valor={n?.programas} rotulo={quantos(n?.programas, t.programa)} />
        <Numero valor={n?.modulos} rotulo={quantos(n?.modulos, t.modulo)} />
        <Numero valor={n?.projetos} rotulo={quantos(n?.projetos, t.projeto)} />
        <Numero
          valor={n?.aprovados}
          rotulo={texto('naBiblioteca', {
            trabalhos: quantos(n?.aprovados, t.trabalho), biblioteca: minuscula(t.biblioteca.singular), genero: t.biblioteca.genero,
          })}
        />
      </section>

      <p className="mt-8 text-sm">
        <Link href={`/${p.entidade.slug}`} className="font-medium text-acao hover:underline">
          {texto('verNoSite', entidade)}
        </Link>
      </p>
    </div>
  );
}
