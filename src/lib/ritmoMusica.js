/**
 * A força da música em cada instante, para os objetos do criador de vídeo
 * dançarem com ela. Só contas com as amostras do som: os testes correm em
 * Node (tests/ritmo_musica.test.mjs).
 */

const POR_SEGUNDO = 60; // medidas de força por segundo
const GRAVES = 180;     // Hz: contam sobretudo os graves, que é onde está a batida
const DESCIDA = 0.82;   // quanto fica da força de uma medida para a seguinte (sobe logo, desce devagar)

/**
 * amostras: os valores do som (-1 a 1); taxa: quantos há por segundo.
 * Devolve a função (segundos) → força, de 0 (silêncio) a 1 (o mais forte da música).
 */
export function forcaDoSom(amostras, taxa) {
  const passo = Math.max(1, Math.round(taxa / POR_SEGUNDO));
  const total = Math.ceil(amostras.length / passo);
  const medidas = new Float32Array(total);
  const k = 1 - Math.exp((-2 * Math.PI * GRAVES) / taxa);
  let grave = 0;
  let maior = 0;
  for (let i = 0; i < total; i++) {
    let soma = 0;
    let n = 0;
    for (let j = i * passo; j < Math.min(amostras.length, (i + 1) * passo); j++) {
      grave += k * (amostras[j] - grave);
      soma += grave * grave;
      n += 1;
    }
    const agora = Math.sqrt(soma / (n || 1));
    medidas[i] = Math.max(agora, i ? medidas[i - 1] * DESCIDA : 0);
    maior = Math.max(maior, medidas[i]);
  }
  if (maior < 1e-4) return () => 0; // silêncio
  return segundos => {
    const x = Math.max(0, segundos) * (taxa / passo);
    const i = Math.floor(x);
    const a = medidas[i] ?? 0;
    const b = medidas[i + 1] ?? a;
    return (a + (b - a) * (x - i)) / maior;
  };
}
