import { useCallback, useMemo, useState } from 'react';

const MAXIMO = 100;  // passos que se podem anular
const JUNTAR = 1000; // ms: mudanças seguidas do mesmo controlo (arrastar um deslizador) são um passo só

/**
 * Um estado com Anular e Refazer.
 *   mudar(novo | atual => novo, chave) — com a mesma chave, mudanças seguidas contam como uma
 *   comecar(valor)                     — troca o estado sem deixar passos para anular
 */
export function useHistorico(inicial) {
  const [h, setH] = useState(() => ({ passado: [], agora: inicial, futuro: [], chave: null, quando: 0 }));

  const mudar = useCallback((mudanca, chave = null) => {
    const quando = Date.now();
    setH(a => {
      const agora = typeof mudanca === 'function' ? mudanca(a.agora) : mudanca;
      if (agora === a.agora) return a;
      const junta = chave !== null && chave === a.chave && quando - a.quando < JUNTAR;
      return { passado: junta ? a.passado : [...a.passado, a.agora].slice(-MAXIMO), agora, futuro: [], chave, quando };
    });
  }, []);

  const anular = useCallback(() => setH(a => (a.passado.length
    ? { passado: a.passado.slice(0, -1), agora: a.passado.at(-1), futuro: [a.agora, ...a.futuro], chave: null, quando: 0 } : a)), []);
  const refazer = useCallback(() => setH(a => (a.futuro.length
    ? { passado: [...a.passado, a.agora], agora: a.futuro[0], futuro: a.futuro.slice(1), chave: null, quando: 0 } : a)), []);
  const comecar = useCallback(valor => setH({ passado: [], agora: valor, futuro: [], chave: null, quando: 0 }), []);

  return useMemo(() => ({
    atual: h.agora, mudar, anular, refazer, comecar, podeAnular: h.passado.length > 0, podeRefazer: h.futuro.length > 0,
  }), [h, mudar, anular, refazer, comecar]);
}
