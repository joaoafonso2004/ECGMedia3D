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
import { direcaoLuz, ruidoOclusao, subquadros } from './qualidade';
import { instanteNoIntervalo } from '../intervaloAnimacao';
import { criarDesfoque } from './desfoque';
import { criarAcabamento } from './acabamento';
import { ajustarCamara, ajustarObjeto } from './pose';
import { animarModelo, caixaDoModelo, completarNormais } from './modelo';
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
/** A duração da animação do Blender: 150 quadros a 30 por segundo */
const SEGUNDOS = 5;

function carregadorGltf() {
  const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.5/');
  return new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
}

/**
 * O modelo num grupo, com o tamanho do Blender e o centro na origem. `rotacao`: a orientação guardada
 * com o modelo (graus). `clipe` e `seguintes`: as animações do ficheiro que toca (lib/sequenciaAnimacao.js)
 */
async function carregarModelo(url, est, estudio, modulo, carregador, rotacao, clipe, seguintes) {
  const { scene: obj, animations } = await carregador.loadAsync(url);
  // Luzes e câmaras que venham no ficheiro ficam de fora: a luz é a do estúdio
  const aTirar = [];
  obj.traverse(o => { if (o.isLight || o.isCamera) aTirar.push(o); });
  for (const o of aTirar) o.removeFromParent();
  completarNormais(obj);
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
  const animacao = animarModelo(obj, animations, clipe, seguintes);
  const caixa = caixaDoModelo(virado, animacao);
  const tam = caixa.getSize(new THREE.Vector3());
  const centro = caixa.getCenter(new THREE.Vector3());
  virado.position.sub(centro);
  const s = est.alvo / Math.max(tam.x, tam.y, tam.z, 1e-6);
  const ctrl = new THREE.Group();
  ctrl.add(virado);
  ctrl.scale.setScalar(s);
  const m = { largura: tam.x * s, fundo: tam.z * s, altura: tam.y * s, escalaInicial: s };
  m.raio = 0.5 * Math.hypot(m.largura, m.fundo);
  return { ctrl, m, animacao, clipes: animations.map(a => a.name || '') };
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
 * `clipe` é a animação do ficheiro que o modelo toca (a primeira, se nada for dito; -1 para nenhuma) e
 * `seguintes` as que vêm depois dela. O espaço do modelo é medido com estas: para usar outras, abre-se outra vez.
 * Devolve { camera, clipes (os nomes das animações), desenhar(q), mudar({ cor, post, luz, estilo, animacoes, gravar }), dispose() }. O tamanho é sempre o do renderer;
 * a distância da câmara é a do formato que ele tem ao abrir (para outro formato, abre-se outra vez).
 */
export async function abrirPalco({ renderer, estudio, url, rotacao = [0, 0, 0], clipe = 0, seguintes = [], previa = false }) {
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
  composer.renderToScreen = false;
  for (const alvo of [composer.readBuffer, composer.writeBuffer]) {
    alvo.depthTexture = new THREE.DepthTexture(tam.x, tam.y);
  }
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, tam.x, tam.y);
  const ruido = ao.pdNoiseTexture.image.data;
  ruido.set(ruidoOclusao(ruido.length));
  ao.output = GTAOPass.OUTPUT.Default;
  ao.blendIntensity = 0.85;
  ao.updateGtaoMaterial({ radius: 0.07, distanceExponent: 1.2, thickness: 1, scale: 1, samples: 16 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  composer.addPass(ao);
  const desfoque = criarDesfoque(camera, est.camara);
  desfoque.uniforms.geometria.value = ao.depthTexture;
  const linear = new THREE.WebGLRenderTarget(tam.x, tam.y, { type: THREE.HalfFloatType, depthBuffer: false });
  const final = new ShaderPass(shaderCor(est.exposicao ?? 0));
  final.renderToScreen = true;
  const acabamento = criarAcabamento(desfoque, final);
  let gravar = false;

  function libertarPassos() {
    for (const passo of [ao, composer, desfoque, linear, final, acabamento]) passo.dispose();
  }

  let montado = null, modelo = null;
  const luzDoModelo = { value: 1 };
  try {
    const carregador = carregadorGltf();
    montado = await modulo.montar({ renderer, scene, carregador, pasta: def.pasta, est });
    modelo = await carregarModelo(url, est, montado, modulo, carregador, rotacao, clipe, seguintes);
    scene.add(modelo.ctrl);
    montado.colocar(modelo);
    modelo.ctrl.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) comLuzDoModelo(m, luzDoModelo); });
  } catch (e) {
    montado?.dispose?.();
    libertarPassos();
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
    linear.setSize(largura, altura);
    acertarLente(camera, est, largura, altura);
  }

  const { chave } = montado;
  const inicio = chave.position.clone(), alvo = chave.target.position.clone();
  const distancia = inicio.distanceTo(modelo.ctrl.position);
  const { ctrl, m } = modelo;
  const origem = ctrl.position.clone();
  const piso = estudio === 'post' ? -1.35 : origem.y - m.altura / 2;
  let animacao;
  let dancar = false;
  let direcao = null;
  let segundos = SEGUNDOS; // a duração do vídeo

  function curva(i) {
    const a = Math.floor(i), b = Math.min(a + 1, QUADROS - 1);
    return est.curva[a] + (est.curva[b] - est.curva[a]) * (i - a);
  }

  /** Reconstitui a pose antes de aplicar os dois trilhos independentes. */
  function posar(q, medirLuz = false, batida = 0) {
    const i = Math.min(Math.max(q, 1), QUADROS) - 1;
    const t = i / (QUADROS - 1);
    const a = medirLuz ? undefined : animacao;
    const ic = a?.fixarCamara ? a.instanteCamara * (QUADROS - 1) : i;
    const io = a?.fixarObjeto ? a.instanteObjeto * (QUADROS - 1) : i;
    // A medição da luz não depende da duração do vídeo
    if (medirLuz) modelo.animacao?.irParaBase(t * SEGUNDOS);
    else modelo.animacao?.irPara(t * segundos);
    ctrl.position.copy(origem);
    ctrl.scale.setScalar(m.escalaInicial);
    if (estudio !== 'post') {
      ctrl.rotation.set(0, THREE.MathUtils.degToRad(THREE.MathUtils.lerp(est.modelo.rot_inicio, est.modelo.rot_fim, curva(io))), 0);
    }
    if (camera.zoom !== 1) {
      camera.zoom = 1;
      camera.updateProjectionMatrix();
    }
    const centro = montado.pose(modelo, curva(ic), camera, {
      q: i + 1, cena: curva(i), qObjeto: io + 1, qCamara: ic + 1,
    });
    if (!medirLuz) {
      ajustarObjeto(modelo, a?.objeto, instanteNoIntervalo(t, a?.intervaloObjeto), est.alvo, dancar ? batida : 0);
      ajustarCamara(camera, centro, a?.camara, instanteNoIntervalo(t, a?.intervaloCamara), piso);
      acabamento.preparar(camera, modelo, centro, t, ic / (QUADROS - 1));
    }
    montado.seguir?.(camera, centro);
    if (direcao) {
      if (montado.moverPainel) montado.moverPainel(direcao, ctrl.position);
      else if (chave.isSpotLight) {
        chave.target.position.copy(ctrl.position);
        chave.position.copy(ctrl.position).addScaledVector(direcao, distancia);
      }
    }
    montado.antesDeDesenhar({});
  }

  function medir() {
    luzDoModelo.value = medirLuzDoModelo({
      renderer, scene, camera, modelo, posar: q => posar(q, true), exposicao: est.exposicao ?? 0, certa: est.luz_certa ?? LUZ_CERTA,
    });
  }
  acertarTamanho();
  medir();

  return {
    camera,
    clipes: modelo.clipes,
    /** Desenha o quadro q (de 1 a 150; pode ter casas decimais) de um vídeo com `duracao` segundos */
    desenhar(q, batida = 0, duracao = SEGUNDOS) {
      segundos = duracao;
      acertarTamanho();
      const tempos = gravar ? subquadros(q) : [q];
      desfoque.uniforms.pesoQuadro.value = 1 / tempos.length;
      const limpar = renderer.autoClear;
      try {
        for (const [i, tempo] of tempos.entries()) {
          posar(tempo, false, batida);
          const profundidade = composer.readBuffer.depthTexture;
          composer.render(0);
          desfoque.preparar(modelo.ctrl, profundidade, previa && !gravar);
          // A primeira imagem substitui a anterior. As restantes somam-se em luz linear.
          desfoque.material.blending = i === 0 ? THREE.NoBlending : THREE.AdditiveBlending;
          renderer.autoClear = false;
          desfoque.render(renderer, linear, composer.readBuffer);
          renderer.autoClear = limpar;
          renderer.setRenderTarget(null);
        }
        acabamento.terminar((q - 1) / (QUADROS - 1), largura, altura);
        final.render(renderer, null, linear);
      } finally {
        renderer.autoClear = limpar;
      }
    },
    mudar(opcoes = {}) {
      const { cor, post, luz } = opcoes;
      if ('estilo' in opcoes) {
        animacao = acabamento.mudar(opcoes.estilo);
        dancar = opcoes.estilo?.dancar === true;
      }
      if (opcoes.animacoes) modelo.animacao?.mudar(opcoes.animacoes);
      if ('gravar' in opcoes) gravar = opcoes.gravar;
      if (cor) montado.mudarCor?.(cor);
      if (post) montado.mudarPost?.(post);
      if ('luz' in opcoes) {
        const nova = luz ? direcaoLuz(luz) : null;
        if (nova ? direcao?.equals(nova) : !direcao) return;
        direcao = nova;
        if (direcao) {
          chave.target.position.copy(modelo.ctrl.position);
          chave.position.copy(modelo.ctrl.position).addScaledVector(direcao, distancia);
        } else {
          chave.position.copy(inicio);
          chave.target.position.copy(alvo);
          montado.moverPainel?.(null);
        }
        montado.mudarLuz?.(direcao);
        medir();
      }
    },
    dispose() {
      modelo.animacao?.dispose();
      chave.shadow.dispose();
      montado.dispose?.();
      libertarPassos();
      libertar(scene);
    },
  };
}
