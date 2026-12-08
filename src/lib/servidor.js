/**
 * Ajudas para as rotas da API (só no servidor).
 */

import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import {
  BUCKET, LIMITE_BYTES, caminhoNovo, caminhoNoStorage, chaveDoUrl, donoDoCaminho, mimeDoFicheiro,
  padraoDoFicheiro, podeApagarFicheiro,
} from './ficheiros';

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
export function clienteServico() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

/** A pessoa com esta sessão pode apagar este ficheiro do armazenamento? (regra em lib/ficheiros.js) */
export function podeApagarEsteFicheiro({ supabase, user }, chave, dono = null) {
  return podeApagarFicheiro({
    idUtilizador: user?.id,
    dono,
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

/**
 * Envia um ficheiro para a pasta de quem pediu, com a sessão dessa pessoa
 * (as regras do bucket aplicam-se). Devolve { url, caminho } ou { erro, estado }.
 * Só serve às páginas antigas: o painel novo envia diretamente do browser
 * (lib/envio.js), sem o limite de 4,5 MB da Vercel.
 */
export async function enviarParaArmazenamento({ supabase, user }, ficheiro) {
  const tipo = mimeDoFicheiro(ficheiro?.name);
  if (!tipo) return { estado: 400, erro: 'Formato não suportado. Apenas GLB, PNG, JPG, GIF, MP4, WEBM ou MOV.' };
  if (!ficheiro.size) return { estado: 400, erro: 'O ficheiro está vazio.' };
  if (ficheiro.size > LIMITE_BYTES) return { estado: 413, erro: 'O ficheiro passa o limite de 50 MB.' };

  const caminho = caminhoNovo(user.id, ficheiro.name);
  const { error } = await supabase.storage.from(BUCKET)
    .upload(caminho, Buffer.from(await ficheiro.arrayBuffer()), { contentType: tipo, cacheControl: '86400', upsert: false });
  if (error) return { estado: 500, erro: error.message };
  return { url: supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl, caminho };
}

/**
 * Apaga o ficheiro deste endereço, se for nosso e a pessoa puder.
 * Devolve { estado: 200 | 403, caminho }. Endereços de fora (links
 * externos, bucket "demo") não se apagam e respondem 200 sem caminho.
 */
export async function apagarDoArmazenamento(sessao, url) {
  const caminho = caminhoNoStorage(url, process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!caminho) return { estado: 200, caminho: null };
  if (!(await podeApagarEsteFicheiro(sessao, chaveDoUrl(caminho), donoDoCaminho(caminho)))) return { estado: 403 };
  const { error } = await clienteServico().storage.from(BUCKET).remove([caminho]);
  if (error) throw new Error(error.message);
  return { estado: 200, caminho };
}
