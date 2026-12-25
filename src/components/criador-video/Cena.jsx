'use client';

/**
 * A cena do criador de vídeo no ecrã: a câmara, o cenário (cenario.jsx) e os
 * objetos (objetos.jsx), cada um no sítio que lib/cenaVideo.js diz para esse
 * instante. A mesma cena serve à pré-visualização e à gravação: a gravar, o
 * relógio fica parado no instante de cada imagem (relogio.current.fixo) e a
 * cena é desenhada uma imagem de cada vez (exportar.js).
 *
 * Só de cliente (o CriadorVideo é carregado com next/dynamic e ssr: false).
 */

import { useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { FOV, estadoDaCamara } from '@/lib/cenaVideo';
import { MedirQualidade, useQualidade } from '@/components/QualidadeAutomatica';
import { Chao, Fundo, Luzes, Particulas } from './cenario';
import { Objeto } from './objetos';
import { CAMADA_AJUDAS, avancar, instanteDo } from './relogio';

/* ─── O tempo: anda sozinho a tocar, e avisa quem o mostra ─────── */
function Relogio({ relogio }) {
  // Prioridade -2: o tempo avança antes de a câmara e os objetos se mexerem
  useFrame((_, delta) => avancar(relogio.current, delta), -2);
  return null;
}

function Camara({ camara, relogio, som, duracao, ciclo }) {
  const get = useThree(s => s.get);
  useEffect(() => {
    get().camera.layers.enable(CAMADA_AJUDAS);
  }, [get]);

  useFrame(({ camera }) => {
    const { posicao, alvo } = estadoDaCamara(camara, instanteDo(relogio), { duracao, ciclo, som });
    camera.position.set(...posicao);
    camera.lookAt(...alvo);
    camera.updateMatrixWorld(); // o chão de espelho precisa dela já no sítio
  }, -1);
  return null;
}

/**
 * cena:    a cena toda (lib/cenaVideo.js)
 * fundo:   { imagem?: HTMLImageElement, video?: HTMLVideoElement }, por cima da cor
 * modelos: fonte do objeto → { url, rotacao: [x, y, z] em graus }, ou null se ainda não houver
 * som:     (t) → força da música nesse instante, de 0 a 1, ou null
 * relogio: ref com { fixo, t, aTocar, duracao, ouvintes } (relogio.js)
 * onAgarrar({ id, direita, cima, unidades }): carregou-se num objeto; diz para onde ele anda quando o rato anda
 * onCriada(get): o acesso ao estado do canvas, para gravar
 */
export default function Cena({ cena, fundo, modelos, som, relogio, selecao, onAgarrar, onCriada, onPronto, onErro }) {
  const { duracao, ciclo, ambiente } = cena;
  const [dpr, descer] = useQualidade(2); // só na pré-visualização: a gravação tem o tamanho do vídeo
  return (
    <Canvas
      camera={{ fov: FOV, near: 0.1, far: 400 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      dpr={dpr}
      onCreated={estado => onCriada?.(estado.get)}
    >
      <Relogio relogio={relogio} />
      <MedirQualidade onDescer={descer} relogio={relogio} />
      <Camara camara={cena.camara} relogio={relogio} som={som} duracao={duracao} ciclo={ciclo} />
      <Fundo cor={ambiente.cor} cor2={ambiente.cor2} imagem={fundo.imagem} video={fundo.video} />
      <Luzes luz={ambiente.luz} intensidade={ambiente.intensidade} />
      <Chao tipo={ambiente.chao} altura={ambiente.alturaChao} cor={ambiente.cor} />
      <Particulas tipo={ambiente.particulas} relogio={relogio} />
      {cena.objetos.map(o => {
        const modelo = o.tipo === 'modelo' ? modelos(o.fonte) : null;
        if (o.tipo === 'modelo' && !modelo) return null;
        return (
          <Objeto
            key={`${o.id}-${modelo?.url ?? o.tipo}`}
            objeto={o}
            modelo={modelo}
            relogio={relogio}
            duracao={duracao}
            ciclo={ciclo}
            som={som}
            selecionado={o.id === selecao}
            onAgarrar={onAgarrar}
            onPronto={onPronto}
            onErro={onErro}
          />
        );
      })}
    </Canvas>
  );
}
