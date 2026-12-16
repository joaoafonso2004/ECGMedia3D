/*
 * Estúdio claro: fundo infinito e pódio de pedra, com a luz cozida no Blender.
 * O modelo recebe a luz de uma imagem 360° tirada no Blender, no sítio do modelo.
 */

import * as THREE from 'three';
import { SombraContacto, ambiente, distancia, poseCamara, textura } from './comum';

export const SOMBRAS = THREE.PCFShadowMap;

/**
 * Num formato ao alto (9:16) a câmara afasta-se e veria a ponta do chão do Blender: a borda da frente
 * vai para longe (+z, para o lado da câmara) e a última faixa da textura, clara e lisa, estica-se até lá.
 */
function puxarFrente(malha, quanto) {
  malha.updateWorldMatrix(true, false);
  const pos = malha.geometry.attributes.position, m = malha.matrixWorld, inv = m.clone().invert(), v = new THREE.Vector3();
  let frente = -Infinity;
  for (let i = 0; i < pos.count; i++) frente = Math.max(frente, v.fromBufferAttribute(pos, i).applyMatrix4(m).z);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    if (v.z < frente - 1e-4) continue;
    v.z += quanto;
    v.applyMatrix4(inv);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  malha.geometry.computeBoundingBox();
  malha.geometry.computeBoundingSphere();
}

export async function montar({ renderer, scene, carregador, pasta, est }) {
  scene.environment = await ambiente(renderer, `${pasta}/ambiente.hdr`);
  scene.environmentIntensity = 0.8; // afinado contra o Cycles: a luz 360° não tem a oclusão do próprio modelo

  // O palco: forma do Blender + luz cozida
  const [mapaCiclorama, mapaPodio] = await Promise.all([
    textura(renderer, `${pasta}/ciclorama.png`), textura(renderer, `${pasta}/podio.png`)]);
  const palco = (await carregador.loadAsync(`${pasta}/palco.glb`)).scene;
  let podio;
  palco.traverse(o => {
    if (!o.isMesh) return;
    const ehPodio = o.name.startsWith('Podio');
    const fator = ehPodio ? est.podio.fator_luz : est.ciclorama.fator_luz;
    o.material = new THREE.MeshBasicMaterial({
      map: ehPodio ? mapaPodio : mapaCiclorama,
      color: new THREE.Color().setScalar((ehPodio ? 0.24 : 1) / fator),
    });
    if (ehPodio) { podio = o; o.castShadow = true; o.layers.enable(2); }
    else puxarFrente(o, 30);
  });
  scene.add(palco);
  const H = est.podio.altura;

  // Na posição de origem, a luz principal já vem na imagem 360°.
  const chave = new THREE.DirectionalLight(0xffffff, 0);
  chave.castShadow = true;
  chave.shadow.mapSize.set(1024, 1024);
  Object.assign(chave.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.1, far: 8 });
  chave.shadow.radius = 14;
  chave.shadow.camera.updateProjectionMatrix();
  chave.shadow.bias = -0.0004;
  scene.add(chave, chave.target);

  const corSombra = new THREE.Color(0x2b2219);
  const chaoSombra = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ color: corSombra, opacity: 0.4, depthWrite: false }));
  chaoSombra.rotation.x = -Math.PI / 2;
  chaoSombra.position.y = 0.0008;
  chaoSombra.receiveShadow = true;
  const topoSombra = new THREE.Mesh(new THREE.CircleGeometry(1, 128), new THREE.ShadowMaterial({ color: corSombra, opacity: 0.78, depthWrite: false }));
  topoSombra.rotation.x = -Math.PI / 2;
  topoSombra.position.y = H + 0.0008;
  topoSombra.receiveShadow = true;
  scene.add(chaoSombra, topoSombra);

  const contactoTopo = new SombraContacto({ renderer, scene, tamanho: 1, alcance: 0.25, escuridao: 1.6, desfoque: 2.2, camada: 1, circulo: true, y: H + 0.0012 });
  const contactoChao = new SombraContacto({ renderer, scene, tamanho: 1.6, alcance: 0.12, escuridao: 1.2, desfoque: 3, camada: 2, circulo: false, y: 0.0012 });
  scene.add(contactoTopo.grupo, contactoChao.grupo);

  return {
    chave,
    mudarLuz(direcao) {
      scene.environmentIntensity = direcao ? 0.32 : 0.8;
      chave.intensity = direcao ? 32 : 0;
    },
    // O palco ajusta-se ao modelo: o pódio cresce com ele
    colocar({ ctrl, m }) {
      ctrl.position.set(0, H + m.altura / 2, 0);
      const podioR = Math.max(m.raio * 1.25, est.alvo * 0.45);
      podio.scale.set(podioR / est.podio.raio_ref, 1, podioR / est.podio.raio_ref);
      topoSombra.scale.setScalar(podioR * 0.985);
      contactoTopo.redimensionar(podioR * 2 * 0.985);
      // A câmara começa abaixo da base para apanhar também as peças mais finas.
      contactoTopo.cam.position.y = -0.002;
      if (m.altura < m.raio * 0.5) contactoTopo.desfoque = 1.2;
      contactoChao.redimensionar(podioR * 2 + 0.5);
      chave.target.position.set(0, H + m.altura / 2, 0);
      chave.position.fromArray(est.chave.posicao).add(new THREE.Vector3(0, H + m.altura / 2 - est.ambiente.centro_y, 0));
    },
    // O instante e (0 a 1) da animação do Blender: a câmara e a rotação do modelo. Devolve o alvo da câmara.
    pose({ m }, e, camera) {
      const c = est.camara;
      const dist = distancia(m, c);
      return poseCamara({
        camera, c, e, dist, centro: new THREE.Vector3(),
        alturaOlho: m.altura * 0.5 + H + dist * c.altura_extra,
        alvo: new THREE.Vector3(0, m.altura * 0.5, 0),
      });
    },
    antesDeDesenhar() {
      contactoTopo.atualizar();
      contactoChao.atualizar();
    },
    camadasDoModelo: [1, 2],
    modeloRecebeSombra: false,
    dispose() { contactoTopo.dispose(); contactoChao.dispose(); },
  };
}
