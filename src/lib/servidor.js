/**
 * Ajudas para as rotas da API (só no servidor).
 */

import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { padraoDoFicheiro, podeApagarFicheiro } from './ficheiros';

/**
 * Quem fez o pedido: lê a sessão dos cookies (como o proxy) e valida-a no Supabase.
 * Devolve o cliente com a sessão dessa pessoa (as regras RLS aplicam-se) e o utilizador.
 */
export async function sessaoDoPedido() {
  const loja = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll: () => loja.getAll(), setAll: () => {} } },
  );
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
}

/** Cliente com a chave de serviço (ignora o RLS): só para consultar, depois de saber quem pediu */
function clienteServico() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

/** A pessoa com esta sessão pode apagar este ficheiro do armazenamento? (regra em lib/ficheiros.js) */
export function podeApagarEsteFicheiro({ supabase, user }, chave) {
  return podeApagarFicheiro({
    idUtilizador: user?.id,
    souSuperadmin: async () => (await supabase.rpc('e_superadmin')).data === true,
    conteudos: async () => {
      const { data, error } = await clienteServico()
        .from('media_items')
        .select('id_media_items, id_autor, id_modulo, id_programa, id_entidade, id_projetos')
        .like('url', padraoDoFicheiro(chave));
      if (error) throw new Error(error.message);
      return data;
    },
    possoGerir: async linha => (await supabase.rpc('pode_gerir_media', {
      p_media: linha.id_media_items,
      p_modulo: linha.id_modulo,
      p_programa: linha.id_programa,
      p_entidade: linha.id_entidade,
      p_projeto: linha.id_projetos,
    })).data === true,
  });
}
