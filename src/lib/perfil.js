/**
 * O Perfil no painel (/painel/perfil): validações dos dados pessoais, da
 * palavra-passe e do número do membro na entidade (número de aluno,
 * mecanográfico…), e as mensagens de erro da base de dados, no idioma
 * escolhido (texto: as mensagens de painel.perfil.validar).
 *
 * As regras verdadeiras estão na base de dados: o número é único dentro da
 * entidade, tem até 40 caracteres e, depois de registado, só quem gere os
 * membros o muda (migração 20261201_numero_membro.sql). Isto só evita
 * pedidos que iam falhar e explica porquê.
 */

import { minuscula } from './terminologia.js';
import { erroDaBase } from './erros.js';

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
export function validarNumero(escrito, texto) {
  const numero = normalizarNumero(escrito);
  if (!numero) return texto('numeroEmFalta');
  if (numero.length > MAX_NUMERO) return texto('numeroComprido', { n: MAX_NUMERO });
  return '';
}

/** Erros do nome e do email: { nome?, email? } (vazio se estiver tudo bem) */
export function validarDados({ nome, email }, texto) {
  const erros = {};
  const n = String(nome ?? '').trim();
  const e = String(email ?? '').trim();
  if (!n) erros.nome = texto('nomeEmFalta');
  else if (n.length > MAX_NOME) erros.nome = texto('nomeComprido', { n: MAX_NOME });
  if (!e) erros.email = texto('emailEmFalta');
  else if (!EMAIL.test(e)) erros.email = texto('emailInvalido');
  return erros;
}

/** Erro ao mudar a palavra-passe, ou '' se se puder pedir a mudança */
export function validarPalavraPasse({ atual, nova, confirmar }, texto) {
  if (!atual) return texto('atualEmFalta');
  if (!nova || nova.length < MIN_PALAVRA_PASSE) return texto('novaCurta', { n: MIN_PALAVRA_PASSE });
  if (nova === atual) return texto('novaIgual');
  if (nova !== confirmar) return texto('confirmacao');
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

/**
 * O número pede-se a esta pessoa? Quando o nome do número fala da função base
 * ("Número de aluno" e "Aluno"), é só para quem a tem: um professor não tem
 * número de aluno. Nos outros casos ("Número mecanográfico") é para todos.
 *   termo:       o termo do número no tipo (termos.identificador)
 *   termoBase:   o termo da função base (null se o tipo não a tiver)
 *   temFuncaoBase: a pessoa tem a função base nesta entidade
 */
export function numeroEParaMim(termo, termoBase, temFuncaoBase) {
  const base = minuscula(termoBase?.singular ?? '').trim();
  if (temFuncaoBase || !base) return true;
  return !minuscula(termo?.singular ?? '').includes(base);
}

/** A linha de membros_entidade da pessoa na entidade (ou null) */
export function membroNaEntidade(membros = [], idEntidade) {
  if (idEntidade == null) return null;
  return membros.find(m => Number(m.id_entidade) === Number(idEntidade)) ?? null;
}

/**
 * Mensagem clara para um erro ao guardar o número.
 *   termo: o termo do número no tipo (termos.identificador: "Número de aluno", masculino)
 *   textoErros: as mensagens de painel.erros
 */
export function erroDoNumero(erro, termo, texto, textoErros) {
  if (!erro) return '';
  const valores = { numero: minuscula(termo.singular), genero: termo.genero };
  if (erro.code === '23505') return texto('numeroRepetido', valores);
  if (erro.code === '23514') return texto('numeroInvalido', { ...valores, n: MAX_NUMERO });
  return erroDaBase(erro, textoErros) || texto(erro.code === '42501' ? 'semPermissao' : 'naoGuardado');
}
