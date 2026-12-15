/**
 * Enviar e apagar ficheiros a partir do browser (Supabase Storage).
 *
 * O ficheiro vai diretamente do browser para o Supabase, sem passar pelo
 * servidor do site (a Vercel recusa pedidos acima de 4,5 MB). Usa um
 * XMLHttpRequest para se saber o progresso do envio e se poder cancelar.
 * As regras (quem envia para onde, tamanho e formatos) estão no bucket.
 */

import { createSupabaseBrowser } from './supabase-browser';
import { BUCKET, caminhoNovo, caminhoNoStorage, donoDoCaminho, mensagemDoEnvio, mimeDoFicheiro } from './ficheiros';

/** O envio foi cancelado por quem o fez (não é um erro a mostrar) */
export class EnvioCancelado extends Error {
  constructor() {
    super('Envio cancelado.');
    this.name = 'EnvioCancelado';
  }
}

/**
 * Envia o ficheiro para a pasta da pessoa e devolve { url, caminho }.
 *   onProgresso: fração enviada, de 0 a 1
 *   sinal:       AbortSignal para cancelar
 *   texto:       as mensagens de painel.ficheiro, no idioma escolhido (para os erros)
 */
export async function enviarFicheiro(ficheiro, { onProgresso, sinal, texto }) {
  const tipo = mimeDoFicheiro(ficheiro?.name);
  if (!tipo) throw new Error(texto('formato'));

  const sb = createSupabaseBrowser();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw new Error(texto('sessaoTerminou'));
  if (sinal?.aborted) throw new EnvioCancelado();

  const caminho = caminhoNovo(session.user.id, ficheiro.name);
  const destino = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${BUCKET}/${caminho}`;

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', destino);
    xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    xhr.setRequestHeader('apikey', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    xhr.setRequestHeader('Content-Type', tipo);
    xhr.setRequestHeader('Cache-Control', 'max-age=86400');
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = e => { if (e.lengthComputable) onProgresso?.(e.loaded / e.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300
      ? resolve()
      : reject(new Error(mensagemDoEnvio(xhr.status, xhr.responseText, texto))));
    xhr.onerror = () => reject(new Error(mensagemDoEnvio(0, '', texto)));
    xhr.onabort = () => reject(new EnvioCancelado());
    sinal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(ficheiro);
  });

  onProgresso?.(1);
  const { data } = sb.storage.from(BUCKET).getPublicUrl(caminho);
  return { url: data.publicUrl, caminho };
}

/**
 * Apaga o ficheiro deste endereço, se for nosso (links externos e o bucket
 * "demo" ficam como estão). O que está na pasta da pessoa apaga-se logo;
 * o de outra pessoa passa pelo servidor, que confirma se pode (e responde
 * no idioma escolhido).
 */
export async function apagarFicheiro(url) {
  const caminho = caminhoNoStorage(url, process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!caminho) return;

  const sb = createSupabaseBrowser();
  const { data: { session } } = await sb.auth.getSession();
  if (session && donoDoCaminho(caminho) === session.user.id) {
    const { error } = await sb.storage.from(BUCKET).remove([caminho]);
    if (error) throw new Error(error.message);
    return;
  }

  const res = await fetch('/api/delete-model', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    const resposta = await res.json().catch(() => null);
    throw new Error(resposta?.error ?? `HTTP ${res.status}`);
  }
}
