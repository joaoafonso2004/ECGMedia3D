/*
 * Foco: palco negro e mate, e a luz conta a história. Primeiro só dois recortes desenham a
 * silhueta; depois um projetor abre em íris por cima e revela o modelo; no fim o círculo
 * fecha um pouco. Tudo em tempo real (não há luz cozida: o palco negro quase não devolve luz).
 * É a cena `foco` do estudios_novos.py; as medidas saem do modelo, nunca de valores fixos.
 */

import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { distancia, kelvin, plintoRedondo, poseCamara, valorNasChaves } from './comum';

export const SOMBRAS = THREE.PCFSoftShadowMap;

/** 0 para modelos altos ou cúbicos, 1 para os planos (nesses a câmara sobe, senão só se vê a espessura) */
const plano = m => Math.min(1, Math.max(0, 1 - m.altura / (m.raio * 1.2)));

export async function montar({ renderer, scene, est }) {
  RectAreaLightUniformsLib.init();
  scene.background = new THREE.Color(0x000000);
  scene.environment = null;
  const k = est.alvo / 0.6;
  const f = est.foco;

  // O chão: negro e mate. Lambert e Phong não recebem as luzes de área (RectAreaLight), por isso os
  // recortes não riscam o chão nem o plinto, como no Blender, onde só iluminam para a frente (spread)
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(60 * k, 60 * k), new THREE.MeshLambertMaterial({
    color: new THREE.Color().setScalar(f.chao_cor),
  }));
  chao.rotation.x = -Math.PI / 2;
  chao.receiveShadow = true;
  scene.add(chao);

  const hp = f.plinto_altura * k;
  const matPlinto = new THREE.MeshPhongMaterial({
    color: new THREE.Color().setScalar(0.03), specular: new THREE.Color().setScalar(0.08), shininess: 40,
  });
  const plinto = new THREE.Mesh(new THREE.BufferGeometry(), matPlinto);
  plinto.castShadow = plinto.receiveShadow = true;
  scene.add(plinto);

  // O projetor de teatro (as medidas mudam com o modelo, em colocar)
  const proj = new THREE.SpotLight(kelvin(3300), 0, 0, 0.3, f.projetor_suave, 2);
  proj.castShadow = true;
  proj.shadow.mapSize.set(2048, 2048);
  proj.shadow.bias = -0.0002;
  proj.shadow.normalBias = 0.01;
  proj.shadow.radius = 2;
  scene.add(proj, proj.target);

  // Os dois recortes: faixas de luz atrás e aos lados, num braço que roda devagar
  const recortes = f.recortes.map(r => {
    const luz = new THREE.RectAreaLight(kelvin(r.kelvin), 0, 0.06 * k, 1);
    scene.add(luz);
    return { ...r, luz };
  });
  // Um pouco de enchimento, para o lado da sombra não ser um buraco
  const enchimento = new THREE.RectAreaLight(kelvin(5000), f.enchimento.energia / (Math.PI * 6.25), 2.5 * k, 2.5 * k);
  scene.add(enchimento);

  let medidas = null; // o que colocar calcula e a animação usa
  let quadro = 75;

  function luzes(q) {
    const { centroY, h, altoProj, forcaProj, aberto, distR } = medidas;
    proj.intensity = valorNasChaves(f.projetor_energia, q) * forcaProj / (4 * Math.PI);
    proj.angle = Math.min(Math.PI / 2 - 0.01, valorNasChaves(f.projetor_abertura, q) * aberto / 2);
    proj.shadow.camera.far = altoProj * 2;
    const braco = THREE.MathUtils.degToRad(valorNasChaves(f.braco, q));
    for (const r of recortes) {
      const phi = THREE.MathUtils.degToRad(r.angulo) + braco;
      const y = centroY + h * 0.3 + 0.12 * k;
      r.luz.position.set(Math.sin(phi) * distR, y, Math.cos(phi) * distR);
      r.luz.lookAt(0, y, 0); // na horizontal: desenha os contornos sem riscar o chão
      const area = r.luz.width * r.luz.height;
      r.luz.intensity = valorNasChaves(r.energia, q) * r.forca * f.recortes_afinar * k * k / (Math.PI * area);
    }
  }

  return {
    colocar({ ctrl, m }) {
      const rp = Math.max(m.raio * 1.15, 0.2 * k);
      plinto.geometry.dispose();
      plinto.geometry = plintoRedondo(rp, hp, 0.01 * k);
      ctrl.position.set(0, hp + m.altura / 2, 0);
      const centroY = hp + m.altura / 2;
      const altoProj = hp + m.altura + Math.max(1.5 * k, m.altura * 2.2);
      const raioChao = Math.max(rp * 1.9, m.altura * 0.85, 0.36 * k);
      proj.position.set(0.18 * k, altoProj, 0.42 * k);
      proj.target.position.set(0, hp, 0);
      for (const r of recortes) r.luz.height = m.altura * 1.3 + 0.2 * k;
      // Do lado da câmara, para chegar às duas faces que se veem (de lado, a face do outro lado ficava preta)
      enchimento.position.set(0.2 * k, centroY + 0.3 * k, 2.3 * k);
      enchimento.lookAt(0, centroY, 0);
      medidas = {
        centroY, h: m.altura, altoProj,
        // afinar: medido contra o render do Cycles no mesmo quadro (a luz que o chão e o plinto devolvem)
        forcaProj: f.projetor_forca * f.projetor_afinar * (altoProj / 2.2) ** 2 * k * k,
        aberto: 2 * Math.atan(raioChao / altoProj),
        distR: Math.max(rp * 2.4, 0.7 * k),
      };
      luzes(quadro);
    },
    /**
     * O instante da animação: e (0 a 1) é a curva do Blender, q o quadro (1 a 150).
     * Aqui a luz também se anima, por isso o quadro conta. Devolve o alvo da câmara.
     */
    pose({ ctrl, m }, e, camera, q = 1 + e * 149) {
      const c = est.camara;
      const dist = distancia(m, c);
      ctrl.rotation.y = THREE.MathUtils.degToRad(est.modelo.rot_inicio + (est.modelo.rot_fim - est.modelo.rot_inicio) * e);
      quadro = q;
      if (medidas) luzes(q);
      return poseCamara({
        camera, c, e, dist, centro: new THREE.Vector3(),
        alturaOlho: hp + m.altura * 0.42 + dist * 0.4 * plano(m),
        alvo: new THREE.Vector3(0, hp + m.altura * 0.56, 0),
      });
    },
    antesDeDesenhar() {},
    camadasDoModelo: [],
    modeloRecebeSombra: true,
    dispose() { plinto.geometry.dispose(); },
  };
}
