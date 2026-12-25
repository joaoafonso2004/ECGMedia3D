'use client';

/**
 * A qualidade automática (lib/qualidadeAutomatica.js) num canvas do React Three Fiber:
 *
 *   const [dpr, descer] = useQualidade(2);
 *   <Canvas dpr={dpr}><MedirQualidade onDescer={descer} />…</Canvas>
 */

import { useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { criarMedidor, degrauAtual, densidade } from '@/lib/qualidadeAutomatica';

export function useQualidade(maximo) {
  const [degrau, setDegrau] = useState(degrauAtual);
  const doEcra = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
  return [densidade(doEcra, maximo, degrau), setDegrau];
}

/** relogio: o do criador de vídeo; a gravar (instante fixo) não se mede, porque o tamanho é o do vídeo */
export function MedirQualidade({ onDescer, relogio }) {
  const medir = useMemo(() => criarMedidor(onDescer), [onDescer]);
  useFrame((_, segundos) => {
    if ((relogio?.current.fixo ?? null) === null) medir(document.hasFocus() ? segundos : 0);
  });
  return null;
}
