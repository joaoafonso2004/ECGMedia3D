/**
 * O que um modelo 3D (GLB) diz de si no início do ficheiro: os triângulos, as animações, o tamanho
 * e a licença. Lê-se só essa parte, sem descarregar a geometria nem as imagens.
 *
 * Um GLB começa por 12 bytes (a marca "glTF", a versão e o tamanho total), seguidos de um bloco
 * de texto JSON com a lista de tudo o que o ficheiro tem.
 */

const MARCA = 0x46546c67; // "glTF"
const BLOCO_JSON = 0x4e4f534a; // "JSON"
const INICIO_JSON = 20;
const MAIOR_JSON = 4 * 1024 * 1024;

/** Quantos bytes é preciso ler: 20 para começar, depois até ao fim do JSON. Dá erro se não for um GLB. */
export function bytesPrecisos(bytes) {
  if (bytes.length < INICIO_JSON) return INICIO_JSON;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tamanho = v.getUint32(12, true);
  if (v.getUint32(0, true) !== MARCA || v.getUint32(16, true) !== BLOCO_JSON || tamanho > MAIOR_JSON) {
    throw new Error('O ficheiro não é um GLB.');
  }
  return INICIO_JSON + tamanho;
}

/** Os triângulos de uma malha; as linhas e os pontos não contam */
function triangulosDaMalha(gltf, malha) {
  return (malha?.primitives ?? []).reduce((soma, p) => {
    const n = gltf.accessors?.[p.indices ?? p.attributes?.POSITION]?.count ?? 0;
    const modo = p.mode ?? 4;
    if (modo === 4) return soma + Math.floor(n / 3);
    if (modo === 5 || modo === 6) return soma + Math.max(0, n - 2);
    return soma;
  }, 0);
}

/** Uma malha usada duas vezes na cena conta duas vezes: é o que a placa gráfica desenha */
function triangulosDaCena(gltf) {
  const nos = gltf.nodes ?? [];
  const cena = gltf.scenes?.[gltf.scene ?? 0];
  const vistos = new Set();
  let soma = 0;
  const porVer = [...(cena?.nodes ?? [])];
  while (porVer.length > 0) {
    const i = porVer.pop();
    if (vistos.has(i) || !nos[i]) continue;
    vistos.add(i);
    soma += triangulosDaMalha(gltf, gltf.meshes?.[nos[i].mesh]);
    porVer.push(...(nos[i].children ?? []));
  }
  return soma;
}

/** bytes: pelo menos bytesPrecisos(bytes). Devolve { triangulos, animacoes, bytes, licenca }. */
export function lerCabecalhoGlb(bytes) {
  const fim = bytesPrecisos(bytes);
  if (bytes.length < fim) throw new Error('Falta uma parte do ficheiro.');
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(INICIO_JSON, fim)));
  return {
    triangulos: triangulosDaCena(gltf),
    animacoes: gltf.animations?.length ?? 0,
    bytes: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true),
    licenca: String(gltf.asset?.copyright ?? '').trim() || null,
  };
}
