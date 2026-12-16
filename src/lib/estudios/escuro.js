/*
 * Vidro escuro: o modelo flutua sobre um chão negro e polido, à frente de um anel de luz
 * (frio de um lado, quente do outro) que se reflete no chão. Dois recortes com as mesmas cores
 * desenham-lhe a silhueta. (No Blender eram duas barras de luz; o João preferiu o anel a 16/12.)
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

const VERTICE_FUNDO = 'varying vec3 vMundo; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vMundo = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

/** A parede do fundo: quase negra, com uma auréola de luz atrás do modelo (fria à esquerda, quente à direita) */
function paredeAureola(k, { forca, z }) {
  const geo = new THREE.PlaneGeometry(18 * k, 9 * k);
  geo.translate(0, 4.5 * k, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      frio: { value: new THREE.Color(0.22, 0.42, 0.95) }, quente: { value: new THREE.Color(0.95, 0.5, 0.22) },
      forca: { value: forca }, k: { value: k },
    },
    vertexShader: VERTICE_FUNDO,
    fragmentShader: `
uniform vec3 frio, quente; uniform float forca, k;
varying vec3 vMundo;
float ruido( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
void main() {
	vec2 p = vMundo.xy / k;
	vec2 d = ( p - vec2( 0.0, 0.7 ) ) / vec2( 2.2, 1.3 );
	float aureola = exp( -dot( d, d ) * 1.6 );
	vec3 tinta = mix( frio, quente, smoothstep( -2.0, 2.0, p.x ) );
	tinta = mix( tinta, vec3( 0.35, 0.5, 0.7 ), 0.35 * aureola );
	vec3 cor = vec3( 0.0012, 0.0016, 0.0026 ) + tinta * forca * aureola;
	cor += tinta * forca * 0.35 * exp( -p.y * 2.5 ) * exp( -p.x * p.x * 0.15 ); // junto ao chão, mais claro
	cor *= 1.0 + ( ruido( gl_FragCoord.xy ) - 0.5 ) * 0.06; // sem degraus no degradê
	gl_FragColor = vec4( cor, 1.0 );
}`,
  });
  const parede = new THREE.Mesh(geo, mat);
  parede.position.z = z * k;
  return parede;
}

/** Um anel de luz de néon (frio à esquerda, quente à direita), com o brilho à volta, num plano virado para a câmara */
function anelDeLuz(k, forca) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      frio: { value: kelvin(11000).multiplyScalar(forca) }, quente: { value: kelvin(2200).multiplyScalar(forca) },
      raio: { value: 0.5 * k }, grossura: { value: 0.005 * k }, lado: { value: 1.3 * k },
    },
    vertexShader: 'uniform float lado; varying vec2 vP; void main() { vP = position.xy * lado; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `
uniform vec3 frio, quente; uniform float raio, grossura;
varying vec2 vP;
void main() {
	float d = abs( length( vP ) - raio );
	float nucleo = smoothstep( grossura, grossura * 0.3, d );
	float brilho = exp( -pow( d / ( grossura * 7.0 ), 2.0 ) ) * 0.12 + exp( -d / ( raio * 0.1 ) ) * 0.015;
	brilho *= smoothstep( 1.3 * raio, 1.12 * raio, length( vP ) ); // a zero antes da borda do plano
	vec3 cor = mix( frio, quente, smoothstep( -0.7 * raio, 0.7 * raio, vP.x ) );
	gl_FragColor = vec4( cor * ( nucleo + brilho ), 1.0 );
}`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
}

/** Anel: a parede com a auréola e um anel de luz de pé no chão, atrás do modelo */
function fundoAnel(k, v) {
  const grupo = new THREE.Group();
  const parede = paredeAureola(k, { forca: v.aureola ?? 0.07, z: -4 });
  const anel = anelDeLuz(k, v.anel ?? 2.5);
  const atras = 1.1 * k;
  grupo.add(parede, anel);
  return {
    grupo, reflexo: [parede, anel],
    /**
     * O anel fica sempre centrado atrás do modelo, visto da câmara (a câmara anda em arco), a
     * `atras` do alvo, e ocupa 64 % da altura que a câmara vê ali. Se o centro ficar baixo, o chão
     * tapa a parte de baixo e o reflexo completa o círculo.
     */
    seguir(camera, alvo) {
      const dir = alvo.clone().sub(camera.position).normalize();
      const horizontal = Math.hypot(dir.x, dir.z);
      const t = (Math.hypot(alvo.x - camera.position.x, alvo.z - camera.position.z) + atras) / horizontal;
      const centro = camera.position.clone().addScaledVector(dir, t);
      const raio = 0.32 * 2 * t * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const lado = raio * 2.6;
      anel.position.copy(centro);
      anel.lookAt(camera.position);
      anel.scale.set(lado, lado, 1);
      anel.material.uniforms.raio.value = raio;
      anel.material.uniforms.lado.value = lado;
    },
    dispose() { grupo.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); },
  };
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

  // O fundo: a parede com a auréola e o anel de luz atrás do modelo
  const fundo = fundoAnel(k, v);
  scene.add(fundo.grupo);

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

  // O que o modelo reflete: o fundo, o anel e o chão escuro, numa imagem 360°
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cenaReflexo = new THREE.Scene();
  cenaReflexo.background = scene.background.clone();
  cenaReflexo.add(...fundo.reflexo.map(o => o.clone()));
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
      const alvo = poseCamara({
        camera, c: est.camara, e, dist, centro: new THREE.Vector3(),
        alturaOlho, alvo: new THREE.Vector3(0, flutua * 1.3 + m.altura * 0.5, 0), // o meio do modelo a meio da subida
      });
      fundo.seguir?.(camera, alvo);
      return alvo;
    },
    antesDeDesenhar() { contacto.atualizar(); },
    camadasDoModelo: [1],
    modeloRecebeSombra: false,
    dispose() {
      contacto.dispose();
      chao.dispose();
      fundo.dispose();
      luz360.dispose();
      pmrem.dispose();
    },
  };
}
