/**
 * Várias animações do ficheiro no mesmo vídeo: a raposa anda dois segundos e depois corre.
 *
 * O modelo começa com a animação `clipe` e passa às `seguintes`, cada uma no seu instante:
 * [{ t: segundos, clipe }], por ordem. Um clipe é o número da animação no ficheiro (-1 = nenhuma,
 * o modelo fica na pose de origem). Só contas, sem browser nem three.js: a pose depende só do
 * instante pedido, por isso a gravação sai igual à pré-visualização.
 * Testes em tests/sequencia_animacao.test.mjs.
 */

/** Quantas animações se podem juntar depois da primeira, e o tempo mínimo de cada uma (segundos) */
export const MAX_SEGUINTES = 8;
export const MINIMO = 0.1;

/** Quanto dura a passagem suave de uma animação para a outra (segundos) */
export const PASSAGEM = 0.4;

/** A lista limpa e por ordem; `clipeValido(v)` devolve o número da animação, ou null se não servir */
export function normalizarSeguintes(lista, clipeValido, maximo) {
  if (!Array.isArray(lista)) return [];
  const limpas = lista
    .filter(s => s && typeof s === 'object' && Number.isFinite(s.t) && s.t >= MINIMO)
    .map(s => ({ t: Math.round(Math.min(s.t, maximo) * 1000) / 1000, clipe: clipeValido(s.clipe) }))
    .filter(s => s.clipe !== null)
    .sort((a, b) => a.t - b.t);
  // Duas no mesmo instante: fica a primeira
  return limpas.filter((s, i) => i === 0 || s.t - limpas[i - 1].t >= MINIMO / 2).slice(0, MAX_SEGUINTES);
}

/** Os números das animações usadas, sem repetir e por ordem (sem a "nenhuma") */
export function clipesUsados(clipe, seguintes = []) {
  return [...new Set([clipe, ...seguintes.map(s => s.clipe)])].filter(c => c >= 0).sort((a, b) => a - b);
}

/**
 * O que se vê no instante `t`: [{ clipe, tempo, peso }], com o tempo contado desde que essa animação
 * começou. Durante a passagem são duas, e os pesos somam 1.
 */
export function animacoesEm(clipe, seguintes, t) {
  const passos = [{ t: 0, clipe }, ...seguintes];
  let i = 0;
  while (i + 1 < passos.length && t >= passos[i + 1].t) i++;
  const atual = passos[i], anterior = passos[i - 1];
  const tempo = t - atual.t;
  if (!anterior || anterior.clipe === atual.clipe) return [{ clipe: atual.clipe, tempo, peso: 1 }];
  // Numa animação curta, a passagem acaba antes de começar a seguinte
  const fim = passos[i + 1]?.t ?? Infinity;
  const k = Math.min(1, tempo / Math.min(PASSAGEM, fim - atual.t));
  const peso = k * k * (3 - 2 * k);
  if (peso >= 1) return [{ clipe: atual.clipe, tempo, peso: 1 }];
  return [
    { clipe: anterior.clipe, tempo: t - anterior.t, peso: 1 - peso },
    { clipe: atual.clipe, tempo, peso },
  ];
}

/** Junta uma animação no instante `t`; no início, ou em cima de outra, vai para o meio do que sobra */
export function juntarSeguinte(seguintes, t, duracao, clipe) {
  const ocupado = x => x < MINIMO || x > duracao - MINIMO || seguintes.some(s => Math.abs(s.t - x) < MINIMO);
  const ultimo = seguintes.at(-1)?.t ?? 0;
  const novo = ocupado(t) ? (ultimo + duracao) / 2 : t;
  return ocupado(novo) ? seguintes : [...seguintes, { t: Math.round(novo * 100) / 100, clipe }].sort((a, b) => a.t - b.t);
}
