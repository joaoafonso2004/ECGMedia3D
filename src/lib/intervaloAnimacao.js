/**
 * O intervalo de tempo em que uma animação acontece: validar, mover os limites e
 * esticar ou cortar os pontos. Só contas, usadas na linha do tempo do criador de vídeo.
 */

const limitar = (n, min, max) => Math.min(max, Math.max(min, n));

export function normalizarIntervalo(entrada, limite) {
  if (!Number.isFinite(entrada?.inicio) || !Number.isFinite(entrada?.fim)) return null;
  const inicio = limitar(entrada.inicio, 0, limite);
  const fim = limitar(entrada.fim, 0, limite);
  return fim > inicio ? { inicio, fim } : null;
}

export function instanteNoIntervalo(t, intervalo) {
  return intervalo ? limitar(t, intervalo.inicio, intervalo.fim) : t;
}

export function intervaloDosPontos(pontos, intervalo, limite) {
  const inicio = Math.min(intervalo?.inicio ?? pontos[0]?.t ?? 0, limite);
  const fim = Math.min(intervalo?.fim ?? pontos.at(-1)?.t ?? limite, limite);
  return { inicio, fim };
}

export function moverLimite({ inicio, fim }, lado, t, margem, limite) {
  const intervalo = { inicio, fim };
  if (fim <= inicio) {
    if (lado === 'inicio' && fim >= margem) return { inicio: limitar(t, 0, fim - margem), fim };
    return intervalo;
  }
  const minimo = Math.min(margem, fim - inicio);
  if (lado === 'inicio') intervalo.inicio = limitar(t, 0, fim - minimo);
  else intervalo.fim = limitar(t, inicio + minimo, limite);
  return intervalo;
}

/** Sem esticar, os pontos ficam guardados no mesmo instante, mesmo se ficarem fora da faixa. */
export function ajustarFaixaDosPontos(pontos, intervalo, { lado, t, margem, limite, esticar, valores, maxPontos }) {
  if (pontos.length < 2) return { pontos, intervalo };
  const origem = intervaloDosPontos(pontos, intervalo, limite);
  const destino = moverLimite(origem, lado, t, margem, limite);
  if (destino.inicio === origem.inicio && destino.fim === origem.fim) return { pontos, intervalo };
  if (!esticar || origem.fim <= origem.inicio) return { pontos, intervalo: destino };

  // Se a faixa tinha sido aparada, as suas pontas podem estar entre dois pontos.
  const pontas = [origem.inicio, origem.fim].map(tempo =>
    pontos.find(p => p.t === tempo) ?? { t: tempo, ...valores(tempo), transicao: 'linear' });
  const escala = (destino.fim - destino.inicio) / (origem.fim - origem.inicio);
  let internos = pontos.filter(p => p.t > origem.inicio && p.t < origem.fim);
  if (internos.length > maxPontos - 2) {
    internos = Array.from({ length: maxPontos - 2 }, (_, i) =>
      internos[Math.round(i * (internos.length - 1) / (maxPontos - 3))]);
  }
  const fatia = internos
    .map(p => ({ ...p, t: destino.inicio + (p.t - origem.inicio) * escala }));
  return {
    pontos: [{ ...pontas[0], t: destino.inicio }, ...fatia, { ...pontas[1], t: destino.fim }],
    intervalo: null,
  };
}
