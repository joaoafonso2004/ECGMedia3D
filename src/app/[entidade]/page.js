/** Página pública de uma entidade: a apresentação e os seus programas com imagens dos projetos, com os termos do tipo da entidade. */

import { supabase } from '@/lib/supabase';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import Localizacao from '@/components/Localizacao';
import MosaicoPrograma from '@/components/MosaicoPrograma';
import { getTermosDe, metadadosEmFalta } from '@/lib/publico';
import { contar, ver, minuscula, maiuscula } from '@/lib/terminologia';
import { mosaicoDoPrograma } from '@/lib/capaDoProjeto';

/* ─── Fetches ───────────────────────────────────────────────────── */

async function getEntidade(slug) {
  const { data, error } = await supabase
    .from('entidade')
    .select('*')
    .eq('slug', slug)
    .single();

  if (error || !data) return null;
  return data;
}

/* Cada programa com os seus módulos e projetos, para as contagens e as imagens do cartão */
async function getProgramas(idEntidade) {
  const { data, error } = await supabase
    .from('programa')
    .select(`id_programa, nome, codigo, descricao,
      modulo ( id_modulo, modulo_media ( media_items ( tipo, url ) ),
        projetos ( id_projetos, titulo, projeto_url, media_items!id_projetos ( tipo, url ) ) )`)
    .eq('id_entidade', idEntidade)
    .order('nome', { ascending: true });

  if (error) {
    console.error('[Supabase] Erro ao carregar programas:', error.message);
    return [];
  }
  return (data ?? []).map(({ modulo, ...p }) => ({
    ...p,
    n_modulos: modulo.length,
    n_projetos: modulo.reduce((n, m) => n + m.projetos.length, 0),
    imagens: mosaicoDoPrograma(modulo),
  }));
}

/** "2 serviços · 4 projetos", sem os que são zero */
const resumo = (termos, modulos, projetos) => [
  modulos > 0 && contar(termos.modulo, modulos),
  projetos > 0 && contar(termos.projeto, projetos),
].filter(Boolean).join(' · ');

/* ─── Metadata dinâmico ────────────────────────────────────────── */
export async function generateMetadata({ params }) {
  const { entidade: slug } = await params;
  const entidade = await getEntidade(slug);
  if (!entidade) return metadadosEmFalta();
  const termos = await getTermosDe(entidade);
  return {
    title: `${entidade.nome} — ECGMedia3D`,
    description: entidade.descricao ?? `${maiuscula(termos.programa.plural)} — ${entidade.nome}`,
  };
}

/* ─── Página ────────────────────────────────────────────────────── */
export default async function EntidadePage({ params }) {
  const { entidade: slug } = await params;
  const t = await getTranslations('site.entidade');

  const entidade = await getEntidade(slug);
  if (!entidade) notFound();

  /* Usa id_entidade ou id — aceita ambas as convenções */
  const idEntidade = entidade.id_entidade ?? entidade.id;
  // Nomes dos níveis definidos para este tipo de entidade (Terminologia)
  const [programas, termos] = await Promise.all([
    getProgramas(idEntidade),
    getTermosDe(entidade),
  ]);
  const total = chave => programas.reduce((n, p) => n + p[chave], 0);

  return (
    <div className="min-h-screen bg-papel text-tinta">
      <SiteHeader atual="entidades" />

      <main className="contentor">
        {/* ── Cabeçalho da entidade ──────────────────────────────── */}
        <section className="border-b border-linha pb-8 pt-7">
          <Localizacao itens={[{ label: entidade.nome }]} />

          <p className="mt-6 text-[13px] font-medium text-cinza">{termos.entidade.singular}</p>
          <h1 className="mt-2 text-[clamp(34px,4vw,60px)] font-semibold leading-[1.05] tracking-[-0.035em] text-balance">
            {entidade.nome}
          </h1>
          {entidade.descricao && (
            <p className="mt-4 max-w-[60ch] text-lg text-tinta-2">{entidade.descricao}</p>
          )}
          <p className="mt-4 text-sm text-cinza">
            {[contar(termos.programa, programas.length), resumo(termos, total('n_modulos'), total('n_projetos'))].filter(Boolean).join(' · ')}
          </p>
        </section>

        {/* ── Programas ──────────────────────────────────────────── */}
        <section className="pt-8">
          {programas.length === 0 ? (
            <div className="rounded-xl border border-linha bg-superficie py-16 text-center">
              <p className="text-sm text-cinza">
                {t('semProgramas', {
                  programas: minuscula(termos.programa.plural),
                  entidade: minuscula(termos.entidade.singular),
                  genero: termos.entidade.genero,
                })}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {programas.map(p => (
                <Link
                  key={p.id_programa ?? p.codigo}
                  href={`/${slug}/${(p.codigo ?? '').toLowerCase()}`}
                  className="group flex flex-col overflow-hidden rounded-xl border border-linha bg-superficie
                             transition hover:border-acao hover:ring-3 hover:ring-acao/10"
                >
                  <MosaicoPrograma imagens={p.imagens} codigo={p.codigo} />
                  <span className="flex flex-1 flex-col p-5">
                    {p.codigo && <span className="font-mono text-xs font-medium text-cinza">{p.codigo}</span>}
                    <h2 className="mt-1 line-clamp-2 text-lg font-semibold leading-snug tracking-tight group-hover:text-acao">
                      {p.nome ?? p.codigo}
                    </h2>
                    {p.descricao && (
                      <span className="mt-1.5 line-clamp-2 text-[15px] text-tinta-2">{p.descricao}</span>
                    )}
                    <span className="mt-2 text-sm text-cinza">{resumo(termos, p.n_modulos, p.n_projetos)}</span>
                    <span className="mt-auto pt-4 text-[15px] font-medium text-acao">
                      {ver(termos.modulo)}{' '}
                      <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-1">→</span>
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
