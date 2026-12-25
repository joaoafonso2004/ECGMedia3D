/**
 * As regras das predefinições do criador de vídeo (nomes, tipos e opções aceites),
 * iguais no browser e no servidor.
 */

import { ESTILO_BASE, normalizarEstilo } from './estilos.js';
import { copiarTrilho } from './movimento.js';

export const TIPOS_PRESET = ['estilo', 'camara', 'objeto'];
export const LIMITE_NOME_PRESET = 36;

export function nomeDoPreset(valor) {
  if (typeof valor !== 'string') return null;
  const nome = valor.trim().normalize('NFC');
  if (!nome || nome.length > LIMITE_NOME_PRESET || /[\p{Cc}\p{Cs}]/u.test(nome)) return null;
  return nome;
}

// Os presets guardados só neste navegador (antes de 17/12 não havia presets na
// conta) que ainda não estão na conta: passam para lá quando se abre a lista.
export function presetsPorMover(locais, nomesDaConta) {
  const naConta = new Set(nomesDaConta);
  return locais.filter(item => !naConta.has(item.nome));
}

export function opcoesDoPreset(tipo, valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return null;
  if (tipo === 'estilo') return normalizarEstilo({ ...valor, titulo: '', autor: '' }) ?? ESTILO_BASE;
  if (tipo === 'camara' || tipo === 'objeto') return copiarTrilho(valor, tipo);
  return null;
}
