'use client';

/**
 * O que se vê dentro de um canvas com um só modelo 3D: o modelo centrado, a sua animação, a luz
 * e, se houver, o cenário com pedestal. Usado pelo visualizador (VisualizadorModelo.jsx) e pelo
 * palco da página inicial (inicio/CanvasInicio.jsx).
 */

import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { ContactShadows, useGLTF, useAnimations } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';

export const POSICAO_INICIAL = [2.6, 1.5, 3.6];
export const FOV = 40;
const PASSAGEM = 0.3; // segundos a passar de uma animação para outra
const ALTURA_PEDESTAL = 0.12;

/* ─── Pedestal, sombra no chão e luz principal ─────────────────── */
function Pedestal({ cenario, base, raio }) {
  const chao = base - ALTURA_PEDESTAL;
  return (
    <>
      <directionalLight
        castShadow
        position={[-3, 5, 3]}
        intensity={cenario.luz}
        shadow-mapSize={[2048, 2048]}
        shadow-radius={5}
        shadow-normalBias={0.02}
      >
        <orthographicCamera attach="shadow-camera" args={[-3, 3, 3, -3, 0.5, 14]} />
      </directionalLight>
      <mesh position={[0, base - ALTURA_PEDESTAL / 2 - 0.002, 0]} receiveShadow>
        <cylinderGeometry args={[raio, raio * 1.02, ALTURA_PEDESTAL, 96]} />
        <meshStandardMaterial color={cenario.base} roughness={0.75} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, chao - 0.004, 0]} receiveShadow>
        <circleGeometry args={[12, 64]} />
        <shadowMaterial opacity={cenario.sombra} />
      </mesh>
    </>
  );
}

/**
 * O modelo, normalizado para ~2 unidades e centrado na origem.
 *   animacao: o índice da animação do ficheiro que toca (outro valor: parado)
 *   cenario:  um de lib/cenarios.js; sem ele, só uma sombra de contacto
 *   onPronto: recebe os nomes das animações do ficheiro
 */
export function Modelo({ url, animacao, cenario = null, onPronto }) {
  const { scene, animations } = useGLTF(url);
  const comCenario = Boolean(cenario);
  const copia = useMemo(() => {
    const c = SkeletonUtils.clone(scene);
    c.traverse(o => { if (o.isMesh) { o.castShadow = comCenario; o.receiveShadow = comCenario; } });
    return c;
  }, [scene, comCenario]);
  const grupo = useRef(null);
  const { mixer } = useAnimations(animations, grupo);
  const aTocar = useRef(null);

  const { escala, centro, base, raio } = useMemo(() => {
    const caixa = new THREE.Box3().setFromObject(copia);
    const tamanho = caixa.getSize(new THREE.Vector3());
    const meio = caixa.getCenter(new THREE.Vector3());
    const s = 2 / (Math.max(tamanho.x, tamanho.y, tamanho.z) || 1);
    const diagonal = (Math.hypot(tamanho.x, tamanho.z) * s) / 2;
    return { escala: s, centro: meio, base: (-tamanho.y * s) / 2, raio: Math.max(0.8, diagonal * 1.12) };
  }, [copia]);

  /* Animação do próprio ficheiro (p. ex. um rig): uma de cada vez, porque todas ao mesmo
     tempo misturam-se (andar + correr + parado). Parar deixa o modelo na pose em que está. */
  useEffect(() => {
    const antes = aTocar.current?.isScheduled() ? aTocar.current : null;
    const clipe = animations[animacao];
    if (!clipe) {
      if (antes) antes.paused = true;
      return;
    }
    const nova = mixer.clipAction(clipe, grupo.current);
    if (nova === antes) {
      nova.paused = false;
      return;
    }
    nova.reset().play();
    if (antes) {
      antes.fadeOut(PASSAGEM);
      nova.fadeIn(PASSAGEM);
    }
    aTocar.current = nova;
  }, [mixer, animations, animacao]);

  useEffect(() => { onPronto(animations.map(a => a.name)); }, [onPronto, animations]);

  return (
    <>
      <group ref={grupo} scale={escala}>
        <group position={[-centro.x, -centro.y, -centro.z]}>
          <primitive object={copia} />
        </group>
      </group>
      {cenario
        ? <Pedestal cenario={cenario} base={base} raio={raio} />
        /* Sombra de contacto: calculada uma vez (a câmara é que roda, não o modelo) */
        : <ContactShadows position={[0, base - 0.002, 0]} scale={6} blur={2.4} far={2.5} opacity={0.35} resolution={512} frames={1} />}
    </>
  );
}

/* Ecrã ao alto (telemóvel em ecrã inteiro): abre o ângulo para o modelo caber na largura */
export function AjustarCamara() {
  const { camera, size } = useThree();
  useEffect(() => {
    const aspeto = size.width / size.height;
    const base = THREE.MathUtils.degToRad(FOV);
    // eslint-disable-next-line react-hooks/immutability -- a câmara do three.js altera-se diretamente
    camera.fov = aspeto < 1
      ? Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(base / 2) / aspeto)))
      : FOV;
    camera.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}
