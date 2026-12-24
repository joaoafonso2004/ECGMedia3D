/**
 * Os ficheiros no armazenamento (Supabase Storage, bucket "ficheiros").
 *
 * Cada pessoa envia para a sua pasta: "<id da pessoa>/<data>-<aleatório>-<nome>.glb"
 * (regras na migração 20261206_armazenamento.sql). Ninguém substitui um
 * ficheiro: trocar o ficheiro de um trabalho é enviar outro.
 *
 * Quem pode apagar um ficheiro. As páginas apagam o ficheiro antes da linha
 * de media_items, por isso, quando o pedido chega, o conteúdo ainda existe.
 * A regra é a mesma da base de dados para apagar o conteúdo (regra
 * media_items_delete):
 *   • o superadmin apaga qualquer ficheiro;
 *   • quem enviou o ficheiro (está na sua pasta) apaga-o;
 *   • os outros só apagam um ficheiro que pertença a conteúdos que possam
 *     apagar: os seus (autor) ou os que gerem (pode_gerir_media);
 *   • um ficheiro que não pertence a nenhum conteúdo só o superadmin e
 *     quem o enviou apagam.
 *
 * Este ficheiro não fala com o Supabase: recebe as consultas já prontas
 * (ver lib/servidor.js e lib/envio.js), para se poder testar.
 */

import { LIMITE_MB } from './trabalhos.js';

export const BUCKET = 'ficheiros';

/** O limite de cada ficheiro, em bytes (o mesmo do bucket: 50 MB) */
export const LIMITE_BYTES = LIMITE_MB * 1024 * 1024;

/** O tipo de cada formato aceite (o bucket só aceita estes) */
export const MIME_POR_EXTENSAO = {
  glb: 'model/gltf-binary',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

const extensao = nome => String(nome ?? '').split('.').pop().toLowerCase();

/** O tipo do ficheiro pelo nome; null se o formato não for aceite */
export function mimeDoFicheiro(nome) {
  return MIME_POR_EXTENSAO[extensao(nome)] ?? null;
}

/** O nome do ficheiro sem acentos, espaços nem símbolos ("Cadeira Nova (2).GLB" → "cadeira-nova-2.glb") */
export function nomeSeguro(nome) {
  const texto = String(nome ?? '');
  const ponto = texto.lastIndexOf('.');
  const base = (ponto > 0 ? texto.slice(0, ponto) : texto)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 80).replace(/-+$/, '') || 'ficheiro';
  const ext = ponto > 0 ? extensao(texto).replace(/[^a-z0-9]/g, '') : '';
  return ext ? `${base}.${ext}` : base;
}

/** 16 letras e números ao acaso (64 bits), que ninguém adivinha */
function parteAleatoria() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Onde fica um ficheiro novo: na pasta da pessoa, com a data à frente para não
 * repetir. O bucket é público, por isso o nome leva uma parte aleatória: quem
 * souber o nome do ficheiro e o dia do envio não chega ao endereço.
 */
export function caminhoNovo(idUtilizador, nome, agora = Date.now(), aleatorio = parteAleatoria()) {
  return `${idUtilizador}/${agora}-${aleatorio}-${nomeSeguro(nome)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * O caminho dentro do bucket, a partir do endereço público
 * ("https://x.supabase.co/storage/v1/object/public/ficheiros/<id>/<nome>" → "<id>/<nome>").
 * null se o endereço não for de um ficheiro nosso (link externo, bucket "demo"…).
 */
export function caminhoNoStorage(url, baseSupabase) {
  if (typeof url !== 'string' || !baseSupabase) return null;
  const prefixo = `${baseSupabase.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/`;
  const limpo = url.split('?')[0].split('#')[0];
  if (!limpo.startsWith(prefixo)) return null;
  const caminho = limpo.slice(prefixo.length);
  const [dono, nome, ...resto] = caminho.split('/');
  if (resto.length || !UUID.test(dono ?? '') || !chaveValida(nome)) return null;
  return caminho;
}

/** De quem é a pasta onde o ficheiro está */
export const donoDoCaminho = caminho => (typeof caminho === 'string' ? caminho.split('/')[0] : null);

/** O nome do ficheiro, a partir do endereço público ou do caminho ("…/1700000000-robo.glb") */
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
 *   dono:          de quem é a pasta do ficheiro (null se não se souber)
 *   souSuperadmin: () => Promise<boolean>
 *   conteudos:     () => Promise<linhas de media_items que usam o ficheiro> (todas, sem RLS)
 *   possoGerir:    linha => Promise<boolean> (pode_gerir_media, com a sessão de quem pediu)
 */
export async function podeApagarFicheiro({ idUtilizador, dono = null, souSuperadmin, conteudos, possoGerir }) {
  if (!idUtilizador) return false;
  if (dono && dono === idUtilizador) return true;
  if (await souSuperadmin()) return true;

  const linhas = await conteudos();
  if (!linhas?.length) return false;

  for (const linha of linhas) {
    if (linha.id_autor && linha.id_autor === idUtilizador) continue;
    if (!(await possoGerir(linha))) return false;
  }
  return true;
}

/**
 * A resposta de erro do armazenamento, escrita para a pessoa ler.
 *   estado: o código HTTP (0 se a ligação falhou)
 *   corpo:  o texto da resposta ({ statusCode, error, message })
 *   texto:  as mensagens de painel.ficheiro, no idioma escolhido
 */
export function mensagemDoEnvio(estado, corpo, texto) {
  if (!estado) return texto('ligacao');
  let msg = '';
  let codigo = '';
  try {
    const j = JSON.parse(corpo);
    msg = String(j?.message ?? j?.error ?? '');
    codigo = String(j?.statusCode ?? '');
  } catch {
    msg = String(corpo ?? '');
  }
  if (/bucket not found/i.test(msg)) return texto('semArmazenamento');
  if (estado === 413 || codigo === '413' || /maximum allowed size|too large/i.test(msg)) {
    return texto('grande', { mb: LIMITE_MB });
  }
  if (/mime type|invalid_mime/i.test(msg)) return texto('formato');
  if (estado === 401 || estado === 403 || /row-level security|unauthorized|jwt/i.test(msg)) {
    return texto('sessaoPorConfirmar');
  }
  if (estado === 409 || /already exists|duplicate/i.test(msg)) return texto('repetido');
  return texto('naoEnviado');
}
