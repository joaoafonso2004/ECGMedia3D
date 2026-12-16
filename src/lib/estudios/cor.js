/*
 * Cor: editorial a uma só cor. Fundo infinito de papel, plintos de gesso no mesmo tom,
 * sol duro de lado e um enchimento grande e fraco. A câmara desliza de lado.
 * Tudo em tempo real, para a cor do papel se poder trocar no browser (mudarCor).
 * É a cena `cor_editorial` do estudios_novos.py; o palco mede-se pelo modelo.
 */

import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SombraContacto, ciclorama, distancia, kelvin, plintoRedondo } from './comum';
import { CORES_DO_PAPEL as CORES } from './lista';

export const SOMBRAS = THREE.PCFSoftShadowMap;

const plano = m => Math.min(1, Math.max(0, 1 - m.altura / (m.raio * 1.2)));

/** f < 1 escurece; f > 1 aproxima do branco (em linear, como _tom do Blender) */
function tom(c, f) {
  return f <= 1 ? c.clone().multiplyScalar(f) : c.clone().lerp(new THREE.Color(1, 1, 1), f - 1);
}

/** Painel de pé com o topo em meio arco (largura em x, espessura em z), assente em y = 0 */
function arco(largura, altura, espessura) {
  const r = largura / 2;
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.lineTo(-r, altura - r);
  s.absarc(0, altura - r, r, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.lineTo(-r, 0);
  const b = espessura * 0.12;
  const g = new THREE.ExtrudeGeometry(s, { depth: espessura - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 48 });
  g.translate(0, 0, -(espessura - 2 * b) / 2);
  return g;
}

export async function montar({ renderer, scene, est }) {
  RectAreaLightUniformsLib.init();
  const k = est.alvo / 0.6;
  const c = est.cor;
  let cor = new THREE.Color(CORES[c.inicial] ?? c.inicial);

  const mats = {
    papel: new THREE.MeshStandardMaterial({ roughness: 0.82 }),
    plinto: new THREE.MeshStandardMaterial({ roughness: 0.88 }),
    arco: new THREE.MeshStandardMaterial({ roughness: 0.88 }),
    bloco: new THREE.MeshStandardMaterial({ roughness: 0.88 }),
  };
  const pecas = {};
  for (const nome of ['papel', 'plinto', 'arco', 'bloco']) {
    pecas[nome] = new THREE.Mesh(new THREE.BufferGeometry(), mats[nome]);
    pecas[nome].castShadow = nome !== 'papel';
    pecas[nome].receiveShadow = true;
    scene.add(pecas[nome]);
  }
  pecas.plinto.layers.enable(2);

  // O sol: duro, de frente-esquerda (sombras longas e nítidas no arco e no papel)
  const sol = new THREE.DirectionalLight(kelvin(5300), c.sol_energia);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  sol.shadow.bias = -0.0003;
  sol.shadow.normalBias = 0.01;
  sol.shadow.radius = 1.5;
  scene.add(sol, sol.target);

  // O enchimento: uma área grande e fraca do outro lado
  const ench = new THREE.RectAreaLight(kelvin(6200), 0, 3 * k, 2 * k);
  scene.add(ench);

  // O céu e o ressalto do papel colorido: uma imagem 360° feita aqui, com a cor escolhida
  const pmrem = new THREE.PMREMGenerator(renderer);
  let luz360 = null;
  function ambienteDaCor() {
    const cena = new THREE.Scene();
    cena.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16),
      new THREE.MeshBasicMaterial({ color: tom(cor, 0.6).multiplyScalar(c.ceu), side: THREE.BackSide })));
    const caixa = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshBasicMaterial({ color: kelvin(6200).multiplyScalar(c.caixa_ambiente), side: THREE.DoubleSide }));
    caixa.position.set(5, 2, 5);
    caixa.lookAt(0, 0, 0);
    cena.add(caixa);
    const novo = pmrem.fromScene(cena, 0.02).texture;
    cena.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    luz360?.dispose();
    luz360 = novo;
    scene.environment = luz360;
    scene.environmentIntensity = 1;
  }

  function pintar() {
    mats.papel.color.copy(cor);
    mats.plinto.color.copy(tom(cor, 1.07));
    mats.arco.color.copy(tom(cor, 0.8));
    mats.bloco.color.copy(tom(cor, 0.92));
    scene.background = cor.clone().multiplyScalar(0.5);
    ambienteDaCor();
  }
  pintar();

  const contactoTopo = new SombraContacto({ renderer, scene, tamanho: 1, alcance: 0.2, escuridao: 1.4, desfoque: 2.2, camada: 1, circulo: true, y: 0 });
  scene.add(contactoTopo.grupo);

  let medidas = null;
  return {
    colocar({ ctrl, m }) {
      const hp = c.plinto_altura * k;
      const rp = Math.max(m.raio * 1.12, 0.2 * k);
      const wa = Math.max(rp * 1.8, 0.5 * k);
      const ha = hp + m.altura * 1.3 + 0.22 * k;
      const ya = rp + 0.3 * k;
      const bl = [Math.max(rp * 1.3, 0.34 * k), hp * 0.42, Math.max(rp * 1.1, 0.28 * k)];
      for (const p of Object.values(pecas)) p.geometry.dispose();
      pecas.papel.geometry = ciclorama({ largura: 10 * k, frente: 10 * k, fundo: ya + 0.9 * k, raio: 1.4 * k, alto: 7 * k });
      pecas.plinto.geometry = plintoRedondo(rp, hp, 0.008 * k);
      pecas.arco.geometry = arco(wa, ha, 0.1 * k);
      pecas.arco.position.set(wa * 0.32, 0, -ya);
      pecas.bloco.geometry = new RoundedBoxGeometry(bl[0], bl[1], bl[2], 3, 0.006 * k);
      pecas.bloco.position.set(rp + bl[0] / 2 + 0.06 * k, bl[1] / 2, rp * 0.35);
      ctrl.position.set(0, hp + m.altura / 2, 0);
      const centro = new THREE.Vector3(0, hp + m.altura / 2, 0);
      sol.target.position.copy(centro);
      sol.position.copy(centro).add(new THREE.Vector3(-0.75, 1.45, 1.5).multiplyScalar(k));
      // O mapa de sombra cobre o palco à volta do modelo (o arco, o bloco e a sombra comprida)
      const alcance = Math.max(ha, wa, rp * 3) * 1.6;
      Object.assign(sol.shadow.camera, { left: -alcance, right: alcance, top: alcance, bottom: -alcance, near: 0.01, far: 8 * k + alcance * 2 });
      sol.shadow.camera.updateProjectionMatrix();
      ench.position.set(2.4 * k, 1.0 * k, 2.2 * k);
      ench.lookAt(centro);
      ench.intensity = c.enchimento_energia * k * k / (Math.PI * ench.width * ench.height);
      contactoTopo.grupo.position.y = hp + 0.0012;
      contactoTopo.redimensionar(rp * 2 * 0.985);
      medidas = { centro, d: distancia(m, est.camara), olho: centro.y + distancia(m, est.camara) * (0.07 + 0.36 * plano(m)) };
    },
    /** A câmara desliza de lado (e de 0 a 1, a curva do Blender); o modelo roda um oitavo de volta */
    pose({ ctrl }, e, camera) {
      const { centro, d, olho } = medidas;
      ctrl.rotation.y = THREE.MathUtils.degToRad(est.modelo.rot_inicio + (est.modelo.rot_fim - est.modelo.rot_inicio) * e);
      camera.position.set(d * (-0.2 + 0.27 * e), olho, d * (1.05 - 0.05 * e));
      // O alvo vai um pouco à direita do modelo: ele fica à esquerda, com espaço para o título
      const alvo = new THREE.Vector3(d * (0.05 + 0.07 * e), centro.y, 0);
      camera.lookAt(alvo);
      return alvo;
    },
    antesDeDesenhar() { contactoTopo.atualizar(); },
    /** Troca a cor do papel e dos plintos (uma das CORES_DO_PAPEL, ou '#rrggbb') */
    mudarCor(nova) {
      cor = new THREE.Color(CORES[nova] ?? nova);
      pintar();
    },
    camadasDoModelo: [1],
    modeloRecebeSombra: true,
    dispose() {
      contactoTopo.dispose();
      for (const p of Object.values(pecas)) p.geometry.dispose();
      luz360?.dispose();
      pmrem.dispose();
    },
  };
}
