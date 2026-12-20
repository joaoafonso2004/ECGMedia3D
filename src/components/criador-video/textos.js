/**
 * Os nomes das opções do criador no idioma escolhido.
 *
 * As listas de src/lib (movimentos, materiais, luzes, estúdios…) guardam os
 * nomes em português, porque o assistente também os usa nos pedidos que faz.
 * No ecrã, o nome de cada opção vem de criador.opcoes.<grupo>.<valor>, a
 * ajuda de criador.ajudas, a descrição de criador.descricoes e os eixos dos
 * movimentos de criador.eixos.
 */

import { useCallback } from 'react';
import { useTranslations } from 'next-intl';

/** A chave de um valor nas mensagens: '16:9' → '16_9' */
export const chaveDe = valor => String(valor).replace(/\W/g, '_');

/** O valor que identifica uma opção, seja qual for a lista */
const valorDe = o => o.valor ?? o.tipo ?? o.campo ?? o.id;

export function useOpcoes() {
  const t = useTranslations('criador');
  const nome = useCallback((grupo, valor) => t(`opcoes.${grupo}.${chaveDe(valor)}`), [t]);
  const ajuda = useCallback((grupo, valor) => t(`ajudas.${grupo}.${chaveDe(valor)}`), [t]);
  const descricao = useCallback((grupo, valor) => t(`descricoes.${grupo}.${chaveDe(valor)}`), [t]);
  /** Como se faz um movimento num eixo: rodar em y → «como um pião» */
  const eixo = useCallback((tipo, valor) => t(`eixos.${tipo}.${valor}`), [t]);

  /** A lista com rotulo, ajuda e descricao no idioma escolhido (o resto fica igual) */
  const lista = useCallback((grupo, opcoes) => opcoes.map(o => ({
    ...o,
    rotulo: nome(grupo, valorDe(o)),
    ...(o.ajuda && { ajuda: ajuda(grupo, valorDe(o)) }),
    ...(o.descricao && { descricao: descricao(grupo, o.idDescricao ?? valorDe(o)) }),
  })), [nome, ajuda, descricao]);

  return { nome, ajuda, descricao, eixo, lista };
}
