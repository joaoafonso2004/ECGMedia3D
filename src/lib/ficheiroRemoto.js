/**
 * Ler ficheiros públicos no servidor (a imagem de partilha e os dados do modelo).
 *
 * Os endereços vêm da base de dados, onde quem gere pode colar qualquer ligação. Para o servidor não
 * ir a um endereço à escolha de outra pessoa, só lê do armazenamento da plataforma e do sítio dos
 * modelos de demonstração, sem seguir redirecionamentos e com um limite de tempo e de tamanho.
 */

import { bytesPrecisos, lerCabecalhoGlb } from './cabecalhoGlb.js';

const DEMONSTRACAO = 'cdn.jsdelivr.net';
const ESPERA_MS = 5000;
const MAIOR_IMAGEM = 12 * 1024 * 1024;

/** true se o servidor puder ler este endereço */
export function podeLer(url, base = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  if (u.hostname === DEMONSTRACAO) return true;
  return Boolean(base) && u.origin === new URL(base).origin && u.pathname.startsWith('/storage/v1/object/public/');
}

/** Lê até ter os bytes que `precisos(bytes lidos)` pede (Infinity: tudo) e larga o resto */
async function lerAte(url, precisos, maximo, pedir) {
  if (!podeLer(url)) return null;
  const resposta = await pedir(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(ESPERA_MS) });
  if (!resposta.ok || !resposta.body) throw new Error(`O ficheiro respondeu ${resposta.status}.`);
  const leitor = resposta.body.getReader();
  let lidos = new Uint8Array(0);
  try {
    while (lidos.length < precisos(lidos)) {
      const { done, value } = await leitor.read();
      if (done) break;
      if (lidos.length + value.length > maximo) throw new Error('O ficheiro é demasiado grande.');
      const juntos = new Uint8Array(lidos.length + value.length);
      juntos.set(lidos);
      juntos.set(value, lidos.length);
      lidos = juntos;
    }
  } finally {
    leitor.cancel().catch(() => {});
  }
  return lidos;
}

/** Os dados de um modelo (cabecalhoGlb.js); null se o endereço não for dos que se podem ler */
export async function lerDadosDoModelo(url, pedir = fetch) {
  const bytes = await lerAte(url, bytesPrecisos, MAIOR_IMAGEM, pedir);
  return bytes && lerCabecalhoGlb(bytes);
}

/** Uma imagem inteira; null se o endereço não for dos que se podem ler */
export const lerImagem = (url, pedir = fetch) => lerAte(url, () => Infinity, MAIOR_IMAGEM, pedir);
