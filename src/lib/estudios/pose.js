import * as THREE from 'three';
import { valorNoInstante } from './movimento.js';

const rad = THREE.MathUtils.degToRad;

/** Os ajustes são relativos à pose do estúdio e nunca à imagem anterior. */
export function ajustarObjeto({ ctrl, m }, pontos, t, unidade, batida = 0) {
  if (!pontos?.length && !batida) return;
  const p = valorNoInstante('objeto', pontos, t);
  const escala = p.escala / 100 * (1 + batida * 0.12);
  const rotacao = new THREE.Euler(rad(p.rotacaoX), rad(p.rotacaoY), rad(p.rotacaoZ), 'YXZ');
  ctrl.quaternion.premultiply(new THREE.Quaternion().setFromEuler(rotacao));
  ctrl.scale.multiplyScalar(escala);
  // Ao mudar a escala e a inclinação, conserva a base da caixa no chão.
  const eixo = new THREE.Vector3(0, 1, 0).applyQuaternion(ctrl.quaternion.clone().invert());
  const altura = Math.abs(eixo.x) * m.largura + Math.abs(eixo.y) * m.altura + Math.abs(eixo.z) * m.fundo;
  const apoio = (p.rotacaoX || p.rotacaoZ) ? altura : m.altura;
  ctrl.position.x += unidade * p.x / 100;
  ctrl.position.y += (apoio * escala - m.altura) / 2 + unidade * (p.y / 100 + batida * 0.045);
  ctrl.position.z += unidade * p.z / 100;
}

export function ajustarCamara(camera, alvo, pontos, t, piso) {
  if (!pontos?.length) return;
  const p = valorNoInstante('camara', pontos, t);
  const orbita = new THREE.Spherical().setFromVector3(camera.position.clone().sub(alvo));
  orbita.theta += rad(p.azimute);
  orbita.phi -= rad(p.elevacao);
  orbita.makeSafe();
  camera.position.setFromSpherical(orbita).add(alvo);
  camera.position.y = Math.max(piso + camera.near, camera.position.y);
  camera.lookAt(alvo);
  camera.zoom = p.zoom / 100;
  camera.updateProjectionMatrix();
  const altura = 2 * orbita.radius * Math.tan(rad(camera.fov / 2)) / camera.zoom;
  camera.translateX(altura * camera.aspect * p.x / 100);
  camera.translateY(altura * p.y / 100);
  camera.position.y = Math.max(piso + camera.near, camera.position.y);
}
