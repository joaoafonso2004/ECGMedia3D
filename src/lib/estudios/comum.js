/*
 * O que os estúdios têm em comum: o aspeto do Blender (curva de cor e sombras com penumbra),
 * as texturas cozidas, as sombras de contacto e a câmara que se mexe como no Blender.
 *
 * Cada estúdio tem o palco feito no Blender (forma e luz cozida), em public/estudios/<id>/,
 * e um módulo aqui (claro.js, betao.js) que o monta numa cena three.js. Nada daqui muda os
 * shaders do three.js para o resto do site: as alterações vão só nos materiais dos estúdios.
 */

import * as THREE from 'three';
import { codigoAcabamento } from './acabamento';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { CURVA_AGX } from './curvaAgx';

export { ESTUDIOS, ESTUDIO_INICIAL, estudioDisponivel } from './lista';

/** A imagem da animação do Blender que serve de capa (75 de 150) */
export const FRAME_CAPA = 75;

// ─── A cor final: exposição, AgX com a curva do Blender, e sRGB ───────
// O AgX do three.js tem a mesma estrutura, mas a curva clareia os escuros. Aqui usa-se a do
// Blender (curvaAgx.js), em troços retos somados (o GLSL ES 1.0 não tem listas).
function funcaoCurva() {
  const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const y = CURVA_AGX.ecra.map(v => linear(v) ** (1 / 2.2)); // a forma que o AgX do three.js espera
  const n = y.length, h = 1 / (n - 1);
  const inclinacao = k => (y[k + 1] - y[k]) / h;
  const termos = [];
  for (let k = 1; k < n - 1; k++) {
    const c = inclinacao(k) - inclinacao(k - 1);
    if (Math.abs(c) > 1e-6) termos.push(`\tr += ${c.toFixed(6)} * max( t - ${(k * h).toFixed(6)}, 0.0 );`);
  }
  return `
vec3 curvaBlender( vec3 t ) {
	t = clamp( t, 0.0, 1.0 );
	vec3 r = vec3( ${y[0].toFixed(6)} ) + ${inclinacao(0).toFixed(6)} * t;
${termos.join('\n')}
	return clamp( r, 0.0, 1.0 );
}
`;
}

/** O material do último passo do pós-processamento (ShaderPass; o three.js junta-lhe as funções de sRGB) */
export function shaderCor(exposicao) {
  const sigmoide = 'color = agxDefaultContrastApprox( color );';
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  const agx = chunk.includes(sigmoide) ? chunk.replace(sigmoide, 'color = curvaBlender( color );') : chunk;
  return {
    uniforms: {
      tDiffuse: { value: null }, toneMappingExposure: { value: 2 ** exposicao },
      faixa: { value: null }, pesoCor: { value: 0 }, textoVisivel: { value: 0 }, cortina: { value: 1 },
      tratamento: { value: 0 }, transicao: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `
#include <common>
${funcaoCurva()}
${agx}
${codigoAcabamento}
uniform sampler2D tDiffuse;
varying vec2 vUv;
void main() {
	vec4 c = texture2D( tDiffuse, vUv );
	vec3 cor = sRGBTransferOETF( vec4( AgXToneMapping( c.rgb ), 1.0 ) ).rgb;
	gl_FragColor = vec4( acabamento( cor, vUv ), 1.0 );
}`,
  };
}

// ─── Sombras com penumbra que cresce com a distância (o sol tem tamanho) ─
// Para o tipo BasicShadowMap: shadowRadius passa a ser a razão entre a penumbra (em UV do mapa)
// e a distância, em profundidade, entre quem faz a sombra e quem a recebe.
const SOMBRA_SIMPLES = /float depth = texture2D\( shadowMap, shadowCoord\.xy \)\.r;\s*#ifdef USE_REVERSED_DEPTH_BUFFER\s*shadow = step\( depth, shadowCoord\.z \);\s*#else\s*shadow = step\( shadowCoord\.z, depth \);\s*#endif/;
const SOMBRA_PENUMBRA = `
				// Inclinação da superfície vista da luz: corrige a profundidade em cada amostra
				vec3 sdx = dFdx( shadowCoord.xyz ), sdy = dFdy( shadowCoord.xyz );
				float sdet = sdx.x * sdy.y - sdx.y * sdy.x;
				vec2 sdz = abs( sdet ) > 1e-14 ? vec2( sdy.y * sdx.z - sdx.y * sdy.z, sdx.x * sdy.z - sdy.x * sdx.z ) / sdet : vec2( 0.0 );
				sdz = clamp( sdz, vec2( -2.0 ), vec2( 2.0 ) );
				float texel = 1.0 / shadowMapSize.x;
				float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.28318530718;
				// 1. Procurar quem faz sombra, numa zona proporcional à distância à luz
				float procura = max( shadowRadius * shadowCoord.z, 3.0 * texel );
				float soma = 0.0, n = 0.0;
				for ( int i = 0; i < 20; i ++ ) {
					float r = sqrt( ( float( i ) + 0.5 ) / 20.0 ), a = float( i ) * 2.39996323 + phi;
					vec2 o = vec2( cos( a ), sin( a ) ) * r * procura;
					float d = texture2D( shadowMap, shadowCoord.xy + o ).r;
					if ( d < shadowCoord.z + dot( sdz, o ) - 0.0006 ) { soma += d; n += 1.0; }
				}
				if ( n > 0.0 ) {
					// 2. A penumbra: quanto mais longe estiver quem faz a sombra, mais suave
					float raio = clamp( ( shadowCoord.z - soma / n ) * shadowRadius, 1.5 * texel, procura );
					float luz = 0.0;
					for ( int i = 0; i < 36; i ++ ) {
						float r = sqrt( ( float( i ) + 0.5 ) / 36.0 ), a = float( i ) * 2.39996323 + phi;
						vec2 o = vec2( cos( a ), sin( a ) ) * r * raio;
						luz += step( shadowCoord.z + dot( sdz, o ), texture2D( shadowMap, shadowCoord.xy + o ).r );
					}
					shadow = luz / 36.0;
				}`;
let parsPenumbra;
function chunkPenumbra() {
  if (parsPenumbra === undefined) {
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    parsPenumbra = SOMBRA_SIMPLES.test(chunk) ? chunk.replace(SOMBRA_SIMPLES, SOMBRA_PENUMBRA) : null;
  }
  return parsPenumbra;
}

/** O material passa a receber sombras com penumbra (sem isto, ficam duras) */
export function comPenumbra(material) {
  if (material.userData.penumbra) return material; // materiais partilhados entre peças
  material.userData.penumbra = true;
  const antes = material.onBeforeCompile;
  material.onBeforeCompile = (sh, renderer) => {
    antes?.call(material, sh, renderer);
    const pars = chunkPenumbra();
    if (pars) sh.fragmentShader = sh.fragmentShader.replace('#include <shadowmap_pars_fragment>', pars);
  };
  const chave = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${chave ? chave() : ''}-penumbra`;
  return material;
}

// ─── Ficheiros ────────────────────────────────────────────────────────
/** Textura cozida no Blender (sem inverter, como no glTF) */
export async function textura(renderer, url, { cor = true } = {}) {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.flipY = false;
  t.colorSpace = cor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

/** A imagem 360° tirada no Blender, pronta para iluminar (PMREM) */
export async function ambiente(renderer, url) {
  const hdr = await new HDRLoader().loadAsync(url);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromEquirectangular(hdr).texture;
  pmrem.dispose();
  hdr.dispose();
  return tex;
}

// ─── Luzes e animação, como no Blender (palcos.py) ────────────────────
/** A cor de uma temperatura de luz, em linear, como `kelvin` do palcos.py (Tanner Helland) */
export function kelvin(k) {
  const t = k / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return new THREE.Color().setRGB(...[r, g, b].map(c => Math.min(255, Math.max(0, c)) / 255));
}

/**
 * O valor de uma animação do Blender no quadro q (1 a 150): `chaves` é [[quadro, valor], ...].
 * Entre duas chaves a passagem é suave (entra e sai devagar), como as curvas do Blender.
 */
export function valorNasChaves(chaves, q) {
  if (q <= chaves[0][0]) return chaves[0][1];
  for (let i = 1; i < chaves.length; i++) {
    const [f1, v1] = chaves[i];
    if (q <= f1) {
      const [f0, v0] = chaves[i - 1];
      const k = (q - f0) / (f1 - f0);
      return v0 + (v1 - v0) * k * k * (3 - 2 * k);
    }
  }
  return chaves[chaves.length - 1][1];
}

// ─── A câmara do Blender (_distancia e _rig_camara) ───────────────────
/** Distância para o modelo ocupar `ocupar` da altura do quadro */
export function distancia(m, c) {
  const meiaV = Math.atan((36 / c.aspeto_formula) / 2 / c.lente);
  const alto = Math.max(m.altura, m.largura / c.aspeto_formula * 1.3) / c.ocupar;
  const d = (alto / 2) / Math.tan(meiaV);
  // Num formato ao alto (9:16) o sensor fica na altura, e a largura do modelo também tem de caber
  const aspeto = c.aspeto_real ?? c.aspeto_formula;
  if (aspeto >= 1) return d;
  const meiaH = Math.atan((36 * aspeto) / 2 / c.lente);
  return Math.max(d, (m.largura * 1.3 / c.ocupar / 2) / Math.tan(meiaH));
}

/** Fundo infinito: chão que sobe em curva até à parede (P.ciclorama), com +z para a câmara */
export function ciclorama({ largura, frente, fundo, raio, alto, seg = 24 }) {
  const perfil = [[frente, 0], [-fundo, 0]];
  for (let i = 1; i <= seg; i++) {
    const a = (Math.PI / 2) * (i / seg);
    perfil.push([-fundo - raio * Math.sin(a), raio - raio * Math.cos(a)]);
  }
  perfil.push([-fundo - raio, alto]);
  const pos = [], idx = [];
  for (const [z, y] of perfil) pos.push(-largura, y, z, largura, y, z);
  for (let i = 0; i < perfil.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Plinto cilíndrico (raio r, altura h) com a aresta arredondada (raio b), assente em y = 0.
 *  O perfil vai de baixo para cima: assim o LatheGeometry vira as faces para fora */
export function plintoRedondo(r, h, b, lados = 96) {
  const p = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 6; i++) { const a = (Math.PI / 2) * (i / 6); p.push(new THREE.Vector2(r - b + b * Math.sin(a), b - b * Math.cos(a))); }
  for (let i = 0; i <= 6; i++) { const a = (Math.PI / 2) * (i / 6); p.push(new THREE.Vector2(r - b + b * Math.cos(a), h - b + b * Math.sin(a))); }
  p.push(new THREE.Vector2(0, h));
  return new THREE.LatheGeometry(p, lados);
}

/** A câmara num braço que roda à volta de `centro` e se aproxima; e vai de 0 a 1 (a curva do Blender) */
export function poseCamara({ camera, c, e, dist, centro, alturaOlho, alvo }) {
  const phi = THREE.MathUtils.degToRad(c.angulo + c.arco * e);
  const d = dist * (1 + c.aproximar * (1 - e));
  camera.position.set(centro.x + d * Math.sin(phi), alturaOlho, centro.z + d * Math.cos(phi));
  camera.lookAt(alvo);
  return alvo;
}

/** Desenha sem refazer os mapas de sombra das luzes (não mudam nas passagens auxiliares) */
function semRefazerSombras(renderer, fn) {
  const antes = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  try { fn(); } finally { renderer.shadowMap.autoUpdate = antes; }
}

// ─── Sombras de contacto ──────────────────────────────────────────────
// O que está perto de uma superfície escurece-a: visto de baixo, a preto, e desfocado
export class SombraContacto {
  constructor({ renderer, scene, tamanho, alcance, escuridao, desfoque, camada, circulo, y }) {
    Object.assign(this, { renderer, scene, tamanho, desfoque, camada });
    const rt = () => { const r = new THREE.WebGLRenderTarget(512, 512); r.texture.generateMipmaps = false; return r; };
    this.alvo = rt();
    this.alvoDesfoque = rt();
    this.grupo = new THREE.Group();
    this.grupo.position.y = y;
    const geo = circulo ? new THREE.CircleGeometry(0.5, 128) : new THREE.PlaneGeometry(1, 1);
    geo.rotateX(Math.PI / 2);
    this.plano = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.alvo.texture, transparent: true, depthWrite: false, toneMapped: false }));
    this.plano.scale.set(tamanho, -1, tamanho);
    this.plano.renderOrder = 1;
    this.planoDesfoque = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2));
    this.planoDesfoque.scale.set(tamanho, 1, tamanho);
    this.planoDesfoque.visible = false;
    this.cam = new THREE.OrthographicCamera(-tamanho / 2, tamanho / 2, tamanho / 2, -tamanho / 2, 0, alcance);
    this.cam.rotation.x = Math.PI / 2;
    this.cam.layers.set(camada);
    this.grupo.add(this.plano, this.planoDesfoque, this.cam);
    const mat = new THREE.MeshDepthMaterial();
    const uEscuridao = { value: escuridao };
    mat.onBeforeCompile = s => {
      s.uniforms.escuridao = uEscuridao;
      s.fragmentShader = 'uniform float escuridao;\n' + s.fragmentShader.replace(
        'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
        'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * escuridao );');
    };
    mat.depthTest = mat.depthWrite = false;
    this.matProfundidade = mat;
    this.h = new THREE.ShaderMaterial(HorizontalBlurShader);
    this.v = new THREE.ShaderMaterial(VerticalBlurShader);
    this.h.depthTest = this.v.depthTest = false;
  }

  redimensionar(tamanho) {
    this.tamanho = tamanho;
    this.plano.scale.set(tamanho, -1, tamanho);
    this.planoDesfoque.scale.set(tamanho, 1, tamanho);
    Object.assign(this.cam, { left: -tamanho / 2, right: tamanho / 2, top: tamanho / 2, bottom: -tamanho / 2 });
    this.cam.updateProjectionMatrix();
  }

  desfocar(q) {
    const { renderer } = this, p = this.planoDesfoque;
    p.visible = true;
    p.material = this.h; this.h.uniforms.tDiffuse.value = this.alvo.texture; this.h.uniforms.h.value = q / 256;
    renderer.setRenderTarget(this.alvoDesfoque); renderer.render(p, this.cam);
    p.material = this.v; this.v.uniforms.tDiffuse.value = this.alvoDesfoque.texture; this.v.uniforms.v.value = q / 256;
    renderer.setRenderTarget(this.alvo); renderer.render(p, this.cam);
    p.visible = false;
  }

  atualizar() {
    const { renderer, scene } = this;
    const antes = renderer.getRenderTarget(), fundo = scene.background, alfa = renderer.getClearAlpha();
    semRefazerSombras(renderer, () => {
      scene.background = null;
      scene.overrideMaterial = this.matProfundidade;
      renderer.setClearAlpha(0);
      renderer.setRenderTarget(this.alvo);
      renderer.clear();
      renderer.render(scene, this.cam);
      scene.overrideMaterial = null;
      this.desfocar(this.desfoque);
      this.desfocar(this.desfoque * 0.4);
    });
    renderer.setRenderTarget(antes);
    renderer.setClearAlpha(alfa);
    scene.background = fundo;
  }

  dispose() {
    for (const o of [this.alvo, this.alvoDesfoque, this.matProfundidade, this.h, this.v, this.plano.geometry, this.plano.material, this.planoDesfoque.geometry]) o.dispose();
  }
}

// ─── Sombras de uma luz de área cozida ────────────────────────────────
// A luz da área está cozida no palco, mas sem o modelo (e sem o bloco, que muda de tamanho).
// Desenha-se a silhueta deles vista da luz, desfocada e com mipmaps: o palco lê-a como um mapa
// de sombra já filtrado e escolhe o desfoque pela distância entre quem tapa e quem recebe.
// Canais: R = modelo, G = modelo × (1 - profundidade); B e A = o mesmo para o bloco.
export class SombraSuave {
  constructor({ renderer, scene, posicao, tamanho, forca, lado = 256, camadaModelo = 1, camadaBloco = 2 }) {
    Object.assign(this, { renderer, scene, lado, camadaModelo, camadaBloco, forca, tamanho });
    this.posicao = new THREE.Vector3().fromArray(posicao);
    const op = { type: THREE.HalfFloatType, depthBuffer: false };
    this.bruto = new THREE.WebGLRenderTarget(lado, lado, op);
    this.meio = new THREE.WebGLRenderTarget(lado, lado, op);
    this.suave = new THREE.WebGLRenderTarget(lado, lado, { ...op, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    for (const r of [this.bruto, this.meio]) r.texture.generateMipmaps = false;
    this.camara = new THREE.OrthographicCamera();
    this.matriz = new THREE.Matrix4();
    this.paraLuz = new THREE.Vector3();
    this.texel = 0.02;
    this.tanMeio = 0.2;
    this.prof = 10;
    // Quem tapa: a mais perto da luz ganha (mistura MAX com 1 - profundidade)
    this.matSilhueta = new THREE.ShaderMaterial({
      uniforms: { canal: { value: new THREE.Vector4(1, 1, 0, 0) } },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform vec4 canal; void main() { float p = 1.0 - gl_FragCoord.z; gl_FragColor = canal * vec4( 1.0, p, 1.0, p ); }',
      side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    // Desfoque gaussiano separável (9 amostras) nos quatro canais
    this.matDesfoque = new THREE.ShaderMaterial({
      uniforms: { mapa: { value: null }, passo: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: `
        uniform sampler2D mapa; uniform vec2 passo; varying vec2 vUv;
        void main() {
          vec4 s = texture2D( mapa, vUv ) * 0.2270270270;
          s += ( texture2D( mapa, vUv + passo * 1.3846153846 ) + texture2D( mapa, vUv - passo * 1.3846153846 ) ) * 0.3162162162;
          s += ( texture2D( mapa, vUv + passo * 3.2307692308 ) + texture2D( mapa, vUv - passo * 3.2307692308 ) ) * 0.0702702703;
          gl_FragColor = s;
        }`,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    this.quadro = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.matDesfoque);
    this.quadro.frustumCulled = false;
    this.camQuadro = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  /** A câmara da luz olha para `alvo` e cobre a caixa do que recebe a sombra */
  enquadrar(alvo, recebe, distancia = 7) {
    const cam = this.camara;
    this.paraLuz.copy(this.posicao).sub(alvo).normalize();
    cam.position.copy(alvo).addScaledVector(this.paraLuz, distancia);
    cam.lookAt(alvo);
    cam.updateMatrixWorld();
    const caixa = new THREE.Box3();
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? recebe.max.x : recebe.min.x, i & 2 ? recebe.max.y : recebe.min.y, i & 4 ? recebe.max.z : recebe.min.z);
      caixa.expandByPoint(p.applyMatrix4(cam.matrixWorldInverse));
    }
    const meio = Math.max(caixa.max.x - caixa.min.x, caixa.max.y - caixa.min.y) / 2;
    const cx = (caixa.max.x + caixa.min.x) / 2, cy = (caixa.max.y + caixa.min.y) / 2;
    Object.assign(cam, { left: cx - meio, right: cx + meio, bottom: cy - meio, top: cy + meio, near: 0.3, far: distancia + 3 });
    cam.updateProjectionMatrix();
    this.matriz.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.texel = (2 * meio) / this.lado;
    this.prof = cam.far - cam.near;
    // O tamanho da luz visto do alvo dá a penumbra
    this.tanMeio = (this.tamanho / 2) / this.posicao.distanceTo(alvo);
  }

  atualizar() {
    const { renderer, scene, camara } = this;
    const antes = renderer.getRenderTarget(), fundo = scene.background, alfa = renderer.getClearAlpha();
    const cor = renderer.getClearColor(new THREE.Color());
    const limpar = renderer.autoClear;
    semRefazerSombras(renderer, () => {
      scene.background = null;
      scene.overrideMaterial = this.matSilhueta;
      renderer.setRenderTarget(this.bruto);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.autoClear = false; // as duas passagens somam-se no mesmo alvo
      for (const [camada, canal] of [[this.camadaModelo, [1, 1, 0, 0]], [this.camadaBloco, [0, 0, 1, 1]]]) {
        this.matSilhueta.uniforms.canal.value.set(...canal);
        camara.layers.set(camada);
        renderer.render(scene, camara);
      }
      renderer.autoClear = limpar;
      scene.overrideMaterial = null;
      scene.background = fundo;
      // Duas passagens de desfoque; os mipmaps dão o resto
      const m = this.matDesfoque.uniforms;
      for (const [de, para, passo] of [[this.bruto, this.meio, [1, 0]], [this.meio, this.suave, [0, 1]]]) {
        m.mapa.value = de.texture;
        m.passo.value.set(passo[0] / this.lado, passo[1] / this.lado);
        renderer.setRenderTarget(para);
        renderer.render(this.quadro, this.camQuadro);
      }
    });
    renderer.setRenderTarget(antes);
    renderer.setClearColor(cor, alfa);
  }

  dispose() {
    for (const o of [this.bruto, this.meio, this.suave, this.matSilhueta, this.matDesfoque, this.quadro.geometry]) o.dispose();
  }
}

/**
 * O código que um material do palco usa para ler as SombraSuave (uniforms aMapaN, aMatrizN, ...).
 * soModelo: o bloco não se tapa a si mesmo (a luz dele já vem cozida com a sua forma).
 */
export function codigoSombrasSuaves(n, soModelo) {
  const uniforms = Array.from({ length: n }, (_, i) =>
    `uniform sampler2D aMapa${i}; uniform mat4 aMatriz${i}; uniform vec3 aDir${i}; uniform vec4 aDados${i};`).join('\n');
  const funcoes = `
${uniforms}
varying vec3 vMundoA;
// Quanto quem tapa (num par de canais) cobre este ponto, com o desfoque da distância até ele.
// dados: x = profundidade total (m), y = tamanho de um texel (m), z = tan(meio ângulo da luz), w = força
float tapaCanal( sampler2D mapa, vec3 p, vec4 dados, bool bloco ) {
	// A distância estima-se numa vista larga (o último nível usado), para não haver cortes
	vec4 g0 = textureLod( mapa, p.xy, 6.0 );
	vec2 c0 = bloco ? g0.ba : g0.rg;
	if ( c0.x < 1e-5 ) return 0.0;
	float dist = max( p.z - ( 1.0 - c0.y / c0.x ), 0.0 ) * dados.x;
	// Raio da penumbra em texels; o nível de mipmap L junta 2^L texels
	float lod = clamp( log2( max( dist * dados.z / dados.y, 1.0 ) ) + 0.5, 0.0, 6.0 );
	vec4 g = textureLod( mapa, p.xy, lod );
	vec2 c = bloco ? g.ba : g.rg;
	if ( c.x < 1e-5 ) return 0.0;
	float atras = ( p.z - ( 1.0 - c.y / c.x ) ) * dados.x;
	return min( c.x, 1.0 ) * smoothstep( 0.01, 0.04, atras );
}
float tapaArea( sampler2D mapa, mat4 matriz, vec3 dir, vec4 dados, vec3 normalVista ) {
	vec4 pl = matriz * vec4( vMundoA, 1.0 );
	vec3 p = pl.xyz / pl.w * 0.5 + 0.5;
	if ( any( lessThan( p, vec3( 0.0 ) ) ) || any( greaterThan( p, vec3( 1.0 ) ) ) ) return 0.0;
	float t = tapaCanal( mapa, p, dados, false );
	${soModelo ? '' : 't = 1.0 - ( 1.0 - t ) * ( 1.0 - tapaCanal( mapa, p, dados, true ) );'}
	// Só nas faces viradas para a luz (as de costas já vêm escuras na luz cozida)
	float virado = smoothstep( 0.0, 0.2, dot( normalVista, normalize( ( viewMatrix * vec4( dir, 0.0 ) ).xyz ) ) );
	return dados.w * virado * t;
}
`;
  const usar = Array.from({ length: n }, (_, i) =>
    `\ttapado *= 1.0 - tapaArea( aMapa${i}, aMatriz${i}, aDir${i}, aDados${i}, geometryNormal );`).join('\n');
  return { funcoes, usar };
}

export function uniformsSombrasSuaves(sombras) {
  const u = {};
  sombras.forEach((s, i) => {
    const dados = new THREE.Vector4();
    u[`aMapa${i}`] = { get value() { return s.suave.texture; } };
    u[`aMatriz${i}`] = { get value() { return s.matriz; } };
    u[`aDir${i}`] = { get value() { return s.paraLuz; } };
    u[`aDados${i}`] = { get value() { return dados.set(s.prof, s.texel, s.tanMeio, s.forca); } };
  });
  return u;
}
