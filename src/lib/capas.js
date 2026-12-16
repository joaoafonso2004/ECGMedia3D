/*
 * As capas dos modelos 3D (colunas capa_url e estudio de media_items, migração
 * 20261215_capas_estudio.sql). Junta-se à lista à parte: sem a migração corrida,
 * as páginas funcionam na mesma, só sem capas.
 */

/** Acrescenta capa_url e estudio a cada item. Devolve { itens, semCapa }. */
export async function juntarCapas(sb, itens) {
  const lista = itens ?? [];
  if (lista.length === 0) return { itens: lista, semCapa: false };
  const { data, error } = await sb.from('media_items')
    .select('id_media_items, capa_url, estudio')
    .in('id_media_items', lista.map(i => i.id_media_items));
  if (error) return { itens: lista, semCapa: /capa_url|estudio/.test(error.message ?? '') };
  const capas = new Map((data ?? []).map(d => [d.id_media_items, d]));
  return {
    itens: lista.map(i => ({ ...i, capa_url: capas.get(i.id_media_items)?.capa_url ?? null, estudio: capas.get(i.id_media_items)?.estudio ?? null })),
    semCapa: false,
  };
}
