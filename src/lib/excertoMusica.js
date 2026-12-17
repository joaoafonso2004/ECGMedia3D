/** Intervalo do ficheiro, em segundos. Um fim vazio acompanha a duração do ficheiro. */
export function intervaloDaMusica(inicio, fim, duracao) {
  const minimo = Math.min(0.05, duracao);
  const limitar = (valor, min, max) => Math.min(max, Math.max(min, valor));
  const a = limitar(Number.isFinite(inicio) ? inicio : 0, 0, duracao - minimo);
  const b = limitar(Number.isFinite(fim) ? fim : duracao, a + minimo, duracao);
  return { inicio: a, fim: b, duracao: b - a, minimo };
}
