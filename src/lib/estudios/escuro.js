/*
 * Vidro escuro: o modelo flutua sobre um chão negro e polido, com duas barras de luz
 * (fria e quente) que se refletem no chão e lhe desenham a silhueta.
 * Tudo em tempo real. É a cena `vidro_escuro` do estudios.py; o palco mede-se pelo modelo.
 */

import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { SombraContacto, distancia, kelvin, poseCamara, valorNasChaves } from './comum';

export const SOMBRAS = THREE.PCFSoftShadowMap;

/** 0 para modelos altos ou cúbicos, 1 para os planos (nesses a câmara sobe, senão só se vê a espessura) */
const plano = m => Math.min(1, Math.max(0, 1 - m.altura / (m.raio * 1.2)));

/** Luz de área do Blender (potência em W, tamanho em m) em tempo real */
function luzArea(cor, potencia, largura, altura) {
  const luz = new THREE.RectAreaLight(cor, potencia / (Math.PI * largura * altura), largura, altura);
  return luz;
}

export async function montar({ renderer, scene, est }) {
  RectAreaLightUniformsLib.init();
  const k = est.alvo / 0.6;
  const v = est.escuro;
  scene.background = new THREE.Color(0.004, 0.005, 0.008);
  scene.environment = null;

  // O chão: um espelho escurecido (o verniz do Blender reflete pouco, sobretudo de frente)
  const tam = renderer.getSize(new THREE.Vector2());
  const chao = new Reflector(new THREE.PlaneGeometry(40 * k, 40 * k), {
    textureWidth: Math.round(tam.x * 0.6), textureHeight: Math.round(tam.y * 0.6),
    color: new THREE.Color().setScalar(v.reflexo / 2), clipBias: 0.002,
  });
  chao.rotation.x = -Math.PI / 2;
  scene.add(chao);

  // Fundo: um degradê muito escuro, para o modelo não flutuar no vazio
  const gFundo = new THREE.PlaneGeometry(12 * k, 5 * k, 1, 1);
  gFundo.translate(0, 2.5 * k, 0);
  const cores = [];
  for (let i = 0; i < gFundo.attributes.position.count; i++) {
    const y = gFundo.attributes.position.getY(i);
    cores.push(...(y > 0.01 ? [0.002, 0.002, 0.004] : [0.035, 0.05, 0.075]));
  }
  gFundo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  const fundo = new THREE.Mesh(gFundo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  fundo.position.z = -4 * k;
  scene.add(fundo);

  // As barras de luz que se veem (e se refletem no chão)
  for (const [x, kel] of [[-0.8, 9500], [0.8, 2600]]) {
    const barra = new THREE.Mesh(new THREE.BoxGeometry(0.02 * k, 1.5 * k, 0.02 * k),
      new THREE.MeshBasicMaterial({ color: kelvin(kel).multiplyScalar(v.barras) }));
    barra.position.set(x * k, 0.95 * k, -1.9 * k);
    scene.add(barra);
  }

  // Os recortes (frio à esquerda, quente à direita) e uma chave suave de frente
  const recortes = [
    { luz: luzArea(new THREE.Color(0.35, 0.72, 1.0), 260 * k * k * v.recortes_afinar, 0.12 * k, 1.6 * k), pos: [-1.0, 0.9, -1.0] },
    { luz: luzArea(new THREE.Color(1.0, 0.55, 0.25), 230 * k * k * v.recortes_afinar, 0.12 * k, 1.6 * k), pos: [1.0, 0.9, -1.0] },
    { luz: luzArea(kelvin(5600), 45 * k * k * v.chave_afinar, 1.2 * k, 0.6 * k), pos: [-0.4, 1.9, 1.6] },
  ];
  for (const r of recortes) scene.add(r.luz);

  // O brilho das luzes no verniz: soma-se ao reflexo (o espelho sozinho não recebe luz)
  const brilho = new THREE.Mesh(new THREE.PlaneGeometry(40 * k, 40 * k), new THREE.MeshStandardMaterial({
    color: new THREE.Color().setScalar(v.chao_cor), roughness: v.chao_rugosidade, metalness: 0,
    transparent: true, opacity: v.chao_brilho, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 0,
  }));
  brilho.rotation.x = -Math.PI / 2;
  brilho.position.y = 0.0005;
  scene.add(brilho);

  // O que o modelo reflete: o fundo, as barras e o chão escuro, numa imagem 360°
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cenaReflexo = new THREE.Scene();
  cenaReflexo.background = scene.background.clone();
  cenaReflexo.add(fundo.clone(), ...scene.children.filter(o => o.isMesh && o.geometry.type === 'BoxGeometry').map(o => o.clone()));
  const luz360 = pmrem.fromScene(cenaReflexo, 0.03, 0.05 * k, 30 * k).texture;
  scene.environment = luz360;
  scene.environmentIntensity = v.ambiente;

  // Sombra suave por baixo do modelo (o modelo flutua: fica fraca e larga)
  const contacto = new SombraContacto({ renderer, scene, tamanho: 1, alcance: 0.5 * k, escuridao: 0.9, desfoque: 3.5, camada: 1, circulo: true, y: 0.001 });
  scene.add(contacto.grupo);

  let medidas = null;
  return {
    colocar({ ctrl, m }) {
      const flutua = v.flutua * k;
      ctrl.position.set(0, flutua + m.altura / 2, 0);
      const alvo = new THREE.Vector3(0, flutua + m.altura / 2, 0);
      for (const r of recortes) {
        r.luz.position.set(r.pos[0] * k, r.pos[1] * k, r.pos[2] * k);
        r.luz.lookAt(alvo);
      }
      contacto.redimensionar(Math.max(m.raio * 3, 0.5 * k));
      contacto.cam.far = flutua + m.altura * 0.6;
      contacto.cam.updateProjectionMatrix();
      const dist = distancia(m, est.camara);
      medidas = { flutua, dist, alturaOlho: flutua + m.altura * 0.5 + dist * (0.07 + 0.36 * plano(m)) };
    },
    /** Sobe e desce devagar e roda; a câmara fica baixa para apanhar o reflexo */
    pose({ ctrl, m }, e, camera, q = 1 + e * 149) {
      const { flutua, dist, alturaOlho } = medidas;
      ctrl.position.y = valorNasChaves([[1, flutua], [75, flutua * 1.6], [150, flutua]], q) + m.altura / 2;
      ctrl.rotation.y = THREE.MathUtils.degToRad(est.modelo.rot_inicio + (est.modelo.rot_fim - est.modelo.rot_inicio) * e);
      return poseCamara({
        camera, c: est.camara, e, dist, centro: new THREE.Vector3(),
        alturaOlho, alvo: new THREE.Vector3(0, flutua * 1.3 + m.altura * 0.5, 0), // o meio do modelo a meio da subida
      });
    },
    antesDeDesenhar() { contacto.atualizar(); },
    camadasDoModelo: [1],
    modeloRecebeSombra: false,
    dispose() {
      contacto.dispose();
      chao.dispose();
      luz360.dispose();
      pmrem.dispose();
    },
  };
}
