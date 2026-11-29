/**
 * Quem pode apagar um ficheiro do armazenamento (R2).
 *
 * As páginas apagam o ficheiro antes da linha de media_items, por isso,
 * quando o pedido chega, o conteúdo ainda existe. A regra é a mesma da base
 * de dados para apagar o conteúdo (regra media_items_delete):
 *   • o superadmin apaga qualquer ficheiro;
 *   • os outros só apagam um ficheiro que pertença a conteúdos que possam
 *     apagar: os seus (autor) ou os que gerem (pode_gerir_media);
 *   • um ficheiro que não pertence a nenhum conteúdo só o superadmin apaga.
 *
 * Este ficheiro não fala com o Supabase: recebe as consultas já prontas
 * (ver as rotas /api/delete-file e /api/delete-model), para se poder testar.
 */

/** O nome do ficheiro no armazenamento, a partir do endereço público ("…/1700000000-robo.glb") */
export function chaveDoUrl(url) {
  if (typeof url !== 'string') return null;
  return url.split('?')[0].split('#')[0].split('/').pop() || null;
}

/** Um nome de ficheiro simples, sem pastas nem caminhos relativos */
export function chaveValida(chave) {
  return typeof chave === 'string' && chave.length > 0 && chave.length <= 300
    && !chave.includes('/') && !chave.includes('\\') && chave !== '.' && chave !== '..';
}

/** Padrão LIKE para os endereços que acabam neste ficheiro (escapa o % e o _ do nome) */
export function padraoDoFicheiro(chave) {
  return `%/${chave.replace(/[\\%_]/g, c => `\\${c}`)}`;
}

/**
 * true se a pessoa pode apagar o ficheiro.
 *   idUtilizador:  quem fez o pedido
 *   souSuperadmin: () => Promise<boolean>
 *   conteudos:     () => Promise<linhas de media_items que usam o ficheiro> (todas, sem RLS)
 *   possoGerir:    linha => Promise<boolean> (pode_gerir_media, com a sessão de quem pediu)
 */
export async function podeApagarFicheiro({ idUtilizador, souSuperadmin, conteudos, possoGerir }) {
  if (!idUtilizador) return false;
  if (await souSuperadmin()) return true;

  const linhas = await conteudos();
  if (!linhas?.length) return false;

  for (const linha of linhas) {
    if (linha.id_autor && linha.id_autor === idUtilizador) continue;
    if (!(await possoGerir(linha))) return false;
  }
  return true;
}
