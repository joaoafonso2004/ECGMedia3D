/** Página inicial: um projeto em 3D, os projetos em destaque, as entidades e a explicação de como funciona. */

import { supabase } from '@/lib/supabase';
import Link from 'next/link';
import Form from 'next/form';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import PalcoInicio from '@/components/inicio/PalcoInicio';
import CartaoDestaque from '@/components/inicio/CartaoDestaque';
import { getDestaques } from '@/lib/destaques';
import { getLinhasTerminologia, resolverTermos, contar, minuscula, publicado, publicados, verUm } from '@/lib/terminologia';
import { idiomaDoLocale } from '@/lib/idiomas';

// Gerada a cada visita: sem isto, o Next.js gerava-a uma vez no build e os
// números, as entidades e a terminologia só mudavam no deploy seguinte
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('site.meta');
  return { title: 'ECGMedia3D', description: t('inicio') };
}

/* ─── Fetch ─────────────────────────────────────────────────────── */
async function getEntidades() {
  // Tenta trazer o número de programas de cada entidade na mesma consulta
  const comContagem = await supabase
    .from('entidade')
    .select('id_entidade, nome, tipo, slug, programa(count)')
    .order('nome', { ascending: true });
  if (!comContagem.error) return { data: comContagem.data ?? [], error: null };

  const { data, error } = await supabase
    .from('entidade')
    .select('id_entidade, nome, tipo, slug')
    .order('nome', { ascending: true });

  if (error) {
    console.error('[Supabase] Erro ao carregar entidades:', error.message);
    return { data: [], error: error.message };
  }
  return { data: data ?? [], error: null };
}

async function contarLinhas(tabela) {
  const { count, error } = await supabase.from(tabela).select('*', { count: 'exact', head: true });
  return error ? null : count;
}

const numProgramas = e => e.programa?.[0]?.count;
const sigla = e => (e.slug ?? e.nome ?? '').toUpperCase().slice(0, 6);

/* "Como funciona": os textos estão nas mensagens, em site.inicio.como */
const PASSOS = ['explorar', 'ver', 'publicar'];

/* ─── Página ────────────────────────────────────────────────────── */
export default async function HomePage() {
  const t = await getTranslations('site.inicio');
  const formato = await getFormatter();
  const idioma = idiomaDoLocale(await getLocale());

  const [{ data: entidades, error }, programas, modulos, projetos, linhasTermos, destaques] = await Promise.all([
    getEntidades(), contarLinhas('programa'), contarLinhas('modulo'), contarLinhas('projetos'),
    getLinhasTerminologia(supabase, idioma), getDestaques(supabase),
  ]);

  // Totais da plataforma: juntam entidades de tipos diferentes, por isso usam as palavras neutras
  // do código (PADRAO); cada cartão usa os termos do tipo da sua entidade
  const geral = resolverTermos([], null, idioma);
  const termosDe = e => resolverTermos(linhasTermos, e, idioma);

  // Legenda no singular quando o número é 1 ("1 entidade")
  const legenda = (n, termo) => minuscula(n === 1 ? termo.singular : termo.plural);
  const numeros = [
    [error ? null : entidades.length, legenda(entidades.length, geral.entidade)],
    [programas, legenda(programas, geral.programa)],
    [modulos, legenda(modulos, geral.modulo)],
    [projetos, minuscula((projetos === 1 ? publicado : publicados)(geral.projeto))],
  ].filter(([n]) => typeof n === 'number');

  const comPalco = destaques.palco.length > 0;

  return (
    <div className="min-h-screen bg-papel text-tinta">
      <SiteHeader atual="inicio" />

      <main className="contentor">
        {/* ── Apresentação ───────────────────────────────────────── */}
        <section className={comPalco
          ? 'grid items-center gap-10 pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] lg:gap-14 lg:pt-14'
          : 'max-w-3xl pt-12 md:pt-20'}>
          <div>
            <p className="text-[13px] font-medium text-cinza">{t('etiqueta')}</p>
            <h1 className="mt-4 text-[clamp(36px,4.3vw,60px)] font-semibold leading-[1.03] tracking-[-0.035em] text-balance">
              {t('titulo')}
            </h1>
            <p className="mt-5 max-w-[54ch] text-[clamp(17px,1.25vw,19px)] text-tinta-2">
              {t('descricao')}
            </p>
            <Form action="/pesquisa" role="search" className="mt-7 flex max-w-xl gap-2.5">
              <label htmlFor="inicio-pesquisa" className="sr-only">{t('pesquisar')}</label>
              <span className="relative flex-1">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                     className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-cinza">
                  <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  id="inicio-pesquisa"
                  name="q"
                  type="search"
                  required
                  minLength={2}
                  autoComplete="off"
                  placeholder={t('procurar')}
                  className="h-12 w-full rounded-[10px] border border-linha-2 bg-superficie pl-10 pr-3 text-base text-tinta
                             placeholder:text-cinza focus:border-acao focus:outline-none focus:ring-3 focus:ring-acao/15"
                />
              </span>
              <button type="submit" className="botao-acao h-12 px-5">{t('pesquisar')}</button>
            </Form>
            <p className="mt-4 text-[15px] text-tinta-2">
              {t.rich('atalhos', {
                entidades: texto => <a href="#entidades" className="font-medium text-acao hover:underline">{texto}</a>,
                como: texto => <a href="#como-funciona" className="font-medium text-acao hover:underline">{texto}</a>,
              })}
            </p>
            {numeros.length > 0 && (
              <ul aria-label={t('numeros')} className="mt-8 flex flex-wrap gap-x-7 gap-y-2 text-[15px] text-tinta-2">
                {numeros.map(([n, legenda]) => (
                  <li key={legenda}>
                    <b className="mr-1 text-xl font-semibold tracking-tight text-tinta tabular-nums">{formato.number(n)}</b> {legenda}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {comPalco && <PalcoInicio destaques={destaques.palco} abrir={verUm(geral.projeto)} />}
        </section>

        {/* ── Projetos em destaque ──────────────────────────────── */}
        {destaques.cartoes.length > 0 && (
          <section aria-labelledby="destaques-titulo" className="pt-16 md:pt-24">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <h2 id="destaques-titulo" className="text-[clamp(24px,2.4vw,34px)] font-semibold tracking-[-0.028em]">{t('destaques.titulo')}</h2>
              <a href="#entidades" className="botao">{t('destaques.ver')}</a>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {destaques.cartoes.map(d => <CartaoDestaque key={d.id} destaque={d} />)}
            </div>
          </section>
        )}

        {/* ── Entidades ──────────────────────────────────────────── */}
        <section id="entidades" className="scroll-mt-24 pt-16 md:pt-24">
          <div className="mb-6">
            <h2 className="text-[clamp(24px,2.4vw,34px)] font-semibold tracking-[-0.028em]">{t('entidades.titulo')}</h2>
            <p className="mt-1.5 text-cinza">{t('entidades.descricao')}</p>
          </div>

          {error && (
            <div role="alert" className="mb-6 rounded-xl border border-ecgm-r/30 bg-ecgm-r/5 p-4">
              <p className="text-sm font-semibold text-ecgm-r">{t('entidades.erro')}</p>
              <p className="mt-1 break-all font-mono text-xs text-tinta-2">{error}</p>
            </div>
          )}

          {!error && entidades.length === 0 && (
            <p className="rounded-xl border border-linha bg-superficie py-16 text-center text-sm text-cinza">
              {t('entidades.vazio')}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {entidades.map(e => (
              <Link
                key={e.id_entidade ?? e.slug}
                href={`/${e.slug}`}
                className="group flex items-center gap-4 rounded-xl border border-linha bg-superficie p-3
                           transition hover:border-acao hover:ring-3 hover:ring-acao/10"
              >
                <span aria-hidden="true" className="grid size-20 shrink-0 place-items-center rounded-lg bg-mosaico font-mono text-sm font-medium text-tinta-2">
                  {sigla(e)}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold leading-snug tracking-tight group-hover:text-acao">{e.nome}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-cinza">
                    {e.tipo && (
                      <span className="rounded-full bg-acao/10 px-2 py-0.5 text-xs font-medium text-acao">{termosDe(e).entidade.singular}</span>
                    )}
                    {typeof numProgramas(e) === 'number' && contar(termosDe(e).programa, numProgramas(e))}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* ── Como funciona ──────────────────────────────────────── */}
        <section id="como-funciona" className="scroll-mt-24 pt-16 md:pt-24">
          <h2 className="text-[clamp(24px,2.4vw,34px)] font-semibold tracking-[-0.028em]">{t('como.titulo')}</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {PASSOS.map((p, i) => (
              <li key={p} className="rounded-xl border border-linha bg-superficie p-6">
                <span className="mb-4 grid size-8 place-items-center rounded-full bg-acao text-sm font-semibold text-white">{i + 1}</span>
                <h3 className="text-lg font-semibold tracking-tight">{t(`como.${p}.titulo`)}</h3>
                <p className="mt-2 text-[15px] text-tinta-2">{t(`como.${p}.texto`)}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ── Área reservada ─────────────────────────────────────── */}
        <section className="mt-16 flex flex-col items-start justify-between gap-6 rounded-2xl bg-tinta p-7 text-papel md:mt-24 md:flex-row md:items-center md:p-11">
          <div>
            <h2 className="text-[clamp(24px,2.4vw,34px)] font-semibold tracking-[-0.028em]">{t('area.titulo')}</h2>
            <p className="mt-2 max-w-[60ch] text-papel/70">
              {t('area.texto')}
            </p>
          </div>
          <Link href="/entrar" className="botao">{t('area.entrar')}</Link>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
