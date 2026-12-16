/*
 * Betão e luz: um canto de betão com sol rasante pelas lâminas e cáusticas de água.
 * Do Blender vem a luz cozida de cada peça (luzes de área, céu e o ressalto de toda a luz).
 * O sol e as cáusticas fazem-se aqui, em tempo real, para baterem também no modelo e se mexerem.
 */

import * as THREE from 'three';
import {
  SombraContacto, SombraSuave, ambiente, codigoSombrasSuaves, comPenumbra, distancia, poseCamara, textura, uniformsSombrasSuaves,
} from './comum';

export const SOMBRAS = THREE.BasicShadowMap; // com a penumbra de comPenumbra (comum.js)

const PECAS = { chao: 'Chao', parede: 'Parede', lateral: 'Parede_Lateral', bloco: 'Bloco' };

export async function montar({ renderer, scene, carregador, pasta, est }) {
  const luz360 = await ambiente(renderer, `${pasta}/ambiente.hdr`);
  scene.environment = luz360;
  scene.environmentIntensity = 1;

  // ─── As peças: a cor do betão para o sol e as cáusticas, mais a luz cozida ─
  const mats = {};
  await Promise.all(Object.keys(PECAS).map(async peca => {
    const [luz, cor, relevo] = await Promise.all([
      textura(renderer, `${pasta}/${peca}_luz.png`),
      textura(renderer, `${pasta}/${peca}_cor.jpg`),
      textura(renderer, `${pasta}/${peca}_relevo.jpg`, { cor: false }),
    ]);
    mats[peca] = new THREE.MeshStandardMaterial({
      map: cor, roughness: 0.72, metalness: 0,
      normalMap: relevo, normalScale: new THREE.Vector2(1, -1), // relevo do Blender (OpenGL), sem tangentes
      emissive: new THREE.Color().setScalar(1 / est.pecas[peca].fator_luz), emissiveMap: luz,
      // A luz de fora já está cozida. Com envMap próprio, a luz 360° da cena (scene.environment) não entra
      envMap: luz360, envMapIntensity: 0,
    });
  }));
  const palco = (await carregador.loadAsync(`${pasta}/palco.glb`)).scene;
  const pecas = {}, laminas = [];
  const invisivel = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  palco.traverse(o => {
    if (!o.isMesh) return;
    if (o.name.startsWith('Lamina')) {
      // As lâminas ficam fora de quadro: só fazem as riscas de sombra
      o.material = invisivel;
      o.castShadow = true;
      laminas.push(o);
      return;
    }
    const peca = Object.keys(PECAS).find(p => PECAS[p] === o.name);
    if (!peca) return;
    o.material = mats[peca];
    o.receiveShadow = true;
    o.castShadow = peca === 'bloco';
    pecas[peca] = o;
  });
  if (Object.keys(pecas).length !== 4) throw new Error('Faltam peças no palco.glb');
  scene.add(palco);
  // Continua o chão junto à câmara para os enquadramentos verticais e elevados.
  pecas.chao.scale.set(1.6, 1, 1.8);
  pecas.chao.position.z = 1.2;
  const bloco = pecas.bloco;
  bloco.layers.enable(2); // para a sombra de contacto no chão
  const H = est.bloco.altura;
  const cx = est.bloco.centro[0], cz = est.bloco.centro[2];

  // ─── Luzes com sombra de penumbra (comum.js): o sol, e as de área só para sombra ─
  const DIST_LUZ = 7;
  // O que recebe sombra e se vê: o chão à volta do bloco, a parede de trás e o modelo
  const recebe = new THREE.Box3(new THREE.Vector3(-1.7, 0, -1.5), new THREE.Vector3(2.0, 2.4, 1.6));
  function luzComSombra(cor, intensidade, lado) {
    const luz = new THREE.DirectionalLight(cor, intensidade);
    luz.castShadow = true;
    luz.shadow.mapSize.set(lado, lado);
    luz.shadow.bias = -0.0004;
    luz.shadow.normalBias = 0.002;
    scene.add(luz, luz.target);
    return luz;
  }
  // Aponta a luz para o centro e ajusta o mapa de sombra ao que a recebe.
  // angulo: o tamanho da luz vista do centro, em graus (dá a penumbra)
  function enquadrar(luz, paraLuz, angulo, centro) {
    luz.target.position.copy(centro);
    luz.position.copy(centro).addScaledVector(paraLuz, DIST_LUZ);
    const vista = new THREE.OrthographicCamera();
    vista.position.copy(luz.position);
    vista.lookAt(centro);
    vista.updateMatrixWorld();
    const caixa = new THREE.Box3();
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? recebe.max.x : recebe.min.x, i & 2 ? recebe.max.y : recebe.min.y, i & 4 ? recebe.max.z : recebe.min.z);
      caixa.expandByPoint(p.applyMatrix4(vista.matrixWorldInverse));
    }
    const cam = luz.shadow.camera;
    Object.assign(cam, { left: caixa.min.x, right: caixa.max.x, bottom: caixa.min.y, top: caixa.max.y, near: 0.3, far: DIST_LUZ + 3 });
    cam.updateProjectionMatrix();
    // Penumbra = distância × tan(metade do ângulo), passada para unidades do mapa
    const largura = Math.max(caixa.max.x - caixa.min.x, caixa.max.y - caixa.min.y);
    luz.shadow.radius = (cam.far - cam.near) * Math.tan(THREE.MathUtils.degToRad(angulo) / 2) / largura;
    luz.shadow.needsUpdate = true;
  }

  // O sol: ilumina tudo em tempo real (não está cozido). É a primeira luz com sombra (índice 0)
  const s = est.sol;
  const sol = luzComSombra(new THREE.Color().setRGB(...s.cor), s.energia, 2048);
  const paraSol = new THREE.Vector3().fromArray(s.para_o_sol).normalize();

  // As luzes de área estão cozidas no palco, mas o modelo e o bloco (que muda de tamanho) não
  // estavam lá: onde eles as tapam, a luz cozida escurece (SombraSuave, em comum.js)
  const areas = (est.luzes_area ?? []).filter(a => a.sombra > 0).map(a =>
    new SombraSuave({ renderer, scene, posicao: a.posicao, tamanho: a.tamanho, forca: a.sombra, camadaModelo: 1, camadaBloco: 2 }));
  function enquadrarLuzes(alvo) {
    enquadrar(sol, paraSol, s.angulo, new THREE.Vector3(cx, H, cz));
    for (const a of areas) a.enquadrar(alvo, recebe);
  }
  const uniformsAreas = uniformsSombrasSuaves(areas);
  for (const [peca, m] of Object.entries(mats)) {
    const { funcoes, usar } = codigoSombrasSuaves(areas.length, peca === 'bloco');
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uniformsAreas);
      sh.vertexShader = 'varying vec3 vMundoA;\n' + sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n\tvMundoA = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      sh.fragmentShader = funcoes + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	{
		float tapado = 1.0;
${usar}
		totalEmissiveRadiance *= tapado;
	}`);
    };
    m.customProgramCacheKey = () => `betao-areas-${areas.length}-${peca === 'bloco'}`;
    comPenumbra(m);
  }

  // ─── As cáusticas: um projetor com uma textura de água feita aqui ────
  const c = est.causticas;
  const meioCone = THREE.MathUtils.degToRad(c.cone / 2);
  const agua = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false });
  agua.texture.generateMipmaps = false;
  const matAgua = new THREE.ShaderMaterial({
    uniforms: {
      desloc: { value: new THREE.Vector3() }, tanCone: { value: Math.tan(meioCone) },
      escala: { value: c.escala }, distorcer: { value: c.distorcer }, ondas: { value: c.ondas },
      linha: { value: c.linha }, fundo: { value: c.fundo },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */`
      uniform vec3 desloc; uniform float tanCone, escala, distorcer, ondas, linha, fundo;
      varying vec2 vUv;
      uvec3 pcg3d( uvec3 v ) {
        v = v * 1664525u + 1013904223u;
        v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
        v ^= v >> 16u;
        v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
        return v;
      }
      vec3 hash3( vec3 c ) { return vec3( pcg3d( uvec3( ivec3( c ) + 4096 ) ) ) / 4294967295.0; }
      // Ruído de gradiente, em fbm como o Noise do Blender (detalhe 3, rugosidade 0,5)
      float ruido( vec3 p ) {
        vec3 i = floor( p ), f = fract( p ), u = f * f * ( 3.0 - 2.0 * f );
        float n = 0.0;
        for ( int k = 0; k < 8; k ++ ) {
          vec3 o = vec3( k & 1, ( k >> 1 ) & 1, ( k >> 2 ) & 1 );
          float g = dot( hash3( i + o ) * 2.0 - 1.0, f - o );
          vec3 w = mix( 1.0 - u, u, o );
          n += g * w.x * w.y * w.z;
        }
        return n;
      }
      float fbm( vec3 p ) {
        float s = 0.0, a = 1.0, t = 0.0;
        for ( int i = 0; i < 4; i ++ ) { s += a * ruido( p ); t += a; a *= 0.5; p *= 2.0; }
        return 0.5 + s / t;
      }
      // Voronoi "distância à aresta" (a mesma conta do Blender)
      float borda( vec3 p ) {
        vec3 cel = floor( p ), loc = p - cel, maisPerto = vec3( 0.0 );
        float m = 8.0;
        for ( int k = -1; k <= 1; k ++ ) for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) {
          vec3 o = vec3( i, j, k ), v = o + hash3( cel + o ) - loc;
          float d = dot( v, v );
          if ( d < m ) { m = d; maisPerto = v; }
        }
        m = 8.0;
        for ( int k = -1; k <= 1; k ++ ) for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) {
          vec3 o = vec3( i, j, k ), v = o + hash3( cel + o ) - loc, per = v - maisPerto;
          if ( dot( per, per ) > 1e-4 ) m = min( m, dot( ( maisPerto + v ) * 0.5, normalize( per ) ) );
        }
        return m;
      }
      void main() {
        vec3 d = normalize( vec3( ( vUv * 2.0 - 1.0 ) * tanCone, -1.0 ) ) + desloc;
        vec3 q = d * ondas;
        vec3 torcido = d + vec3( fbm( q ), fbm( q + vec3( 19.1, 7.3, 3.7 ) ), fbm( q + vec3( 5.2, 13.7, 29.1 ) ) ) * distorcer;
        float e = borda( torcido * escala );
        float aa = fwidth( e ) * 0.5;
        float v = mix( 1.0, fundo, smoothstep( -aa, linha + aa, e ) );
        gl_FragColor = vec4( vec3( v ), 1.0 );
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const quadro = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matAgua);
  quadro.frustumCulled = false;
  const camAgua = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mover = new THREE.Vector3().fromArray(c.mover);
  let u = 0, uDesenhado = null;
  function desenharAgua() {
    if (u === uDesenhado) return;
    matAgua.uniforms.desloc.value.copy(mover).multiplyScalar(u);
    const antes = renderer.getRenderTarget();
    renderer.setRenderTarget(agua);
    renderer.render(quadro, camAgua);
    renderer.setRenderTarget(antes);
    uDesenhado = u;
  }
  const proj = new THREE.SpotLight(new THREE.Color().setRGB(...c.cor), c.energia / (4 * Math.PI), 0, meioCone, c.suave, 2);
  proj.position.fromArray(c.posicao);
  proj.target.position.fromArray(c.alvo);
  proj.map = agua.texture;
  scene.add(proj, proj.target);

  // ─── Sombras de contacto: o modelo no bloco, e o bloco no chão ──────
  const contactoTopo = new SombraContacto({ renderer, scene, tamanho: 1, alcance: 0.2, escuridao: 1.5, desfoque: 2.2, camada: 1, circulo: false, y: H + 0.0012 });
  const contactoChao = new SombraContacto({ renderer, scene, tamanho: 1.2, alcance: 0.1, escuridao: 0.9, desfoque: 3, camada: 2, circulo: false, y: 0.0012 });
  contactoTopo.grupo.position.x = contactoChao.grupo.position.x = cx;
  contactoTopo.grupo.position.z = contactoChao.grupo.position.z = cz;
  scene.add(contactoTopo.grupo, contactoChao.grupo);

  const k = est.alvo / 0.6;
  return {
    chave: sol,
    mudarLuz(direcao) {
      enquadrar(sol, direcao ?? paraSol, s.angulo, new THREE.Vector3(cx, H, cz));
    },
    colocar({ ctrl, m }) {
      // O bloco cresce com o modelo (palco_betao no Blender)
      // A malha vem com os vértices no sítio, por isso escala-se à volta do centro do bloco
      const lado = Math.max(m.raio * 2.1, 0.55 * k);
      const s = lado / est.bloco.lado_ref;
      bloco.scale.set(s, 1, s);
      bloco.position.set(cx * (1 - s), 0, cz * (1 - s));
      ctrl.position.set(cx, H + m.altura / 2, cz);
      contactoTopo.redimensionar(lado * 0.985);
      contactoChao.redimensionar(lado + 0.5);
      enquadrarLuzes(new THREE.Vector3(cx, H + m.altura / 2, cz));
    },
    // O instante e (0 a 1) da animação do Blender: a câmara e a rotação do modelo. Devolve o alvo da câmara.
    pose({ m }, e, camera, { cena }) {
      const cam = est.camara;
      const dist = distancia(m, cam);
      u = cena; // As cáusticas continuam a mover-se com a câmara fixa.
      return poseCamara({
        camera, c: cam, e, dist, centro: new THREE.Vector3(cx, 0, cz),
        alturaOlho: H + m.altura * 0.5 + dist * cam.altura_extra,
        alvo: new THREE.Vector3(cx, H + m.altura * 0.5, cz),
      });
    },
    seguir(camera) {
      // Nas órbitas largas, filmamos do lado de fora da parede lateral.
      pecas.lateral.visible = camera.position.x > -1.79;
    },
    antesDeDesenhar({ dt = 0, animar = false } = {}) {
      if (animar) u += dt / c.segundos;
      desenharAgua();
      for (const a of areas) a.atualizar();
      contactoTopo.atualizar();
      contactoChao.atualizar();
    },
    camadasDoModelo: [1],
    modeloRecebeSombra: true,
    dispose() {
      for (const a of areas) a.dispose();
      contactoTopo.dispose();
      contactoChao.dispose();
      agua.dispose();
      matAgua.dispose();
      quadro.geometry.dispose();
      invisivel.dispose();
    },
  };
}
