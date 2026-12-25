/**
 * Consultas partilhadas pelas páginas públicas da hierarquia
 * (entidade → programa → módulo → projeto).
 *
 * `cache` evita repetir a mesma consulta no generateMetadata e na página
 * durante o mesmo pedido.
 */

import { cache } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import { supabase } from '@/lib/supabase';
import { getLinhasTerminologia, getTermos, resolverTermos } from '@/lib/terminologia';
import { agrupamentos, anoSemestre } from '@/lib/rotulos';
import { idiomaDoLocale } from '@/lib/idiomas';
import { imagemDoProjeto } from '@/lib/capaDoProjeto';

/** O código vem do URL: % e _ não podem funcionar como curingas no ilike */
const literal = texto => String(texto).replace(/[\\%_]/g, '\\$&');

/** Os metadados de um endereço que não existe (o título da página 404) */
export async function metadadosEmFalta() {
  const t = await getTranslations('site.erros');
  return { title: `${t('naoEncontrada')} — ECGMedia3D` };
}

export const idDaEntidade = entidade => entidade?.id_entidade ?? entidade?.id;

export const getEntidade = cache(async slug => {
  const { data, error } = await supabase.from('entidade').select('*').eq('slug', slug).maybeSingle();
  return error ? null : data;
});

/** O código no URL está em minúsculas ('ecgm'); na base de dados pode estar 'ECGM' */
export const getPrograma = cache(async (idEntidade, codigo) => {
  const { data, error } = await supabase
    .from('programa')
    .select('id_programa, nome, codigo, descricao, id_entidade')
    .eq('id_entidade', idEntidade)
    .ilike('codigo', literal(codigo))
    .maybeSingle();
  return error ? null : data;
});

/** Aceita o id numérico (links do site) ou o código do módulo */
export const getModulo = cache(async (idPrograma, parametro) => {
  const id = Number(parametro);
  const consulta = supabase.from('modulo').select('*').eq('id_programa', idPrograma);
  const { data, error } = Number.isFinite(id)
    ? await consulta.eq('id_modulo', id).maybeSingle()
    : await consulta.ilike('codigo', literal(parametro)).maybeSingle();
  return error ? null : data;
});

/** Os termos da entidade, no idioma escolhido no site */
export const getTermosDe = cache(async entidade => getTermos(supabase, entidade, idiomaDoLocale(await getLocale())));

/** Os agrupamentos dos módulos (ano e semestre, piso…), conforme o tipo da entidade */
export const getAgrupamentos = cache(async entidade => {
  const termos = await getTermosDe(entidade);
  let config = null;
  if (entidade?.tipo) {
    const { data } = await supabase.from('tipos_entidade').select('config').eq('slug', entidade.tipo).maybeSingle();
    config = data?.config ?? null;
  }
  return agrupamentos(termos, config);
});

/**
 * Onde está cada módulo, para os resultados da pesquisa: "ECGM · 2.º ano",
 * "SC · Piso 1" · "ECGM · 2nd year". A função pesquisar() da base de dados só
 * o sabe dizer em português e com o ano de uma escola; aqui usam-se os termos
 * e os agrupamentos do tipo de cada entidade. Devolve { [id_modulo]: texto }.
 */
export async function getDetalhesDosModulos(ids) {
  if (ids.length === 0) return {};
  const idioma = idiomaDoLocale(await getLocale());
  const [{ data: modulos }, { data: tipos }, linhas] = await Promise.all([
    supabase.from('modulo').select('id_modulo, ano, semestre, programa ( codigo, entidade ( id_entidade, tipo ) )').in('id_modulo', ids),
    supabase.from('tipos_entidade').select('slug, config'),
    getLinhasTerminologia(supabase, idioma),
  ]);

  return Object.fromEntries((modulos ?? []).map(m => {
    const entidade = m.programa?.entidade ?? null;
    const config = tipos?.find(t => t.slug === entidade?.tipo)?.config ?? null;
    const grupos = agrupamentos(resolverTermos(linhas, entidade, idioma), config);
    return [m.id_modulo, [m.programa?.codigo, anoSemestre(m.ano, m.semestre, grupos)].filter(Boolean).join(' · ')];
  }));
}

/**
 * As imagens dos projetos que a pesquisa devolveu sem nenhuma. A função pesquisar() só vê o
 * ficheiro do próprio projeto; aqui contam também os anexos e a capa do módulo, como no resto
 * do site. Devolve { [id_projetos]: url }; se a consulta falhar, os cartões mostram a inicial.
 */
export async function getCapasDosProjetos(ids) {
  if (ids.length === 0) return {};
  const { data, error } = await supabase
    .from('projetos')
    .select('id_projetos, projeto_url, media_items!id_projetos ( tipo, url ), modulo ( modulo_media ( media_items ( tipo, url ) ) )')
    .in('id_projetos', ids);
  if (error) console.error('[Supabase] Erro ao carregar as capas da pesquisa:', error.message);
  return Object.fromEntries((data ?? []).map(p => [p.id_projetos, imagemDoProjeto(p, p.modulo)]));
}
