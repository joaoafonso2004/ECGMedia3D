/**
 * Os textos do site para os testes: tradutor('painel.ficheiro', 'en') faz o
 * mesmo que o useTranslations('painel.ficheiro') numa página em inglês.
 * Um texto que não exista, ou a que falte um valor, dá erro.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFormatter, createTranslator } from 'use-intl/core';
import { FUSO_HORARIO, IDIOMAS, localeDe } from '../src/lib/idiomas.js';

export const MENSAGENS = Object.fromEntries(IDIOMAS.map(i => [
  i, JSON.parse(readFileSync(join(import.meta.dirname, '..', 'messages', `${i}.json`), 'utf8')),
]));

export const tradutor = (grupo, idioma = 'pt') => createTranslator({
  locale: localeDe(idioma), timeZone: FUSO_HORARIO, messages: MENSAGENS[idioma], namespace: grupo,
  onError: erro => { throw erro; },
});

export const formatador = (idioma = 'pt') => createFormatter({ locale: localeDe(idioma), timeZone: FUSO_HORARIO });
