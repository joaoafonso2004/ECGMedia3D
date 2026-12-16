/*
 * A luz no modelo, igual nos seis estúdios. Em quase todos chegava ao modelo muito mais luz do
 * que ao cenário (no Claro, cerca de 20 vezes): um modelo escuro aguentava, mas num claro ou de
 * cor viva as cores chegavam ao topo da curva e um presente vermelho saía cor-de-rosa.
 * Antes de desenhar, mede-se a luz como um fotógrafo, com um cartão cinzento: o modelo é pintado
 * de cinzento médio (18 %) e vê-se quanto brilha ao longo da animação. Se passar de LUZ_CERTA,
 * baixa-se a luz só no modelo (o estúdio fica igual). Como a medição não depende da cor do modelo,
 * um modelo branco continua branco, um vermelho continua vermelho e um escuro continua escuro.
 * Cada estúdio pode pedir outro valor em estudio.json (luz_certa).
 */

import * as THREE from 'three';

/** Uma parte da luz do painel passa para uma chave com sombra, só ao mover a luz. */
export function chaveDeArea(scene, painel, distancia, alcance) {
  const chave = new THREE.DirectionalLight(painel.color, 0);
  chave.visible = false;
  chave.castShadow = true;
  chave.shadow.mapSize.set(1024, 1024);
  chave.shadow.radius = 5;
  chave.shadow.bias = -0.0003;
  chave.shadow.normalBias = 0.002;
  const cam = chave.shadow.camera;
  Object.assign(cam, { left: -alcance, right: alcance, top: alcance, bottom: -alcance, near: 0.01, far: distancia + 6 });
  cam.updateProjectionMatrix();
  scene.add(chave, chave.target);
  const inicio = painel.position.clone(), rotacao = painel.quaternion.clone(), intensidade = painel.intensity;
  chave.intensity = 0.65 * intensidade * painel.width * painel.height / (distancia * distancia);
  return {
    chave,
    mover(direcao, centro) {
      chave.visible = !!direcao;
      if (direcao) {
        painel.intensity = intensidade * 0.35;
        painel.position.copy(centro).addScaledVector(direcao, distancia);
        painel.lookAt(centro);
        chave.position.copy(painel.position);
        chave.target.position.copy(centro);
      } else {
        painel.intensity = intensidade;
        painel.position.copy(inicio);
        painel.quaternion.copy(rotacao);
      }
    },
  };
}

/** Quanto deve brilhar o cartão cinzento na parte mais iluminada (depois da exposição); afinado pela Cor */
export const LUZ_CERTA = 0.22;
/** Nunca se baixa mais do que isto (para o caso de a medição falhar) */
export const LUZ_MINIMA = 0.02;
/** A camada só do modelo, para a máscara da medição */
const CAMADA_MODELO = 7;
/** Os quadros medidos (a luz muda ao longo da animação: o projetor do Foco, o post) */
const QUADROS_MEDIDOS = [45, 90, 120, 150];
/** O cinzento médio dos fotógrafos, em valor linear */
const CINZENTO = 0.18;

/**
 * Multiplica pelo valor do uniforme a luz que o material recebe (difusa, brilhos, verniz e veludo).
 * O que se vê através do vidro (transmissão) e a luz própria (emissão) ficam iguais. Os materiais
 * sem luz (MeshBasicMaterial) também.
 */
export function comLuzDoModelo(material, uniforme) {
  if (material.userData.luzDoModelo) return;
  material.userData.luzDoModelo = true;
  const antes = material.onBeforeCompile;
  material.onBeforeCompile = (sh, renderer) => {
    antes?.call(material, sh, renderer);
    if (!sh.fragmentShader.includes('#include <lights_fragment_end>') || !sh.fragmentShader.includes('#include <aomap_fragment>')) return;
    sh.uniforms.luzDoModelo = uniforme;
    sh.fragmentShader = `uniform float luzDoModelo;\n${sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
	reflectedLight.directDiffuse *= luzDoModelo;
	reflectedLight.indirectDiffuse *= luzDoModelo;
	reflectedLight.directSpecular *= luzDoModelo;
	reflectedLight.indirectSpecular *= luzDoModelo;
	#ifdef USE_CLEARCOAT
		clearcoatSpecularDirect *= luzDoModelo;
		clearcoatSpecularIndirect *= luzDoModelo;
	#endif
	#ifdef USE_SHEEN
		sheenSpecularDirect *= luzDoModelo;
		sheenSpecularIndirect *= luzDoModelo;
	#endif`)}`;
  };
  const chave = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${chave ? chave() : ''}-luzDoModelo`;
}

/**
 * A fração da luz a deixar no modelo, a partir do brilho do cartão cinzento em cada píxel do modelo.
 * Mede-se a parte mais iluminada (como quem mede do lado da luz principal), sem contar os brilhos.
 * Com poucos píxeis (o modelo quase não se vê) não se mexe.
 */
export function fatorDaLuz(valores, certa = LUZ_CERTA) {
  if (valores.length < 50) return 1;
  const ordem = [...valores].sort((a, b) => a - b);
  const medido = ordem[Math.floor(ordem.length * 0.9)];
  if (!(medido > 0)) return 1;
  return Math.min(1, Math.max(LUZ_MINIMA, certa / medido));
}

/**
 * Quanto brilha um cartão cinzento no sítio do modelo: o modelo é desenhado de cinzento médio num
 * alvo pequeno, em valores reais (antes da curva de cor), e uma máscara diz que píxeis são dele
 * (tapado por outra peça, não conta). Devolve a fração da luz a deixar no modelo (de LUZ_MINIMA
 * a 1), ou 1 se não der para medir.
 */
export function medirLuzDoModelo({ renderer, scene, camera, modelo, posar, exposicao, certa }) {
  const tam = renderer.getDrawingBufferSize(new THREE.Vector2());
  const w = 192, h = Math.max(1, Math.round((w * tam.y) / Math.max(tam.x, 1)));
  const opcoes = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const rtCor = new THREE.WebGLRenderTarget(w, h, opcoes);
  const rtMascara = new THREE.WebGLRenderTarget(w, h, opcoes);
  const cartao = new THREE.MeshStandardMaterial({ color: new THREE.Color(CINZENTO, CINZENTO, CINZENTO), roughness: 0.9, metalness: 0 });
  const preto = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
  const branco = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const cor = new Float32Array(w * h * 4), mascara = new Float32Array(w * h * 4);
  const malhas = [];
  modelo.ctrl.traverse(o => { if (o.isMesh) malhas.push([o, o.material]); });
  const guardado = {
    alvo: renderer.getRenderTarget(), autoClear: renderer.autoClear, limpar: renderer.getClearColor(new THREE.Color()),
    alfa: renderer.getClearAlpha(), fundo: scene.background, camadas: camera.layers.mask,
  };
  const valores = [];
  const ganho = 2 ** exposicao;
  try {
    for (const [o] of malhas) o.layers.enable(CAMADA_MODELO);
    renderer.setClearColor(0x000000, 1);
    for (const q of QUADROS_MEDIDOS) {
      posar(q);
      for (const [o] of malhas) o.material = cartao;
      renderer.setRenderTarget(rtCor);
      renderer.render(scene, camera);
      for (const [o, m] of malhas) o.material = m;
      // A máscara: tudo a preto (para as peças da frente taparem o modelo) e depois o modelo a branco por cima
      scene.background = null;
      scene.overrideMaterial = preto;
      renderer.setRenderTarget(rtMascara);
      renderer.render(scene, camera);
      renderer.autoClear = false;
      scene.overrideMaterial = branco;
      camera.layers.set(CAMADA_MODELO);
      renderer.render(scene, camera);
      renderer.autoClear = guardado.autoClear;
      scene.overrideMaterial = null;
      scene.background = guardado.fundo;
      camera.layers.mask = guardado.camadas;
      renderer.readRenderTargetPixels(rtCor, 0, 0, w, h, cor);
      renderer.readRenderTargetPixels(rtMascara, 0, 0, w, h, mascara);
      for (let i = 0; i < w * h * 4; i += 4) {
        if (mascara[i] > 0.5) valores.push(Math.max(cor[i], cor[i + 1], cor[i + 2]) * ganho);
      }
    }
  } catch {
    return 1; // sem alvos de vírgula flutuante (browsers antigos), fica a luz do estúdio
  } finally {
    for (const [o, m] of malhas) { o.material = m; o.layers.disable(CAMADA_MODELO); }
    renderer.autoClear = guardado.autoClear;
    scene.overrideMaterial = null;
    scene.background = guardado.fundo;
    camera.layers.mask = guardado.camadas;
    renderer.setClearColor(guardado.limpar, guardado.alfa);
    renderer.setRenderTarget(guardado.alvo);
    for (const o of [rtCor, rtMascara, cartao, preto, branco]) o.dispose();
  }
  return fatorDaLuz(valores, certa);
}
