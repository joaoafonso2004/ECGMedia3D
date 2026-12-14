/**
 * Idiomas do site: português (o predefinido) e inglês.
 *
 * O idioma escolhido fica num cookie, sem prefixo no URL. Cada idioma tem:
 *   • um código curto ('pt', 'en'), usado no cookie, em messages/ e na
 *     tabela `terminologia`;
 *   • um locale completo, para as datas, os números e os plurais. Só 'pt'
 *     seria lido como português do Brasil ("0 disciplina", "1.234").
 */

import { IDIOMAS } from './terminologia.js';

export { IDIOMAS };
export const IDIOMA_PADRAO = 'pt';
export const COOKIE_IDIOMA = 'idioma';
export const LOCALES = { pt: 'pt-PT', en: 'en-GB' };
export const NOMES_IDIOMAS = { pt: 'Português', en: 'English' };

/** As horas do site são as de Portugal, também no servidor (que corre em UTC) */
export const FUSO_HORARIO = 'Europe/Lisbon';

const UM_ANO = 60 * 60 * 24 * 365;

/** Um valor qualquer (o do cookie, por exemplo) para um idioma que existe */
export function idiomaValido(valor) {
  return IDIOMAS.includes(valor) ? valor : IDIOMA_PADRAO;
}

/** 'en' → 'en-GB' */
export function localeDe(idioma) {
  return LOCALES[idiomaValido(idioma)];
}

/** 'en-GB' → 'en' (o código curto, para os termos e para o seletor) */
export function idiomaDoLocale(locale = '') {
  return idiomaValido(String(locale).slice(0, 2));
}

/** O texto do cookie que guarda a escolha durante um ano, em todo o site */
export function cookieDoIdioma(idioma) {
  return `${COOKIE_IDIOMA}=${idiomaValido(idioma)}; path=/; max-age=${UM_ANO}; samesite=lax`;
}

/** Guarda a escolha (só no browser) */
export function guardarIdioma(idioma) {
  document.cookie = cookieDoIdioma(idioma);
}

const eGrupo = v => v !== null && typeof v === 'object';

/**
 * As mensagens de um idioma por cima das portuguesas: um texto que ainda
 * não esteja traduzido aparece em português, e não com o nome da chave.
 */
export function juntarMensagens(base, traduzidas = {}) {
  const juntas = { ...base };
  for (const [chave, valor] of Object.entries(traduzidas)) {
    juntas[chave] = eGrupo(valor) && eGrupo(base?.[chave]) ? juntarMensagens(base[chave], valor) : valor;
  }
  return juntas;
}

/** Só alguns grupos das mensagens (as páginas públicas não precisam dos textos do painel) */
export function escolherMensagens(mensagens, grupos) {
  return Object.fromEntries(grupos.filter(g => g in mensagens).map(g => [g, mensagens[g]]));
}
