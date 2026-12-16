/*
 * Um estúdio montado com um modelo, pronto a desenhar em qualquer quadro (de 1 a 150, como no Blender).
 * Serve à capa (um quadro) e ao criador de vídeo (todos, esticados pela duração do vídeo).
 * O modelo é encaixado como o Blender faz: a maior medida = est.alvo, o centro na origem.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { comPenumbra, shaderCor } from './comum';
import { LUZ_CERTA, comLuzDoModelo, medirLuzDoModelo } from './luz';
import { ESTUDIOS, estudioDisponivel } from './lista';

const MODULOS = {
  claro: () => import('./claro'),
  betao: () => import('./betao'),
  escuro: () => import('./escuro'),
  cor: () => import('./cor'),
  foco: () => import('./foco'),
  post: () => import('./post'),
};

/** Os quadros da animação do Blender */
export const QUADROS = 150;

function carregadorGltf() {
  const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.5/');
  return new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
}

/** O modelo num grupo, com o tamanho do Blender e o centro na origem. `rotacao`: a orientação guardada com o modelo (graus) */
async function carregarModelo(url, est, estudio, modulo, carregador, rotacao) {
  const obj = (await carregador.loadAsync(url)).scene;
  // Luzes e câmaras que venham no ficheiro ficam de fora: a luz é a do estúdio
  const aTirar = [];
  obj.traverse(o => { if (o.isLight || o.isCamera) aTirar.push(o); });
  for (const o of aTirar) o.removeFromParent();
  obj.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = estudio.modeloRecebeSombra;
    for (const c of estudio.camadasDoModelo) o.layers.enable(c);
    if (estudio.modeloRecebeSombra && modulo.SOMBRAS === THREE.BasicShadowMap) {
      for (const m of [o.material].flat()) comPenumbra(m);
    }
  });
  const virado = new THREE.Group();
  virado.rotation.set(...rotacao.map(THREE.MathUtils.degToRad));
  virado.add(obj);
  virado.updateMatrixWorld(true);
  const caixa = new THREE.Box3().setFromObject(virado, true);
  const tam = caixa.getSize(new THREE.Vector3());
  const centro = caixa.getCenter(new THREE.Vector3());
  virado.position.sub(centro);
  const s = est.alvo / Math.max(tam.x, tam.y, tam.z, 1e-6);
  const ctrl = new THREE.Group();
  ctrl.add(virado);
  ctrl.scale.setScalar(s);
  const m = { largura: tam.x * s, fundo: tam.z * s, altura: tam.y * s };
  m.raio = 0.5 * Math.hypot(m.largura, m.fundo);
  return { ctrl, m };
}

function libertar(scene) {
  scene.traverse(o => {
    o.geometry?.dispose();
    for (const m of [o.material].flat().filter(Boolean)) {
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
  });
  scene.environment?.dispose();
}

/** A lente do Blender no formato do desenho: o sensor vai no lado maior, como o "Auto" do Blender */
function acertarLente(camera, est, largura, altura) {
  const aspeto = largura / altura;
  const meio = Math.atan(est.camara.sensor / 2 / est.camara.lente);
  camera.fov = THREE.MathUtils.radToDeg(aspeto >= 1 ? 2 * Math.atan(Math.tan(meio) / aspeto) : 2 * meio);
  camera.aspect = aspeto;
  camera.updateProjectionMatrix();
}

/**
 * Monta o estúdio `estudio` (um dos ESTUDIOS de lista.js) com o modelo em `url` no renderer dado.
 * Devolve { camera, desenhar(q), mudar({ cor, post }), dispose() }. O tamanho é sempre o do renderer;
 * a distância da câmara é a do formato que ele tem ao abrir (para outro formato, abre-se outra vez).
 */
export async function abrirPalco({ renderer, estudio, url, rotacao = [0, 0, 0] }) {
  if (!estudioDisponivel(estudio) || !MODULOS[estudio]) throw new Error(`Estúdio desconhecido: ${estudio}`);
  const def = ESTUDIOS.find(e => e.id === estudio);
  const [modulo, est] = await Promise.all([
    MODULOS[estudio](),
    fetch(`${def.pasta}/estudio.json`).then(r => { if (!r.ok) throw new Error(`Falta ${def.pasta}/estudio.json`); return r.json(); }),
  ]);

  renderer.toneMapping = THREE.NoToneMapping; // a cor final é do último passo (shaderCor)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = modulo.SOMBRAS;
  const tam = renderer.getDrawingBufferSize(new THREE.Vector2());
  est.camara.aspeto_real = tam.x / tam.y; // a distância da câmara depende do formato (comum.js, distancia)
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);

  // Oclusão de ambiente (as sombras finas que a luz 360° não dá) e a cor do Blender no fim.
  // Alvo com multiamostragem, para as arestas e o texto não ficarem serrilhados.
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(tam.x, tam.y, { type: THREE.HalfFloatType, samples: 4 }));
  composer.setPixelRatio(1);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, tam.x, tam.y);
  ao.output = GTAOPass.OUTPUT.Default;
  ao.blendIntensity = 0.85;
  ao.updateGtaoMaterial({ radius: 0.07, distanceExponent: 1.2, thickness: 1, scale: 1, samples: 16 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  composer.addPass(ao);
  composer.addPass(new ShaderPass(shaderCor(est.exposicao ?? 0)));

  let montado = null, modelo = null;
  const luzDoModelo = { value: 1 };
  try {
    const carregador = carregadorGltf();
    montado = await modulo.montar({ renderer, scene, carregador, pasta: def.pasta, est });
    modelo = await carregarModelo(url, est, montado, modulo, carregador, rotacao);
    scene.add(modelo.ctrl);
    montado.colocar(modelo);
    modelo.ctrl.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) comLuzDoModelo(m, luzDoModelo); });
  } catch (e) {
    montado?.dispose?.();
    ao.dispose();
    composer.dispose();
    libertar(scene);
    throw e;
  }

  // O tamanho pode mudar entre desenhos (a página, a gravação no tamanho final)
  const agora = new THREE.Vector2();
  let largura = 0, altura = 0;
  function acertarTamanho() {
    renderer.getDrawingBufferSize(agora);
    if (agora.x === largura && agora.y === altura) return;
    largura = agora.x;
    altura = agora.y;
    composer.setSize(largura, altura);
    acertarLente(camera, est, largura, altura);
  }

  /** Põe o modelo, a câmara e as luzes no quadro q (de 1 a 150; pode ter casas decimais) */
  function posar(q) {
    const i = Math.min(Math.max(q, 1), QUADROS) - 1;
    const a = Math.floor(i), b = Math.min(a + 1, QUADROS - 1);
    const e = est.curva[a] + (est.curva[b] - est.curva[a]) * (i - a);
    montado.pose(modelo, e, camera, i + 1);
    montado.antesDeDesenhar({});
  }

  // A luz no modelo (luz.js): mede-se uma vez, ao abrir, e serve para todos os quadros
  acertarTamanho();
  luzDoModelo.value = medirLuzDoModelo({
    renderer, scene, camera, modelo, posar, exposicao: est.exposicao ?? 0, certa: est.luz_certa ?? LUZ_CERTA,
  });

  return {
    camera,
    /** Desenha o quadro q (de 1 a 150; pode ter casas decimais) */
    desenhar(q) {
      acertarTamanho();
      posar(q);
      composer.render();
    },
    /** As escolhas de cada estúdio: a cor do papel (Cor) e os textos do post (Sai do post) */
    mudar({ cor, post } = {}) {
      if (cor) montado.mudarCor?.(cor);
      if (post) montado.mudarPost?.(post);
    },
    dispose() {
      montado.dispose?.();
      ao.dispose();
      composer.dispose();
      libertar(scene);
    },
  };
}
