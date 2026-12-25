/**
 * As curvas de velocidade entre dois pontos de um movimento (suave, linear, com mola…).
 * Recebem e devolvem o progresso: 0 é o início e 1 é o fim.
 */

const curvas = {
  suave: k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
  linear: k => k,
  acelerar: k => k * k * k,
  travar: k => 1 - Math.pow(1 - k, 3),
  mola: k => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2),
  ressalto: k => {
    const n = 7.5625;
    const d = 2.75;
    if (k < 1 / d) return n * k * k;
    if (k < 2 / d) return n * (k - 1.5 / d) ** 2 + 0.75;
    if (k < 2.5 / d) return n * (k - 2.25 / d) ** 2 + 0.9375;
    return n * (k - 2.625 / d) ** 2 + 0.984375;
  },
  corte: k => (k < 1 ? 0 : 1),
};

export const transicaoValida = valor => Object.hasOwn(curvas, valor);
export const progressoDaTransicao = (valor, k) => (transicaoValida(valor) ? curvas[valor] : curvas.suave)(k);
