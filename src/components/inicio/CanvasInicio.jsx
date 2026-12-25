'use client';

/**
 * O canvas 3D do palco da página inicial. Arrastar para os lados roda o modelo; a roda do rato e
 * o deslizar do dedo continuam a descer a página. Fora do ecrã, para de desenhar.
 *
 * Quem pediu menos movimento no sistema vê o modelo parado.
 */

import { Component, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { AjustarCamara, FOV, Modelo, POSICAO_INICIAL } from '@/components/CenaModelo';
import LuzEstudio from '@/components/LuzEstudio';
import { MedirQualidade, useQualidade } from '@/components/QualidadeAutomatica';
import { CENARIO_INICIAL, cenarioDe } from '@/lib/cenarios';

const CENARIO = cenarioDe(CENARIO_INICIAL);
const POSICAO = POSICAO_INICIAL.map(v => v * 0.93); // mais perto do que no visualizador, que tem zoom
const ALVO = [0, -0.22, 0]; // olha um pouco para baixo, para o modelo ficar acima das etiquetas
const PARADO = -1;

/** Se um modelo falhar, fica a imagem que está por trás */
class SemModelo extends Component {
  constructor(props) {
    super(props);
    this.state = { falhou: false };
  }
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  render() {
    return this.state.falhou ? null : this.props.children;
  }
}

export default function CanvasInicio({ modelo, animacao, titulo, onPronto }) {
  const caixa = useRef(null);
  const [visivel, setVisivel] = useState(true);
  const [calmo] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [dpr, descer] = useQualidade(window.matchMedia('(hover: none)').matches ? 1.5 : 2);
  const pronto = useCallback(() => onPronto(modelo), [onPronto, modelo]);

  useEffect(() => {
    const observador = new IntersectionObserver(([e]) => setVisivel(e.isIntersecting));
    observador.observe(caixa.current);
    return () => observador.disconnect();
  }, []);

  return (
    <div ref={caixa} className="size-full cursor-grab active:cursor-grabbing [&_*]:touch-pan-y!">
      <Canvas
        shadows="percentage"
        dpr={dpr}
        frameloop={visivel ? 'always' : 'never'}
        camera={{ position: POSICAO, fov: FOV, near: 0.05, far: 100 }}
        gl={{ antialias: true }}
        aria-label={titulo}
        role="img"
      >
        <color attach="background" args={[CENARIO.fundo]} />
        <AjustarCamara />
        {visivel && <MedirQualidade onDescer={descer} />}
        <LuzEstudio cenario={CENARIO} />
        <SemModelo key={modelo}>
          <Suspense fallback={null}>
            <Modelo url={modelo} animacao={calmo ? PARADO : animacao} cenario={CENARIO} onPronto={pronto} />
          </Suspense>
        </SemModelo>
        <OrbitControls
          makeDefault
          target={ALVO}
          enableDamping
          enablePan={false}
          enableZoom={false}
          autoRotate={!calmo}
          autoRotateSpeed={0.8}
          minPolarAngle={0.7}
          maxPolarAngle={1.5}
        />
      </Canvas>
    </div>
  );
}
