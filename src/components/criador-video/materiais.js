/**
 * O aspeto dos objetos do criador de vídeo: os materiais (metal, vidro,
 * raio-X…) e a divisão em peças, para o "abrir em peças".
 */

import * as THREE from 'three';
import { centrosDasPecas, encontrarPecas, partirEmCacos } from '@/lib/pecas';

/* ─── Materiais ────────────────────────────────────────────────── */

/** Três tons certos, sem passagens: a luz fica como num desenho animado */
let tonsDoDesenho = null;
function tons() {
  if (!tonsDoDesenho) {
    tonsDoDesenho = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
    tonsDoDesenho.minFilter = THREE.NearestFilter;
    tonsDoDesenho.magFilter = THREE.NearestFilter;
    tonsDoDesenho.needsUpdate = true;
  }
  return tonsDoDesenho;
}

/** Só se veem as bordas, umas através das outras, como numa radiografia */
const RAIO_X = `
  float borda = pow(1.0 - abs(dot(normalize(vViewPosition), normalize(normal))), 1.6);
  outgoingLight = emissive * (0.3 + 1.7 * borda);
  diffuseColor.a = clamp(opacity * (0.07 + borda), 0.0, 1.0);
  #include <opaque_fragment>`;

const RECEITAS = {
  original: (cor, f) => (f ? f.clone() : RECEITAS.liso(cor)),
  liso: cor => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.5, metalness: 0 }),
  // Com um pouco de luz própria: uma face lisa de metal, como a de uma letra, ficava preta em cenas escuras
  metal: cor => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.28, metalness: 0.9, emissive: cor, emissiveIntensity: 0.4 }),
  vidro: cor => new THREE.MeshPhysicalMaterial({ color: cor, roughness: 0.04, transmission: 1, thickness: 1.2, ior: 1.45 }),
  desenho: (cor, f) => new THREE.MeshToonMaterial({
    color: f?.color ?? cor, map: f?.map ?? null, vertexColors: f?.vertexColors ?? false, gradientMap: tons(),
  }),
  arame: cor => new THREE.MeshBasicMaterial({ color: cor, wireframe: true, toneMapped: false }),
  raiox: cor => {
    const m = new THREE.MeshLambertMaterial({ color: '#000000', emissive: cor, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false });
    m.onBeforeCompile = programa => {
      programa.fragmentShader = programa.fragmentShader.replace('#include <opaque_fragment>', RAIO_X);
    };
    m.customProgramCacheKey = () => 'raiox';
    return m;
  },
};

/**
 * Um material novo, com a cor (nos que a usam). `doFicheiro` é o que veio com
 * o modelo; os textos e as formas não trazem nenhum. Guarda como era, porque
 * a opacidade muda durante o vídeo.
 */
export function criarMaterial(material, cor, doFicheiro = null) {
  const m = (RECEITAS[material] ?? RECEITAS.original)(cor, doFicheiro);
  m.userData = { opacidade: m.opacity, transparente: m.transparent };
  return m;
}

/** A opacidade e a abertura das peças deste instante (estado: o de lib/cenaVideo.js) */
export function atualizarMaterial(m, { opacidade, explodir }) {
  const passaLuz = m.userData.transparente || opacidade < 1;
  if (m.transparent !== passaLuz) {
    m.transparent = passaLuz;
    m.needsUpdate = true;
  }
  m.opacity = m.userData.opacidade * opacidade;
  if (m.userData.abrir) m.userData.abrir.value = explodir;
}

/** Deixa o material afastar as peças: cada vértice anda na direção da sua peça (aDesvio), tanto quanto disser `abrir` */
export function abrirMaterial(m) {
  const abrir = { value: 0 };
  const antes = m.onBeforeCompile;
  const chave = m.customProgramCacheKey();
  m.userData.abrir = abrir;
  m.onBeforeCompile = (programa, gl) => {
    antes?.call(m, programa, gl);
    programa.uniforms.uAbrir = abrir;
    programa.vertexShader = `attribute vec3 aDesvio;\nuniform float uAbrir;\n${programa.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aDesvio * uAbrir;')}`;
  };
  m.customProgramCacheKey = () => `${chave}-abrir`;
}

/* ─── Peças ────────────────────────────────────────────────────── */

const MIN_PECAS = 5; // com menos do que isto, o modelo parte-se em cacos
const CACOS = 70;

/** Outra geometria com os mesmos dados (sem os copiar), para lhe juntar o aDesvio */
function partilhar(g) {
  const nova = new THREE.BufferGeometry();
  nova.setIndex(g.index);
  for (const [nome, atributo] of Object.entries(g.attributes)) nova.setAttribute(nome, atributo);
  nova.morphAttributes = g.morphAttributes;
  nova.morphTargetsRelative = g.morphTargetsRelative;
  g.groups.forEach(x => nova.addGroup(x.start, x.count, x.materialIndex));
  return nova;
}

function posicoesDe(g) {
  const p = g.attributes.position;
  const r = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    r[i * 3] = p.getX(i);
    r[i * 3 + 1] = p.getY(i);
    r[i * 3 + 2] = p.getZ(i);
  }
  return r;
}

const prontas = new WeakMap(); // árvore → geometrias já divididas (as cópias do mesmo modelo partilham-nas)

/**
 * As geometrias da árvore, pela ordem das malhas, com o desvio de cada
 * vértice: do centro do modelo para o centro da peça a que pertence. Com a
 * abertura 1, cada peça fica ao dobro da distância do centro.
 */
export function dividirEmPecas(raiz) {
  if (prontas.has(raiz)) return prontas.get(raiz);
  raiz.updateWorldMatrix(true, true);
  const paraRaiz = raiz.matrixWorld.clone().invert();
  const centro = new THREE.Box3().setFromObject(raiz).getCenter(new THREE.Vector3()).applyMatrix4(paraRaiz);
  const malhas = [];
  raiz.traverse(m => { if (m.isMesh) malhas.push(m); });

  let partes = malhas.map(m => {
    const posicoes = posicoesDe(m.geometry);
    return { geometria: partilhar(m.geometry), posicoes, ...encontrarPecas(posicoes, m.geometry.index?.array) };
  });
  if (partes.reduce((n, p) => n + p.total, 0) < MIN_PECAS) {
    partes = malhas.map(m => {
      const geometria = m.geometry.index ? m.geometry.toNonIndexed() : partilhar(m.geometry);
      const posicoes = posicoesDe(geometria);
      return { geometria, posicoes, ...partirEmCacos(posicoes, Math.ceil(CACOS / malhas.length)) };
    });
  }

  const geometrias = partes.map(({ geometria, posicoes, peca, total }, i) => {
    const centros = centrosDasPecas(posicoes, { peca, total });
    const daMalha = paraRaiz.clone().multiply(malhas[i].matrixWorld);
    const voltar = new THREE.Matrix3().setFromMatrix4(daMalha).invert();
    const desvios = Array.from({ length: total }, (_, g) => (
      new THREE.Vector3().fromArray(centros, g * 3).applyMatrix4(daMalha).sub(centro).applyMatrix3(voltar)));
    const porVertice = new Float32Array(peca.length * 3);
    peca.forEach((g, v) => desvios[g].toArray(porVertice, v * 3));
    geometria.setAttribute('aDesvio', new THREE.BufferAttribute(porVertice, 3));
    return geometria;
  });
  prontas.set(raiz, geometrias);
  return geometrias;
}
