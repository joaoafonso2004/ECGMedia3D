/**
 * Dividir um modelo 3D em peças, para o "abrir em peças" do criador de
 * vídeo. Um GLB traz muitas vezes tudo numa só malha, por isso as peças
 * procuram-se na própria geometria: dois triângulos que partilham um vértice
 * são da mesma peça. Se o modelo for mesmo uma peça só (uma pedra, um
 * abacate), parte-se em cacos.
 *
 * Só contas com listas de números, sem three.js: os testes correm em Node
 * (tests/pecas.test.mjs).
 */

/**
 * A peça de cada vértice: { peca, total }.
 *   posicoes — x, y, z de cada vértice, seguidos
 *   indices  — os três vértices de cada triângulo, ou null se vierem por ordem
 */
export function encontrarPecas(posicoes, indices = null) {
  const n = posicoes.length / 3;
  const pai = new Uint32Array(n);
  for (let i = 0; i < n; i++) pai[i] = i;
  const raiz = i => {
    while (pai[i] !== i) {
      pai[i] = pai[pai[i]];
      i = pai[i];
    }
    return i;
  };
  const juntar = (a, b) => {
    const ra = raiz(a);
    const rb = raiz(b);
    if (ra !== rb) pai[rb] = ra;
  };

  // Vértices no mesmo sítio são o mesmo (os ficheiros repetem-nos onde muda a cor ou a textura)
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < posicoes.length; i++) {
    min[i % 3] = Math.min(min[i % 3], posicoes[i]);
    max[i % 3] = Math.max(max[i % 3], posicoes[i]);
  }
  const lado = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
  const PASSOS = 65536;
  const casa = (i, eixo) => Math.round(((posicoes[i * 3 + eixo] - min[eixo]) / lado) * PASSOS);
  const vistos = new Map();
  for (let i = 0; i < n; i++) {
    const chave = casa(i, 0) + (casa(i, 1) + casa(i, 2) * (PASSOS + 1)) * (PASSOS + 1);
    const outro = vistos.get(chave);
    if (outro === undefined) vistos.set(chave, i);
    else juntar(outro, i);
  }

  const cantos = indices ? indices.length : n;
  const vertice = k => (indices ? indices[k] : k);
  for (let k = 0; k + 2 < cantos; k += 3) {
    juntar(vertice(k), vertice(k + 1));
    juntar(vertice(k), vertice(k + 2));
  }
  return numerar(n, raiz);
}

/** Troca os grupos por números seguidos, a partir de 0 */
function numerar(n, grupoDe) {
  const numeros = new Map();
  const peca = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const g = grupoDe(i);
    if (!numeros.has(g)) numeros.set(g, numeros.size);
    peca[i] = numeros.get(g);
  }
  return { peca, total: numeros.size };
}

/**
 * Parte em cacos: cada triângulo fica com o ponto de partida mais próximo, e
 * os pontos de partida estão espalhados pelo modelo. As posições têm de vir
 * sem índices (três vértices seguidos por triângulo).
 */
export function partirEmCacos(posicoes, quantos = 60) {
  const triangulos = Math.floor(posicoes.length / 9);
  const centro = (k, eixo) => (posicoes[k * 9 + eixo] + posicoes[k * 9 + 3 + eixo] + posicoes[k * 9 + 6 + eixo]) / 3;
  const partida = Array.from({ length: Math.min(quantos, triangulos) }, (_, i) => {
    const k = Math.floor((i * triangulos) / Math.min(quantos, triangulos));
    return [centro(k, 0), centro(k, 1), centro(k, 2)];
  });
  const doTriangulo = new Uint32Array(triangulos);
  for (let k = 0; k < triangulos; k++) {
    const c = [centro(k, 0), centro(k, 1), centro(k, 2)];
    let melhor = Infinity;
    partida.forEach((p, i) => {
      const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
      if (d < melhor) {
        melhor = d;
        doTriangulo[k] = i;
      }
    });
  }
  return numerar(triangulos * 3, i => doTriangulo[Math.floor(i / 3)]);
}

/** O centro de cada peça (a média dos vértices): x, y, z seguidos */
export function centrosDasPecas(posicoes, { peca, total }) {
  const centros = new Float32Array(total * 3);
  const quantos = new Uint32Array(total);
  peca.forEach((g, i) => {
    quantos[g] += 1;
    for (let e = 0; e < 3; e++) centros[g * 3 + e] += posicoes[i * 3 + e];
  });
  for (let i = 0; i < centros.length; i++) centros[i] /= quantos[Math.floor(i / 3)] || 1;
  return centros;
}
