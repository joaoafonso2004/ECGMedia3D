/**
 * Os links que o Supabase manda por email (confirmar a conta, confirmar um
 * email novo, recuperar a palavra-passe) voltam ao site por /auth/callback.
 * Estas regras dizem para onde se vai depois, com que nome fica o perfil de
 * uma conta nova e se a palavra-passe nova serve.
 */

import { MAX_NOME, MIN_PALAVRA_PASSE } from './perfil.js';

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

/* ─── Recuperar a palavra-passe ───────────────────────────────────── */

/** Depois do link de recuperação, a palavra-passe nova escolhe-se aqui */
export const DESTINO_NOVA_PASSE = '/entrar/nova-passe';

/**
 * Para onde leva o link de recuperação: passa por /auth/callback, que troca
 * o código do link por uma sessão, e segue para a página da palavra-passe nova.
 */
export function linkDeRecuperacao(origem) {
  return `${origem}/auth/callback?next=${encodeURIComponent(DESTINO_NOVA_PASSE)}`;
}

const MUITOS_PEDIDOS = ['over_email_send_rate_limit', 'over_request_rate_limit'];

/**
 * O aviso depois de pedir o link: { tipo: 'ok' | 'erro', chave } (em site.entrada).
 * Se o pedido passou, o aviso é sempre o mesmo, haja ou não uma conta com
 * esse email (o Supabase também responde igual), para não se descobrir
 * quem tem conta.
 */
export function avisoDaRecuperacao(erro) {
  if (!erro) return { tipo: 'ok', chave: 'avisos.linkEnviado' };
  if (MUITOS_PEDIDOS.includes(erro.code) || erro.status === 429) return { tipo: 'erro', chave: 'avisos.muitosPedidos' };
  return { tipo: 'erro', chave: 'avisos.envioFalhou' };
}

/**
 * O que falta para a palavra-passe nova servir: a chave do aviso
 * (site.entrada.novaPasse.avisos) ou '' se estiver bem.
 */
export function erroNovaPasse({ nova, confirmar }) {
  if (!nova || nova.length < MIN_PALAVRA_PASSE) return 'curta';
  if (nova !== confirmar) return 'diferentes';
  return '';
}

/** O aviso quando o Supabase recusa a palavra-passe nova (site.entrada.novaPasse.avisos) */
export function avisoDaNovaPasse(erro) {
  if (erro?.code === 'same_password') return 'igual';
  if (erro?.code === 'weak_password') return 'fraca';
  if (erro?.code === 'session_not_found' || erro?.status === 401) return 'semSessao';
  return 'falhou';
}
