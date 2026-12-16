import * as THREE from 'three';

const AMOSTRAS = 6;
const OBTURADOR = 0.5;

/** Integra cada intervalo pelo ponto médio, sem sair dos 150 quadros. */
export function subquadros(q) {
  return Array.from({ length: AMOSTRAS }, (_, i) =>
    THREE.MathUtils.clamp(q + ((i + 0.5) / AMOSTRAS - 0.5) * OBTURADOR, 1, 150));
}

/** Direção do centro do modelo para a luz. Zero fica à frente, a 90° fica à direita. */
export function direcaoLuz({ azimute, elevacao }) {
  const a = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(azimute, -180, 180));
  const e = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(elevacao, 10, 80));
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

/** Raio com sinal. As distâncias da cena passam de metros a milímetros. */
export function raioDesfoque({ lente, fstop, sensor }, foco, lado, profundidade) {
  const escala = lente * lente * lado / (2 * fstop * sensor * (1000 * foco - lente));
  return escala * (1 - foco / profundidade);
}

/** O filtro de oclusão deve usar a mesma sequência sempre que se abre o estúdio. */
export function ruidoOclusao(tamanho) {
  let x = 1729;
  return Uint8Array.from({ length: tamanho }, () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x & 255;
  });
}
