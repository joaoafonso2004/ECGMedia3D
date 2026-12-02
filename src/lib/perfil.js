/**
 * O Perfil no painel (/painel/perfil): validações dos dados pessoais, da
 * palavra-passe e do número do membro na entidade (número de aluno,
 * mecanográfico…), e as mensagens de erro da base de dados em português.
 *
 * As regras verdadeiras estão na base de dados: o número é único dentro da
 * entidade, tem até 40 caracteres e, depois de registado, só quem gere os
 * membros o muda (migração 20261201_numero_membro.sql). Isto só evita
 * pedidos que iam falhar e explica porquê.
 */

import { minuscula } from './terminologia.js';

export const MIN_PALAVRA_PASSE = 8;   // o mesmo que o registo pede
export const MAX_NUMERO = 40;          // o mesmo que a base de dados aceita
export const MAX_NOME = 120;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** O número como fica guardado: sem espaços à volta, ou null se estiver vazio */
export function normalizarNumero(texto) {
  const limpo = String(texto ?? '').trim();
  return limpo === '' ? null : limpo;
}

/** Erro do número escrito, ou '' se estiver bem */
export function validarNumero(texto) {
  const numero = normalizarNumero(texto);
  if (!numero) return 'Escreve o número.';
  if (numero.length > MAX_NUMERO) return `O número tem no máximo ${MAX_NUMERO} caracteres.`;
  return '';
}

/** Erros do nome e do email: { nome?, email? } (vazio se estiver tudo bem) */
export function validarDados({ nome, email }) {
  const erros = {};
  const n = String(nome ?? '').trim();
  const e = String(email ?? '').trim();
  if (!n) erros.nome = 'Escreve o teu nome.';
  else if (n.length > MAX_NOME) erros.nome = `O nome tem no máximo ${MAX_NOME} caracteres.`;
  if (!e) erros.email = 'Escreve o teu email.';
  else if (!EMAIL.test(e)) erros.email = 'Este email não parece válido.';
  return erros;
}

/** Erro ao mudar a palavra-passe, ou '' se se puder pedir a mudança */
export function validarPalavraPasse({ atual, nova, confirmar }) {
  if (!atual) return 'Escreve a palavra-passe atual.';
  if (!nova || nova.length < MIN_PALAVRA_PASSE) return `A nova palavra-passe tem de ter pelo menos ${MIN_PALAVRA_PASSE} caracteres.`;
  if (nova === atual) return 'A nova palavra-passe tem de ser diferente da atual.';
  if (nova !== confirmar) return 'A confirmação não é igual à nova palavra-passe.';
  return '';
}

/**
 * O número da pessoa nesta entidade, para o Perfil mostrar:
 *   membro:      a linha de membros_entidade da pessoa nesta entidade (ou null)
 *   obrigatorio: se o tipo pede o número a quem entra (config.identificador_obrigatorio)
 * Devolve { estado, numero }, com estado:
 *   'sem_ligacao' — a pessoa não é membro desta entidade (o superadmin, por exemplo)
 *   'registado'   — já tem número (só quem gere os membros o muda)
 *   'em_falta'    — não tem e o tipo pede-o
 *   'opcional'    — não tem e o tipo não o pede
 */
export function estadoDoNumero(membro, obrigatorio = false) {
  if (!membro) return { estado: 'sem_ligacao', numero: null };
  const numero = normalizarNumero(membro.identificador);
  if (numero) return { estado: 'registado', numero };
  return { estado: obrigatorio ? 'em_falta' : 'opcional', numero: null };
}

/** A linha de membros_entidade da pessoa na entidade (ou null) */
export function membroNaEntidade(membros = [], idEntidade) {
  if (idEntidade == null) return null;
  return membros.find(m => Number(m.id_entidade) === Number(idEntidade)) ?? null;
}

/**
 * Mensagem clara para um erro ao guardar o número.
 *   termo: o termo do número no tipo (termos.identificador: "Número de aluno", masculino)
 */
export function erroDoNumero(erro, termo = { singular: 'Número', genero: 'm' }) {
  if (!erro) return '';
  const nome = minuscula(termo.singular);
  const f = termo.genero === 'f';
  if (erro.code === '23505') {
    return `${f ? 'Esta' : 'Este'} ${nome} já está ${f ? 'registada' : 'registado'} por outra pessoa. Confirma se ${f ? 'a' : 'o'} escreveste bem.`;
  }
  if (erro.code === '23514') return `${f ? 'A' : 'O'} ${nome} não pode ficar vazi${f ? 'a' : 'o'} nem ter mais de ${MAX_NUMERO} caracteres.`;
  if (erro.code === '42501') return erro.message || 'Não tens permissão para mudar este número.';
  return erro.message || 'Não foi possível guardar o número.';
}
