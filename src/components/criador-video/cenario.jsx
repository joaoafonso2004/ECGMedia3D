'use client';

/** O cenário do criador de vídeo: o fundo, as luzes, o chão e as partículas. */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import LuzEstudio from '@/components/LuzEstudio';
import { coberturaDaTextura } from '@/lib/criadorVideo';
import { instanteDo } from './relogio';

/* ─── Fundo: cor, duas cores, imagem ou vídeo ─────────────────── */

/** Uma textura com as duas cores, de cima para baixo */
function degrade(cor, cor2) {
  const tela = document.createElement('canvas');
  tela.width = 4;
  tela.height = 512;
  const c = tela.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, tela.height);
  g.addColorStop(0, cor);
  g.addColorStop(1, cor2);
  c.fillStyle = g;
  c.fillRect(0, 0, tela.width, tela.height);
  return new THREE.CanvasTexture(tela);
}

export function Fundo({ cor, cor2, imagem, video }) {
  const get = useThree(s => s.get);

  useEffect(() => {
    const { scene } = get();
    let textura = null;
    if (video) {
      textura = new THREE.VideoTexture(video);
    } else if (imagem) {
      textura = new THREE.Texture(imagem);
      textura.needsUpdate = true;
    } else if (cor2) {
      textura = degrade(cor, cor2);
    }
    if (textura) {
      textura.colorSpace = THREE.SRGBColorSpace;
      scene.background = textura;
    } else {
      scene.background = new THREE.Color(cor);
    }
    return () => {
      textura?.dispose();
      scene.background = null;
    };
  }, [get, cor, cor2, imagem, video]);

  // A imagem cobre a tela sem se deformar (o que sobra corta-se); o vídeo pede uma imagem nova a cada passo
  useFrame(({ scene, size }) => {
    const textura = scene.background;
    if (!textura?.isTexture || textura.isCanvasTexture) return;
    const fonte = textura.image;
    const w = fonte?.videoWidth || fonte?.naturalWidth || fonte?.width;
    const h = fonte?.videoHeight || fonte?.naturalHeight || fonte?.height;
    const { repeat, offset } = coberturaDaTextura(w, h, size.width, size.height);
    textura.repeat.set(repeat[0], repeat[1]);
    textura.offset.set(offset[0], offset[1]);
    if (textura.isVideoTexture) textura.needsUpdate = true;
  });

  return null;
}

/* ─── Luzes ────────────────────────────────────────────────────── */

/** estudio: quanto se vê da luz neutra do estúdio; luzes: as que se juntam, com cor */
const LUZES = {
  estudio: { estudio: 1, luzes: [] },
  quente: {
    estudio: 0.5,
    luzes: [{ posicao: [8, 3, 6], cor: '#ff9a4a', forca: 3.2 }, { posicao: [-7, 5, -3], cor: '#ff5c7a', forca: 1.6 }],
  },
  fria: {
    estudio: 0.4,
    luzes: [{ posicao: [-6, 7, 6], cor: '#7fb2ff', forca: 2.8 }, { posicao: [7, 2, -4], cor: '#5a6bff', forca: 2 }],
  },
  dramatica: {
    estudio: 0.22,
    luzes: [{ posicao: [-7, 9, 5], cor: '#fff4e0', forca: 4.2 }, { posicao: [6, 4, -8], cor: '#9fd8ff', forca: 3 }],
  },
  neon: {
    estudio: 0.3,
    luzes: [{ posicao: [-8, 2, 5], cor: '#ff2fa0', forca: 3.4 }, { posicao: [8, 2, 5], cor: '#22d3ff', forca: 3.4 }, { posicao: [0, 8, -6], cor: '#8b5cff', forca: 2 }],
  },
};

export function Luzes({ luz, intensidade }) {
  const { estudio, luzes } = LUZES[luz] ?? LUZES.estudio;
  const grupo = useRef(null);
  const forca = estudio * intensidade;

  // A luz de estúdio é a do resto do site; aqui só se regula a força dela e dos reflexos
  useFrame(({ scene }) => {
    scene.environmentIntensity = forca;
    grupo.current?.children.forEach(l => {
      if (!l.isLight) return;
      l.userData.normal ??= l.intensity;
      l.intensity = l.userData.normal * forca;
    });
  });

  return (
    <>
      <group ref={grupo}><LuzEstudio /></group>
      {luzes.map(l => (
        <directionalLight key={l.posicao.join()} position={l.posicao} color={l.cor} intensity={l.forca * intensidade} />
      ))}
    </>
  );
}

/* ─── Chão: sombra ou espelho ──────────────────────────────────── */

const RAIO_CHAO = 34;

/** Branco no meio e preto à volta: o chão desaparece no fundo, sem uma linha a cortar a imagem */
function esbatido() {
  const tela = document.createElement('canvas');
  tela.width = 256;
  tela.height = 256;
  const c = tela.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.35, '#fff');
  g.addColorStop(1, '#000');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(tela);
}

function Espelho({ altura, cor }) {
  const margem = useMemo(() => esbatido(), []);
  useEffect(() => () => margem.dispose(), [margem]);
  // Quase só reflexo, que também traz a cor do fundo; um toque mais claro para o chão se notar
  const corChao = useMemo(() => new THREE.Color(cor).lerp(new THREE.Color('#ffffff'), 0.75), [cor]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={altura - 0.01}>
      <circleGeometry args={[RAIO_CHAO, 64]} />
      <MeshReflectorMaterial
        resolution={1024}
        mirror={1}
        mixStrength={0.5}
        mixBlur={0.3}
        blur={[140, 50]}
        roughness={1}
        metalness={0}
        color={corChao}
        alphaMap={margem}
        transparent
      />
    </mesh>
  );
}

export function Chao({ tipo, altura, cor }) {
  if (tipo === 'espelho') return <Espelho altura={altura} cor={cor} />;
  if (tipo === 'sombra') {
    return <ContactShadows position={[0, altura, 0]} scale={44} resolution={1024} far={9} blur={1.6} opacity={0.65} />;
  }
  return null;
}

/* ─── Partículas ───────────────────────────────────────────────── */

/** Um número entre 0 e 1 que parece ao acaso mas é sempre o mesmo (a gravação sai igual à pré-visualização) */
const acaso = (i, k) => {
  const n = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const resto = (a, b) => a - b * Math.floor(a / b);
const CORES_CONFETES = ['#e2362a', '#12a463', '#2b5fe5', '#f2b134', '#b3246b', '#2a8f9b'];

/** por(o, i, t): põe a partícula i no sítio e no tamanho do instante t (o é um Object3D) */
const TIPOS = {
  estrelas: {
    quantas: 500,
    cor: () => '#ffffff',
    por(o, i, t) {
      const angulo = acaso(i, 1) * Math.PI * 2;
      const altura = acaso(i, 2) * 2 - 1;
      const raio = 45 + acaso(i, 3) * 60;
      const deitado = Math.sqrt(1 - altura * altura) * raio;
      o.position.set(Math.cos(angulo) * deitado, altura * raio, Math.sin(angulo) * deitado);
      o.scale.setScalar((0.08 + acaso(i, 4) * 0.2) * (0.75 + 0.25 * Math.sin(t * (1 + acaso(i, 5) * 3) + i)));
    },
  },
  neve: {
    quantas: 450,
    cor: () => '#ffffff',
    por(o, i, t) {
      const queda = resto(acaso(i, 2) * 24 - t * (0.8 + acaso(i, 3)), 24) - 12;
      o.position.set((acaso(i, 1) - 0.5) * 34 + Math.sin(t * 0.8 + i) * 0.5, queda, (acaso(i, 4) - 0.5) * 26);
      o.scale.setScalar(0.03 + acaso(i, 5) * 0.07);
    },
  },
  confetes: {
    quantas: 320,
    folhas: true,
    cor: i => CORES_CONFETES[i % CORES_CONFETES.length],
    por(o, i, t) {
      const queda = resto(acaso(i, 2) * 22 - t * (1.6 + acaso(i, 3) * 1.6), 22) - 11;
      o.position.set((acaso(i, 1) - 0.5) * 30 + Math.sin(t * 1.4 + i) * 0.7, queda, (acaso(i, 4) - 0.5) * 18);
      o.rotation.set(t * (2 + acaso(i, 5) * 4) + i, t * (1 + acaso(i, 6) * 3), i);
      o.scale.set(0.16, 0.26, 1);
    },
  },
  faiscas: {
    quantas: 220,
    cor: i => (i % 3 ? '#ffb347' : '#ff6a2b'),
    por(o, i, t) {
      const vida = resto(acaso(i, 2) + t * (0.15 + acaso(i, 3) * 0.2), 1);
      o.position.set((acaso(i, 1) - 0.5) * 24 + Math.sin(t * 2 + i) * 0.6, vida * 16 - 8, (acaso(i, 4) - 0.5) * 16);
      o.scale.setScalar((0.03 + acaso(i, 5) * 0.06) * Math.sin(vida * Math.PI));
    },
  },
};

export function Particulas({ tipo, relogio }) {
  return TIPOS[tipo] ? <Nuvem key={tipo} tipo={TIPOS[tipo]} relogio={relogio} /> : null;
}

function Nuvem({ tipo, relogio }) {
  const malha = useRef(null);
  const molde = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const cor = new THREE.Color();
    for (let i = 0; i < tipo.quantas; i++) malha.current.setColorAt(i, cor.set(tipo.cor(i)));
    malha.current.instanceColor.needsUpdate = true;
  }, [tipo]);

  useFrame(({ camera }) => {
    const t = instanteDo(relogio);
    for (let i = 0; i < tipo.quantas; i++) {
      if (!tipo.folhas) molde.quaternion.copy(camera.quaternion); // os pontos redondos viram-se para a câmara
      tipo.por(molde, i, t);
      molde.updateMatrix();
      malha.current.setMatrixAt(i, molde.matrix);
    }
    malha.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={malha} args={[undefined, undefined, tipo.quantas]} frustumCulled={false}>
      {tipo.folhas ? <planeGeometry args={[1, 1]} /> : <circleGeometry args={[1, 8]} />}
      <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
    </instancedMesh>
  );
}
