/*
 * Um modelo GLB mais leve, com o mesmo aspeto e as mesmas animações: junta o que está repetido,
 * tira o que não se usa, comprime a geometria e as animações (Meshopt) e passa as texturas a WebP.
 * O desenho das texturas (reduzirImagem) vem de fora, para isto também correr nos testes.
 * No browser corre à parte (modeloLeve.worker.js). Testes em tests/modelo_leve.test.mjs.
 */

import { Logger, WebIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, listTextureSlots, meshopt, normals, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

/** Lado máximo das texturas, em píxeis */
export const LADO_TEXTURA = 2048;

/** Abaixo deste ganho não compensa trocar o ficheiro da pessoa */
const GANHO_MINIMO = 0.05;

const COMPRIMIDOS = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression'];
const CONHECIDAS = new Set(ALL_EXTENSIONS.map(e => e.EXTENSION_NAME));

/** O cabeçalho JSON de um GLB; null se não for um GLB versão 2 */
export function jsonDoGlb(bytes) {
  if (!bytes || bytes.byteLength < 20) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(4, true) !== 2 || v.getUint32(16, true) !== 0x4e4f534a) return null;
  const tamanho = v.getUint32(12, true);
  if (20 + tamanho > bytes.byteLength) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + tamanho)));
  } catch {
    return null;
  }
}

/** false se o ficheiro já vier comprimido, apontar para outros ficheiros ou usar algo que se perdia */
export function podeAliviar(json) {
  if (!json) return false;
  const usadas = json.extensionsUsed ?? [];
  if (usadas.some(e => COMPRIMIDOS.includes(e) || !CONHECIDAS.has(e))) return false;
  return ![...(json.buffers ?? []), ...(json.images ?? [])].some(x => x.uri && !x.uri.startsWith('data:'));
}

/** true se o ficheiro novo compensa: mais pequeno em pelo menos 5% */
export function compensa(antes, depois) {
  return depois > 0 && depois <= antes * (1 - GANHO_MINIMO);
}

/**
 * O que não pode mudar: as animações (nome, ordem e duração), os ossos e o tamanho do modelo. Com
 * ossos, o tamanho não se compara: a compressão guarda a escala nas matrizes deles, e não na malha.
 */
export function resumoDoModelo(documento) {
  const raiz = documento.getRoot();
  const cena = raiz.getDefaultScene() ?? raiz.listScenes()[0];
  return {
    animacoes: raiz.listAnimations().map(a => ({
      nome: a.getName(),
      duracao: Math.max(0, ...a.listSamplers().map(s => s.getInput()?.getMax([])[0] ?? 0)),
    })),
    ossos: raiz.listSkins().map(s => s.listJoints().length),
    caixa: cena && !raiz.listSkins().length ? getBounds(cena) : null,
  };
}

function iguais(a, b) {
  const perto = (x, y, folga) => Math.abs(x - y) <= folga || x === y;
  if (a.animacoes.length !== b.animacoes.length || a.ossos.join() !== b.ossos.join()) return false;
  if (!a.animacoes.every((x, i) => x.nome === b.animacoes[i].nome && perto(x.duracao, b.animacoes[i].duracao, 1e-3))) return false;
  if (!a.caixa || !b.caixa) return !a.caixa === !b.caixa;
  const maior = Math.max(...a.caixa.max.map((v, i) => v - a.caixa.min[i])) || 1;
  return ['min', 'max'].every(k => a.caixa[k].every((v, i) => perto(v, b.caixa[k][i], maior * 0.01)));
}

function leitor() {
  return new WebIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

/** O formato deixa omitir as matrizes de origem dos ossos quando são a identidade, mas a compressão precisa delas */
function completarOssos(documento) {
  const raiz = documento.getRoot();
  for (const esqueleto of raiz.listSkins().filter(s => !s.getInverseBindMatrices())) {
    const n = esqueleto.listJoints().length;
    const matrizes = Float32Array.from({ length: n * 16 }, (_, i) => ((i % 16) % 5 === 0 ? 1 : 0));
    esqueleto.setInverseBindMatrices(documento.createAccessor().setType('MAT4').setArray(matrizes)
      .setBuffer(raiz.listBuffers()[0] ?? documento.createBuffer()));
  }
}

function faltamNormais(documento) {
  return documento.getRoot().listMeshes().some(m => m.listPrimitives().some(p => p.getMode() >= 4 && !p.getAttribute('NORMAL')));
}

/** Passa a WebP as texturas PNG e JPEG que fiquem mais pequenas assim */
async function aliviarTexturas(documento, reduzirImagem) {
  let mudou = false;
  // Uma de cada vez: várias texturas grandes abertas ao mesmo tempo enchem a memória
  for (const textura of documento.getRoot().listTextures()) {
    const imagem = textura.getImage();
    if (!imagem || !['image/png', 'image/jpeg'].includes(textura.getMimeType())) continue;
    const relevo = listTextureSlots(textura).some(s => /normal/i.test(s));
    const nova = await reduzirImagem(imagem, { mime: textura.getMimeType(), lado: LADO_TEXTURA, qualidade: relevo ? 0.94 : 0.86 });
    if (!nova || nova.byteLength >= imagem.byteLength) continue;
    textura.setImage(nova).setMimeType('image/webp').setURI('');
    mudou = true;
  }
  if (mudou) documento.createExtension(EXTTextureWebP).setRequired(true);
}

/**
 * Os bytes do modelo mais leve, ou null se ficar melhor o original (já comprimido, sem ganho, ou
 * se alguma coisa mudasse no modelo).
 *   reduzirImagem(bytes, { mime, lado, qualidade }) → bytes WebP, ou null para deixar a textura
 */
export async function aliviarModelo(bytes, { reduzirImagem = null } = {}) {
  if (!podeAliviar(jsonDoGlb(bytes))) return null;
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

  const io = leitor();
  const documento = await io.readBinary(bytes);
  const antes = resumoDoModelo(documento);

  await documento.transform(
    dedup(),
    prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true, keepExtras: true }),
  );
  // Sem normais, as faces são planas. Ficam escritas antes de se juntarem os vértices, senão passavam a redondas
  if (faltamNormais(documento)) await documento.transform(normals({ overwrite: false }));
  await documento.transform(weld());
  completarOssos(documento);
  if (reduzirImagem) await aliviarTexturas(documento, reduzirImagem);
  await documento.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeTexcoord: 14 }));

  const leve = await io.writeBinary(documento);
  if (!compensa(bytes.byteLength, leve.byteLength)) return null;
  return iguais(antes, resumoDoModelo(await io.readBinary(leve))) ? leve : null;
}
