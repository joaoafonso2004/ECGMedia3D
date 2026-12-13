/**
 * Os links que o Supabase manda por email (confirmar a conta, confirmar um
 * email novo) voltam ao site por /auth/callback. Estas regras dizem para
 * onde se vai depois e com que nome fica o perfil de uma conta nova.
 */

import { MAX_NOME } from './perfil.js';

export const DESTINO_PADRAO = '/painel';

/**
 * Para onde ir depois do link: só caminhos deste site. Um "next" como
 * //outro-site.com ou https://… levava a pessoa para fora (redirecionamento
 * aberto), por isso volta ao painel.
 */
export function destinoSeguro(next, padrao = DESTINO_PADRAO) {
  if (typeof next !== 'string' || !next.startsWith('/')) return padrao;
  if (next.startsWith('//') || next.startsWith('/\\') || /[\u0000-\u001f]/.test(next)) return padrao;
  return next;
}

/**
 * O nome do perfil de uma conta nova: o que a pessoa escreveu no registo
 * (vem nos metadados da conta), senão a parte do email antes do @.
 */
export function nomeDoPerfil(user) {
  const escrito = String(user?.user_metadata?.nome ?? '').trim();
  const doEmail = String(user?.email ?? '').split('@')[0].trim();
  return (escrito || doEmail || 'Sem nome').slice(0, MAX_NOME);
}
