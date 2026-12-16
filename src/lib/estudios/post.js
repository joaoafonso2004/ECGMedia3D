/*
 * Sai do post: um post de rede social flutua no estúdio. O modelo está dentro da imagem do post,
 * recua, rompe o ecrã (que se estilhaça) e fica cá fora, à frente da câmara.
 * Tudo em tempo real. É a cena do breakout.py; o post tem sempre o mesmo tamanho
 * (o modelo é que é medido para caber na imagem, com est.alvo).
 */

import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { SombraContacto, SombraSuave, ciclorama, codigoSombrasSuaves, kelvin, uniformsSombrasSuaves } from './comum';
import { chaveDeArea, comLuzDoModelo } from './luz';

export const SOMBRAS = THREE.PCFSoftShadowMap;

// As medidas do post (em metros, como no Blender)
const FI = 42;                       // quadro do impacto
const T = 0.05;                      // espessura do cartão
const LARG = 1.0;
const CAB = 0.17, IMG = 1.0, ROD = 0.30;
const ALTO = CAB + IMG + ROD;
const TOPO = ALTO / 2;
const Y_IMG = TOPO - CAB - IMG / 2;  // centro da imagem
const JANELA = 0.92;
const FRENTE = T / 2 + 0.006;        // face da frente (com o chanfro)
const FUNDO_FOTO = 1.25;             // profundidade do "mundo" dentro da imagem
const IMPACTO = [0, -0.03];          // onde o modelo bate no ecrã (em relação ao centro da imagem)

const SUAVE = {
  suave: t => t * t * (3 - 2 * t),
  acelera: t => t * t * t,           // arranque lento, chegada a toda a velocidade
  explode: t => 1 - (1 - t) ** 3,    // saída a toda a velocidade, chegada lenta
};

/** [[quadro, [valores], curva], ...] no quadro q; a curva vale para o troço que começa nessa chave */
function nasChaves(chaves, q) {
  if (q <= chaves[0][0]) return chaves[0][1];
  for (let i = 0; i < chaves.length - 1; i++) {
    const [q0, v0, curva = 'suave'] = chaves[i];
    const [q1, v1] = chaves[i + 1];
    if (q <= q1) {
      const t = SUAVE[curva]((q - q0) / (q1 - q0));
      return v0.map((x, j) => x + (v1[j] - x) * t);
    }
  }
  return chaves.at(-1)[1];
}

/** Números ao calhas, mas sempre os mesmos (os cacos partem-se igual em todas as capas) */
function sorteio(semente) {
  let s = semente;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function retArredondado(forma, cx, cy, w, h, r) {
  forma.moveTo(cx - w / 2 + r, cy - h / 2);
  forma.lineTo(cx + w / 2 - r, cy - h / 2);
  forma.absarc(cx + w / 2 - r, cy - h / 2 + r, r, -Math.PI / 2, 0, false);
  forma.lineTo(cx + w / 2, cy + h / 2 - r);
  forma.absarc(cx + w / 2 - r, cy + h / 2 - r, r, 0, Math.PI / 2, false);
  forma.lineTo(cx - w / 2 + r, cy + h / 2);
  forma.absarc(cx - w / 2 + r, cy + h / 2 - r, r, Math.PI / 2, Math.PI, false);
  forma.lineTo(cx - w / 2, cy - h / 2 + r);
  forma.absarc(cx - w / 2 + r, cy - h / 2 + r, r, Math.PI, Math.PI * 1.5, false);
  return forma;
}

/** O cartão do post, com o buraco da imagem */
function cartao() {
  const forma = retArredondado(new THREE.Shape(), 0, 0, LARG, ALTO, 0.055);
  forma.holes.push(retArredondado(new THREE.Path(), 0, Y_IMG, JANELA, JANELA, 0.014));
  const g = new THREE.ExtrudeGeometry(forma, { depth: T, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 4, curveSegments: 12 });
  g.translate(0, 0, -T / 2);
  return g;
}

// ─── A interface do post (desenhada num canvas, por cima do cartão) ────────

const PX = 1024; // pontos do canvas por metro
const LETRA = '"Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif';
const TINTA = '#1d1d20', CINZA = '#4b4b52';

function icone(ctx, tipo, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s / 24, s / 24);
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = TINTA;
  ctx.beginPath();
  if (tipo === 'gosto') {
    ctx.moveTo(0, 9);
    ctx.bezierCurveTo(-12, 0, -11, -10, -5.5, -10);
    ctx.bezierCurveTo(-2.5, -10, -0.5, -8, 0, -6);
    ctx.bezierCurveTo(0.5, -8, 2.5, -10, 5.5, -10);
    ctx.bezierCurveTo(11, -10, 12, 0, 0, 9);
    ctx.fillStyle = '#e8193f';
    ctx.fill();
  } else if (tipo === 'comentar') {
    ctx.moveTo(-9, 8);
    ctx.lineTo(-7.5, 3.5);
    ctx.arc(0, -1, 9.5, Math.PI * 0.82, Math.PI * 0.62 + Math.PI * 2, false);
    ctx.closePath();
    ctx.stroke();
  } else if (tipo === 'partilhar') {
    ctx.moveTo(-10, -9);
    ctx.lineTo(10, -9);
    ctx.lineTo(-1, 10);
    ctx.lineTo(-3, -2);
    ctx.closePath();
    ctx.moveTo(-3, -2);
    ctx.lineTo(10, -9);
    ctx.stroke();
  } else {
    ctx.moveTo(-7, -10);
    ctx.lineTo(7, -10);
    ctx.lineTo(7, 10);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 10);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

/** Ajusta a legenda ao espaço entre os gostos e a hora, mesmo com hashtags compridas. */
function legendaPost(ctx, nome, texto, x, y, largura) {
  const palavras = texto.trim().split(/(\s+)/);
  const altura = 0.079 * PX;
  for (let tamanho = 41; tamanho >= 15; tamanho -= 2) {
    const entrelinha = tamanho * 1.1;
    const negrito = `700 ${tamanho}px ${LETRA}`;
    const normal = `500 ${tamanho}px ${LETRA}`;
    ctx.font = negrito;
    const larguraNome = Math.min(largura, ctx.measureText(nome).width);
    ctx.font = normal;
    let cx = larguraNome + ctx.measureText(' ').width, linha = 0;
    const trechos = [];
    for (const palavra of palavras) {
      if (!palavra) continue;
      if (palavra.includes('\n') && linha < 3) { linha++; cx = 0; continue; }
      if (!palavra.trim()) { if (cx) cx += ctx.measureText(' ').width; continue; }
      const w = ctx.measureText(palavra).width;
      if (cx && cx + w > largura) { linha++; cx = 0; }
      trechos.push({ palavra, cx, linha });
      cx += w;
    }
    if (linha * entrelinha + tamanho > altura && tamanho > 15) continue;
    const passo = Math.min(entrelinha, (altura - tamanho) / Math.max(1, linha));
    const base = y + tamanho * 0.8;
    ctx.font = negrito;
    ctx.fillText(nome, x, base, largura);
    ctx.font = normal;
    for (const trecho of trechos) {
      ctx.fillText(trecho.palavra, x + trecho.cx, base + passo * trecho.linha, largura);
    }
    return;
  }
}

function desenharInterface(canvas, { nome, subtitulo, texto, gostos, hora }) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const X = x => (x + LARG / 2) * PX;    // do metro (centro do cartão) para o canvas
  const Y = y => (TOPO - y) * PX;
  const yc = TOPO - CAB / 2;
  // Avatar com o anel de história em degradê
  const ax = X(-LARG / 2 + 0.085), ay = Y(yc);
  const anel = ctx.createLinearGradient(ax - 55, 0, ax + 55, 0);
  anel.addColorStop(0, '#fece61');
  anel.addColorStop(1, '#e259ce');
  ctx.beginPath(); ctx.arc(ax, ay, 0.054 * PX, 0, Math.PI * 2);
  ctx.lineWidth = 0.009 * PX; ctx.strokeStyle = anel; ctx.stroke();
  ctx.beginPath(); ctx.arc(ax, ay, 0.043 * PX, 0, Math.PI * 2);
  ctx.fillStyle = '#3fadb6'; ctx.fill();
  ctx.fillStyle = '#f3f3f3'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${0.034 * PX}px ${LETRA}`;
  ctx.fillText(nome.slice(0, 2).toUpperCase(), ax, Y(yc - 0.012));
  ctx.fillStyle = TINTA; ctx.font = `700 ${0.03 * PX}px ${LETRA}`;
  ctx.fillText('•••', X(LARG / 2 - 0.075), Y(yc - 0.006));
  // Nome e subtítulo
  ctx.textAlign = 'left';
  ctx.font = `700 ${0.05 * PX}px ${LETRA}`;
  ctx.fillText(nome, X(-LARG / 2 + 0.16), Y(yc + 0.006), (LARG - 0.3) * PX);
  ctx.fillStyle = CINZA; ctx.font = `400 ${0.033 * PX}px ${LETRA}`;
  ctx.fillText(subtitulo, X(-LARG / 2 + 0.16), Y(yc - 0.038), (LARG - 0.3) * PX);
  // Rodapé: ícones, gostos, legenda e hora
  const yi = TOPO - CAB - IMG - 0.062;
  const yIcone = Y(yi - 0.02) - 0.022 * PX;
  icone(ctx, 'gosto', X(-LARG / 2 + 0.07), yIcone, 0.058 * PX);
  icone(ctx, 'comentar', X(-LARG / 2 + 0.16), yIcone, 0.054 * PX);
  icone(ctx, 'partilhar', X(-LARG / 2 + 0.25), yIcone, 0.052 * PX);
  icone(ctx, 'guardar', X(LARG / 2 - 0.07), yIcone, 0.054 * PX);
  ctx.fillStyle = TINTA; ctx.font = `700 ${0.037 * PX}px ${LETRA}`;
  ctx.fillText(gostos, X(-LARG / 2 + 0.04), Y(yi - 0.085));
  legendaPost(ctx, nome, texto, X(-LARG / 2 + 0.04), Y(yi - 0.103), (LARG - 0.08) * PX);
  ctx.fillStyle = CINZA; ctx.font = `400 ${0.025 * PX}px ${LETRA}`;
  ctx.fillText(hora, X(-LARG / 2 + 0.04), Y(-TOPO + 0.035));
}

// ─── O ecrã partido ────────────────────────────────────────────────────────

function area(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; a += x0 * y1 - x1 * y0; }
  return Math.abs(a) / 2;
}
const centro = p => [p.reduce((s, v) => s + v[0], 0) / p.length, p.reduce((s, v) => s + v[1], 0) / p.length];

/** Corta um polígono convexo pela reta que passa em `o` com a normal `n` */
function cortar(p, o, n) {
  const a = [], b = [];
  for (let i = 0; i < p.length; i++) {
    const c = p[i], d = p[(i + 1) % p.length];
    const dc = (c[0] - o[0]) * n[0] + (c[1] - o[1]) * n[1];
    const dd = (d[0] - o[0]) * n[0] + (d[1] - o[1]) * n[1];
    (dc >= 0 ? a : b).push(c);
    if ((dc >= 0) !== (dd >= 0)) {
      const t = dc / (dc - dd);
      const x = [c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t];
      a.push(x); b.push(x);
    }
  }
  return a.length >= 3 && b.length >= 3 ? [a, b] : null;
}

/** O ecrã da imagem partido em cacos: pequenos junto ao impacto, grandes nos cantos (fissuras radiais e em anel) */
function cacos(rnd) {
  const h = JANELA / 2 - 0.004;
  let pecas = [[[-h, -h], [h, -h], [h, h], [-h, h]]];
  for (let ronda = 0; ronda < 9; ronda++) {
    const novas = [];
    for (const p of pecas) {
      const c = centro(p);
      const r = Math.hypot(c[0] - IMPACTO[0], c[1] - IMPACTO[1]);
      const corte = area(p) > 0.0025 + 0.05 * r * r && pecas.length + novas.length < 150
        && cortar(p, [c[0] + (rnd() - 0.5) * 0.02, c[1] + (rnd() - 0.5) * 0.02], (() => {
          const ang = Math.atan2(c[1] - IMPACTO[1], c[0] - IMPACTO[0]) + (rnd() < 0.55 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.6;
          return [-Math.sin(ang), Math.cos(ang)];
        })());
      if (corte) novas.push(...corte); else novas.push(p);
    }
    pecas = novas;
  }
  return pecas;
}

// Na vista lateral, a caixa atrás do cartão só é visível através da janela.
// A parte do modelo que já atravessou o vidro permanece livre.
function recortarNaJanela(material) {
  const anterior = material.onBeforeCompile;
  const chave = material.customProgramCacheKey();
  material.onBeforeCompile = (sh, renderer) => {
    anterior.call(material, sh, renderer);
    sh.vertexShader = 'varying vec3 posicaoPost;\n' + sh.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      posicaoPost = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz + cameraPosition;
    `);
    sh.fragmentShader = 'varying vec3 posicaoPost;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      if (posicaoPost.z < 0.0) {
        float u = cameraPosition.z / (cameraPosition.z - posicaoPost.z);
        vec2 janela = mix(cameraPosition.xy, posicaoPost.xy, u) - vec2(0.0, ${Y_IMG});
        if (max(abs(janela.x), abs(janela.y)) > ${JANELA / 2}) discard;
      }
    `);
  };
  material.customProgramCacheKey = () => `${chave}-janela-post`;
}

export async function montar({ renderer, scene, est }) {
  RectAreaLightUniformsLib.init();
  const p = est.post;
  scene.background = new THREE.Color(...p.fundo_cor);

  // O estúdio à volta do post
  const fundo = new THREE.Mesh(ciclorama({ largura: 6, frente: 3, fundo: 2.4, raio: 1.6, alto: 5 }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(...p.fundo_cor), roughness: 0.75, envMapIntensity: p.fundo_ambiente }));
  fundo.position.set(0, -1.35, -0.4);
  fundo.receiveShadow = true;
  scene.add(fundo);

  // O cartão e a interface
  const matCartao = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setScalar(0.78), roughness: 0.7, specularIntensity: 0.12 });
  // A luz exterior é intensa. O papel e o interior também precisam de compensação.
  comLuzDoModelo(matCartao, { value: 0.27 });
  const quadro = new THREE.Mesh(cartao(), matCartao);
  quadro.receiveShadow = true;
  scene.add(quadro);
  const canvas = document.createElement('canvas');
  canvas.width = PX * LARG;
  canvas.height = Math.round(PX * ALTO);
  const textura = new THREE.CanvasTexture(canvas);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 8;
  let dados = p.textos;

  // Quanto a câmara recua para o post inteiro (com uma margem) caber no quadro, à distância do fim (4,35)
  const aspeto = est.camara.aspeto_real ?? 16 / 9;
  const vertical = 1 - THREE.MathUtils.smoothstep(aspeto, 0.56, 1);
  const meio = 18 / est.camara.lente; // metade do sensor (36 mm) sobre a lente; o sensor fica no lado maior
  const tanV = aspeto >= 1 ? meio / aspeto : meio, tanH = aspeto >= 1 ? meio : meio * aspeto;
  const afastar = Math.max(1, (ALTO / 2 * 1.04) / (tanV * 4.35), (LARG / 2 * 1.22) / (tanH * 4.35));
  desenharInterface(canvas, dados);
  const ui = new THREE.Mesh(new THREE.PlaneGeometry(LARG, ALTO),
    new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false }));
  ui.position.z = FRENTE + 0.0015;
  ui.receiveShadow = true;
  scene.add(ui);

  // O mundo dentro da imagem: uma caixa aberta para a frente, como um estúdio pequeno
  const h = JANELA / 2, z0 = -(T / 2 - 0.01), z1 = -FUNDO_FOTO, prof = z0 - z1;
  const matParede = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.78, 0.62, 0.54), roughness: 0.86 });
  const matChao = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.82, 0.67, 0.59), roughness: 0.79 });
  const foto = new THREE.Group();
  const placa = (w, d, mat, pos, rot) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.position.set(...pos); m.rotation.set(...rot); m.receiveShadow = true;
    foto.add(m);
  };
  placa(JANELA, JANELA, matParede, [0, Y_IMG, z1], [0, 0, 0]);
  placa(prof, JANELA, matParede, [-h, Y_IMG, (z0 + z1) / 2], [0, Math.PI / 2, 0]);
  placa(prof, JANELA, matParede, [h, Y_IMG, (z0 + z1) / 2], [0, -Math.PI / 2, 0]);
  placa(JANELA, prof, matParede, [0, Y_IMG + h, (z0 + z1) / 2], [Math.PI / 2, 0, 0]);
  placa(JANELA, prof, matChao, [0, Y_IMG - h, (z0 + z1) / 2], [-Math.PI / 2, 0, 0]);
  scene.add(foto);
  const luzFoto = new THREE.RectAreaLight(kelvin(4800), 55 * p.foto_afinar / (Math.PI * JANELA * 0.9 * prof * 0.8), JANELA * 0.9, prof * 0.8);
  luzFoto.position.set(-0.12, Y_IMG + h - 0.025, -0.51);
  luzFoto.lookAt(0, Y_IMG - h, (z0 + z1) / 2);
  scene.add(luzFoto);
  // A sombra do modelo no chão da foto (some quando ele sai)
  const contacto = new SombraContacto({ renderer, scene, tamanho: JANELA * 0.98, alcance: 0.25, escuridao: 1.2, desfoque: 2.5, camada: 1, circulo: false, y: Y_IMG - h + 0.001 });
  contacto.grupo.position.z = -0.62;
  contacto.plano.renderOrder = -2;
  recortarNaJanela(contacto.plano.material);
  scene.add(contacto.grupo);
  // A passagem de oclusão substitui os materiais e perderia o recorte da janela.
  scene.onBeforeRender = () => {
    foto.visible = contacto.plano.visible = !scene.overrideMaterial?.isMeshNormalMaterial;
  };

  // O ecrã de vidro, já cortado em cacos (inteiros até ao impacto)
  const rnd = sorteio(7);
  // O vidro não pode tapar os materiais transparentes do GLB, desenhados depois da transmissão.
  const matVidro = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transmission: 1, thickness: 0.005, ior: 1.5, depthWrite: false });
  const listaCacos = cacos(rnd).map(poli => {
    const [cx, cy] = centro(poli);
    const forma = new THREE.Shape(poli.map(([x, y]) => new THREE.Vector2(x - cx, y - cy)));
    const g = new THREE.ExtrudeGeometry(forma, { depth: 0.005, bevelEnabled: false });
    g.translate(0, 0, -0.0025);
    const malha = new THREE.Mesh(g, matVidro);
    // O mapa de refração só inclui objetos opacos. Desenha o ecrã antes do vidro do próprio modelo.
    malha.renderOrder = -1;
    const inicio = new THREE.Vector3(cx, Y_IMG + cy, FRENTE - 0.012);
    malha.position.copy(inicio);
    scene.add(malha);
    // Para onde voa: para fora do impacto e para a câmara, e a gravidade puxa-o para baixo
    let dx = cx - IMPACTO[0], dy = cy - IMPACTO[1];
    const r = Math.hypot(dx, dy);
    if (r > 1e-4) { dx /= r; dy /= r; } else { dx = rnd() - 0.5; dy = rnd() - 0.5; }
    const forca = 0.25 + 1.1 * Math.max(0, 0.75 - r);
    const destino = inicio.clone().add(new THREE.Vector3(dx * forca * 1.4, dy * forca * 1.4, (0.7 + rnd() * 1.2) * (0.4 + forca)));
    const fim = FI + 34 + Math.floor(rnd() * 15);
    const queda = 0.25 + rnd() * 0.25;
    const giro = [0, 0, 0].map(() => THREE.MathUtils.degToRad(rnd() * 520 - 260));
    return { malha, inicio, destino, fim, queda, giro };
  });

  // A luz do estúdio (a mesma potência do Blender; o espalhar estreito concentra-a, daí o afinar)
  const luzes = [
    [kelvin(5200), 430, 1.6, 1.1, [-1.9, 1.9, 2.6], [0, 0.1, 1.0]],
    [kelvin(7500), 160, 2.0, 2.0, [2.2, 0.4, 2.0], [0, 0, 0.6]],
    [new THREE.Color(0.4, 0.8, 1.0), 140, 0.15, 1.2, [-1.3, 1.1, 0.5], [0, 0.1, 1.3]],
    [new THREE.Color(1.0, 0.6, 0.3), 140, 0.15, 1.2, [1.3, 0.9, 0.5], [0, 0.1, 1.3]],
    [kelvin(6500), 220 * p.fundo_luz_afinar, 3.0, 1.0, [0, 2.2, -1.6], [0, -0.5, -2.6]],
  ];
  let principal;
  let painelPrincipal, centroModelo;
  for (const [cor, w, a, b, pos, alvo] of luzes) {
    const luz = new THREE.RectAreaLight(cor, w * p.luz_afinar / (Math.PI * a * b), a, b);
    luz.position.set(...pos);
    luz.lookAt(...alvo);
    scene.add(luz);
    if (!principal) {
      painelPrincipal = luz;
      principal = chaveDeArea(scene, luz, luz.position.distanceTo(new THREE.Vector3(...alvo)), 1.4);
    }
  }

  // A luz larga da frente projeta a silhueta nas paredes e no chão da fotografia.
  const sombra = new SombraSuave({ renderer, scene, posicao: painelPrincipal.position.toArray(), tamanho: painelPrincipal.width, forca: 0.7 });
  const caixaFoto = new THREE.Box3().setFromObject(foto);
  const uniforms = uniformsSombrasSuaves([sombra]);
  const { funcoes, usar } = codigoSombrasSuaves(1, true);
  for (const mat of [matParede, matChao]) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = 'varying vec3 vMundoA;\n' + sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n vMundoA = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = funcoes + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float tapado = 1.0;
        ${usar}
        reflectedLight.directDiffuse *= tapado;
        reflectedLight.directSpecular *= tapado;`);
    };
    mat.customProgramCacheKey = () => 'sombra-foto';
    recortarNaJanela(mat);
    comLuzDoModelo(mat, { value: 0.115 });
  }

  // O que o vidro e o modelo refletem: o céu do estúdio e as duas luzes grandes
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cenaReflexo = new THREE.Scene();
  cenaReflexo.background = new THREE.Color(...p.fundo_cor).multiplyScalar(0.6);
  for (const [cor, f, pos] of [[kelvin(5200), 6, [-1.9, 1.9, 2.6]], [kelvin(7500), 2, [2.2, 0.4, 2.0]]]) {
    const painel = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), new THREE.MeshBasicMaterial({ color: cor.clone().multiplyScalar(f), side: THREE.DoubleSide }));
    painel.position.set(...pos);
    painel.lookAt(0, 0, 0);
    cenaReflexo.add(painel);
  }
  const luz360 = pmrem.fromScene(cenaReflexo, 0.02).texture;
  cenaReflexo.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  scene.environment = luz360;
  scene.environmentIntensity = p.ambiente;

  let chaves = null;
  return {
    chave: principal.chave,
    moverPainel: principal.mover,
    colocar({ ctrl, m }) {
      centroModelo = ctrl.position;
      const materiais = new Set();
      ctrl.traverse(o => {
        if (o.isMesh) for (const mat of [o.material].flat()) materiais.add(mat);
      });
      materiais.forEach(recortarNaJanela);
      const dentro = Y_IMG - h + m.altura / 2 + 0.005;
      // Coreografia: espera, recua (antecipação), rompe, passa do ponto e assenta
      chaves = [
        [1, [0, dentro, -0.62]],
        [24, [0, dentro, -0.62]],
        [32, [0, dentro + 0.01, -0.8], 'acelera'],
        [FI, [0, Y_IMG - 0.02, 0.06], 'explode'],
        [FI + 12, [0.07, Y_IMG + 0.1, 2.05]],
        [FI + 30, [0.1, Y_IMG, 1.8]],
        [150, [0.13, Y_IMG + 0.04, 1.88]],
      ];
      ctrl.rotation.order = 'YZX'; // o XYZ do Blender com o z para cima
    },
    pose({ ctrl }, e, camera, { qCamara: q, qObjeto }) {
      ctrl.position.set(...nasChaves(chaves, qObjeto));
      // Num vídeo estreito há menos margem para a deslocação lateral à saída.
      if (ctrl.position.z > 0) ctrl.position.z *= 1 - 0.23 * vertical;
      const [rx, ry, rz] = nasChaves([
        [1, [0, 0, -18]], [FI, [-6, 0, 4], 'explode'], [FI + 12, [12, -9, 32]], [FI + 30, [6, -4, 24]], [150, [4, -3, 62]],
      ], qObjeto).map(THREE.MathUtils.degToRad);
      ctrl.rotation.set(rx, rz, -ry);

      for (const c of listaCacos) {
        const t = Math.min(1, Math.max(0, (qObjeto - (FI - 1)) / (c.fim - (FI - 1))));
        const s = SUAVE.explode(t);
        c.malha.position.lerpVectors(c.inicio, c.destino, s);
        c.malha.position.y -= c.queda * t * t;
        c.malha.rotation.set(c.giro[0] * s, c.giro[1] * s, c.giro[2] * s);
      }

      // A câmara: 85 mm num braço que roda devagar, com um tremor no impacto.
      // Afasta-se o preciso para o post caber inteiro no fim (num formato deitado, com o nome e o texto)
      const ang = THREE.MathUtils.degToRad(-4 + 9 * e);
      const d = (4.75 - 0.4 * e) * afastar;
      camera.position.set(d * Math.sin(ang), 0.32 - 0.06 * e, d * Math.cos(ang));
      if (q > FI - 1 && q < FI + 18) {
        const env = Math.min(1, q - (FI - 1)) * Math.min(1, (FI + 18 - q) / 10);
        const a = 0.014 * env;
        camera.position.x += a * (Math.sin(q * 2.7 + 1.7) * 0.6 + Math.sin(q * 4.8 + 0.3) * 0.4);
        camera.position.y += a * (Math.sin(q * 3.1 + 4.2) * 0.6 + Math.sin(q * 5.3 + 2.1) * 0.4);
      }
      const alvo = new THREE.Vector3(0, 0.04, 0);
      camera.lookAt(alvo);
      // Aproxima o centro da órbita do modelo sem alterar a direção da câmara.
      alvo.lerp(camera.position, 0.24 * vertical);
      return alvo;
    },
    antesDeDesenhar() {
      sombra.forca = (principal.chave.visible ? 0.26 : 0.7) * (1 - THREE.MathUtils.smoothstep(centroModelo.z, 0, 0.9));
      if (sombra.forca > 0) {
        sombra.posicao.copy(painelPrincipal.position);
        sombra.enquadrar(centroModelo, caixaFoto);
        sombra.atualizar();
      }
      contacto.atualizar();
    },
    /** Troca o nome, o subtítulo e o texto do post (um campo vazio volta ao de origem) */
    mudarPost(novos) {
      dados = { ...p.textos, ...Object.fromEntries(Object.entries(novos).filter(([, v]) => v)) };
      desenharInterface(canvas, dados);
      textura.needsUpdate = true;
    },
    camadasDoModelo: [1],
    modeloRecebeSombra: false,
    dispose() {
      sombra.dispose();
      contacto.dispose();
      luz360.dispose();
      pmrem.dispose();
    },
  };
}
