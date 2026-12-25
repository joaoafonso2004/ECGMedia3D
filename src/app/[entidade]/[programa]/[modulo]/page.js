/** Página pública de um módulo (disciplina, serviço, equipa…): os projetos e os trabalhos aprovados. */

import { supabase } from '@/lib/supabase';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import Localizacao from '@/components/Localizacao';
import GaleriaModulo from '@/components/GaleriaModulo';
import { getEntidade, getPrograma, getModulo, getTermosDe, getAgrupamentos, idDaEntidade, metadadosEmFalta } from '@/lib/publico';
import { anoSemestre } from '@/lib/rotulos';
import { maiuscula, minuscula } from '@/lib/terminologia';
import { juntarCapas } from '@/lib/capas';
import { consultarComVideos } from '@/lib/videoDoTrabalho';

export const dynamic = 'force-dynamic'; // Força a atualização em tempo real sem cache estática

/* ─── Fetches ───────────────────────────────────────────────────── */

async function getProjetosDaDisciplina(idModulo) {
  const { data, error } = await supabase
    .from('projetos')
    .select('id_projetos, titulo, descricao, autores, projeto_url')
    .eq('id_modulo', idModulo)
    .order('id_projetos', { ascending: false });

  if (error) return [];
  return data || [];
}

/* Biblioteca da comunidade: só os trabalhos aprovados pelo gestor, cada um com o seu vídeo aprovado */
async function getBibliotecaComunidade(idModulo) {
  const { data } = await consultarComVideos(colunas => supabase
    .from('media_items')
    .select(colunas)
    .eq('id_modulo', idModulo)
    .eq('status', 'aprovado')
    .order('id_media_items', { ascending: false }), 'id_media_items, titulo, descricao, tipo, url, autor:id_autor (nome)');
  return (await juntarCapas(supabase, data)).itens; // as capas dos modelos 3D
}

/* ─── Metadata dinâmico ────────────────────────────────────────── */
export async function generateMetadata({ params }) {
  const { entidade: entidadeSlug, programa: programaSlug, modulo: moduloSlug } = await params;

  const entidade = await getEntidade(entidadeSlug);
  if (!entidade) return metadadosEmFalta();

  const programa = await getPrograma(idDaEntidade(entidade), programaSlug);
  if (!programa) return metadadosEmFalta();

  const [modulo, termos] = await Promise.all([
    getModulo(programa.id_programa, moduloSlug),
    getTermosDe(entidade),
  ]);
  if (!modulo) return metadadosEmFalta();

  const t = await getTranslations('site.modulo');
  return {
    title: `${modulo.nome} — ECGMedia3D`,
    description: modulo.descricao ?? t('descricao', {
      projetos: maiuscula(termos.projeto.plural),
      modulo: minuscula(termos.modulo.singular),
      genero: termos.modulo.genero,
      nome: modulo.nome,
    }),
  };
}

/* ─── Página ────────────────────────────────────────────────────── */
export default async function ModuloPage({ params, searchParams }) {
  const { entidade: entidadeSlug, programa: programaSlug, modulo: moduloSlug } = await params;
  const { ver } = await searchParams; // ?ver=<id>: abre esse trabalho (links da pesquisa)

  const entidade = await getEntidade(entidadeSlug);
  if (!entidade) notFound();

  const programa = await getPrograma(idDaEntidade(entidade), programaSlug);
  if (!programa) notFound();

  const modulo = await getModulo(programa.id_programa, moduloSlug);
  if (!modulo) notFound();

  const [projetos, comunidade, termos, agrup] = await Promise.all([
    getProjetosDaDisciplina(modulo.id_modulo),
    getBibliotecaComunidade(modulo.id_modulo),
    getTermosDe(entidade),
    getAgrupamentos(entidade),
  ]);

  const caminhoPrograma = `/${entidadeSlug}/${programaSlug}`;
  const periodo = anoSemestre(modulo.ano, modulo.semestre, agrup);

  return (
    <div className="min-h-screen bg-papel text-tinta">
      <SiteHeader atual="entidades" />

      <main className="contentor">
        {/* ── Cabeçalho do módulo ────────────────────────────────── */}
        <section className="border-b border-linha pb-8 pt-7">
          <Localizacao
            itens={[
              { href: `/${entidadeSlug}`, label: entidade.nome },
              { href: caminhoPrograma, label: programa.codigo ?? programa.nome },
              { label: modulo.nome },
            ]}
          />

          <div className="mt-6 flex flex-wrap items-center gap-2 text-[13px] font-medium text-cinza">
            {modulo.codigo && (
              <span className="rounded-md bg-mosaico px-2 py-0.5 font-mono text-xs text-tinta-2">{modulo.codigo}</span>
            )}
            {periodo && <span>{periodo}</span>}
          </div>
          <h1 className="mt-3 text-[clamp(34px,4.4vw,64px)] font-semibold leading-[1.04] tracking-[-0.04em] text-balance">
            {modulo.nome}
          </h1>
          {modulo.descricao && (
            <p className="mt-4 max-w-[62ch] text-[17px] text-tinta-2">{modulo.descricao}</p>
          )}
        </section>

        {/* ── Projetos e biblioteca ──────────────────────────────── */}
        <GaleriaModulo
          projetos={projetos}
          comunidade={comunidade}
          base={`${caminhoPrograma}/${moduloSlug}`}
          abrirId={ver}
          termos={termos}
        />
      </main>

      <SiteFooter />
    </div>
  );
}
