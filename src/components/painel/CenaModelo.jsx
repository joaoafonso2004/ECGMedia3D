'use client';

/* A cena do cartão do módulo (as mesmas luzes e o mesmo modelo animado das páginas públicas) */

import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { AnimatedModel, Z_END } from '@/components/ModelScene';

export default function CenaModelo({ url, ajustes }) {
  return (
    <Canvas
      camera={{ position: [0, 1, 0], fov: 45, near: 0.1, far: 200 }}
      gl={{ alpha: true, antialias: true }}
      style={{ width: '100%', height: '100%', background: 'transparent' }}
    >
      <ambientLight intensity={0.5} />
      <directionalLight position={[10, 10, 5]} intensity={1.2} />
      <pointLight position={[0, 4, Z_END]} color="#12616d" intensity={3} distance={60} />
      <Suspense fallback={null}>
        <AnimatedModel
          key={url}
          url={url}
          escala={ajustes.escala}
          animacaoTipo={ajustes.animacao}
          rotacaoX={ajustes.rotacaoX}
          rotacaoY={ajustes.rotacaoY}
          rotacaoZ={ajustes.rotacaoZ}
          posicaoX={ajustes.posicaoX}
          offsetY={ajustes.posicaoY}
        />
      </Suspense>
    </Canvas>
  );
}
