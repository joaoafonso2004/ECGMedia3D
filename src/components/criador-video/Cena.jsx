'use client';

/**
 * A cena do criador de vídeo: o modelo 3D a mexer-se, o fundo (cor, imagem
 * ou vídeo) e a câmara. A mesma cena serve à pré-visualização e à gravação:
 * a gravar, o relógio fica parado no instante de cada imagem
 * (relogio.current.fixo) e a cena é desenhada uma imagem de cada vez
 * (exportar.js).
 *
 * Só de cliente (o CriadorVideo é carregado com next/dynamic e ssr: false).
 */

import { Component, Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import LuzEstudio from '@/components/LuzEstudio';
import { ALTURA_CAMARA, FOV, Z_FIM, coberturaDaTextura, tamanhoDoModelo, transformar } from '@/lib/criadorVideo';

/* ─── Um GLB que não abre não deita a página abaixo ────────────── */
class LimiteErro extends Component {
  constructor(props) {
    super(props);
    this.state = { erro: false };
  }
  static getDerivedStateFromError() {
    return { erro: true };
  }
  componentDidCatch() {
    this.props.onErro?.();
  }
  render() {
    return this.state.erro ? null : this.props.children;
  }
}

/* ─── A câmara olha sempre para o sítio onde o modelo para ────── */
function Camara() {
  const get = useThree(s => s.get);
  useEffect(() => {
    get().camera.lookAt(0, 0, Z_FIM);
  }, [get]);
  return null;
}

/* ─── Fundo: cor, imagem ou vídeo, a cobrir o vídeo todo ──────── */
function Fundo({ cor, imagem, video }) {
  const get = useThree(s => s.get);

  useEffect(() => {
    const { scene } = get();
    let textura = null;
    if (video) {
      textura = new THREE.VideoTexture(video);
    } else if (imagem) {
      textura = new THREE.Texture(imagem);
      textura.needsUpdate = true;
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
  }, [get, cor, imagem, video]);

  // A imagem cobre a tela sem se deformar (o que sobra corta-se); o vídeo pede uma imagem nova a cada passo
  useFrame(({ scene, size }) => {
    const textura = scene.background;
    if (!textura?.isTexture) return;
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

/* ─── O modelo: do mesmo tamanho, centrado, e a mexer-se ──────── */
function Modelo({ url, ajustes, relogio, onPronto }) {
  const { scene: original, animations } = useGLTF(url);
  const copia = useMemo(() => SkeletonUtils.clone(original), [original]);
  const grupo = useRef(null);
  const { actions, mixer } = useAnimations(animations, grupo);
  // Todos os modelos ficam do mesmo tamanho na escala 1, à medida da forma do vídeo (o vertical é mais estreito)
  const aspeto = useThree(s => s.size.width / s.size.height);

  const { maior, centro } = useMemo(() => {
    const caixa = new THREE.Box3().setFromObject(copia);
    const tamanho = caixa.getSize(new THREE.Vector3());
    return { maior: Math.max(tamanho.x, tamanho.y, tamanho.z) || 1, centro: caixa.getCenter(new THREE.Vector3()) };
  }, [copia]);
  const normal = tamanhoDoModelo(aspeto) / maior;

  // "Animação do modelo": toca a primeira animação do ficheiro (todas juntas misturam-se)
  const primeira = ajustes.animacao === 'modelo' && animations[0] ? actions[animations[0].name] : null;
  const accao = useRef(null);
  useEffect(() => {
    if (!primeira) return undefined;
    primeira.reset().play();
    accao.current = primeira;
    return () => {
      primeira.stop();
      accao.current = null;
    };
  }, [primeira]);

  useEffect(() => { onPronto?.(url); }, [onPronto, url]);

  const tempo = useRef(0);
  useFrame((_, delta) => {
    const g = grupo.current;
    if (!g) return;
    const fixo = relogio.current.fixo;
    tempo.current += delta;
    const t = fixo ?? tempo.current;
    const a = accao.current;
    if (a && fixo !== null) {
      // A gravar: a animação do ficheiro vai para o instante exato da imagem
      a.time = (t * ajustes.velocidade) % (a.getClip().duration || 1);
      mixer.update(0);
    } else if (a) {
      a.timeScale = ajustes.velocidade;
    }
    const m = transformar(t, { animacao: ajustes.animacao, escala: ajustes.escala * normal, velocidade: ajustes.velocidade });
    g.position.set(m.posicao[0] + ajustes.posicaoX, m.posicao[1] + ajustes.posicaoY, m.posicao[2]);
    g.scale.setScalar(m.escala);
    g.rotation.y = m.rotacaoY;
  });

  const graus = THREE.MathUtils.degToRad;
  return (
    <group ref={grupo} position={[0, 0, Z_FIM]}>
      {/* A orientação guardada com o modelo (há ficheiros que vêm deitados) */}
      <group rotation={[graus(ajustes.rotacaoX), graus(ajustes.rotacaoY), graus(ajustes.rotacaoZ)]}>
        <group position={[-centro.x, -centro.y, -centro.z]}>
          <primitive object={copia} />
        </group>
      </group>
    </group>
  );
}

/**
 * fundo:   { cor, imagem?: HTMLImageElement, video?: HTMLVideoElement }
 * ajustes: { animacao, velocidade, escala, rotacaoX/Y/Z, posicaoX/Y }
 * relogio: ref com { fixo }: o instante a desenhar ao gravar; null na pré-visualização
 * onCriada(get): recebe o acesso ao estado do canvas (para gravar)
 */
export default function Cena({ url, fundo, ajustes, relogio, onCriada, onPronto, onErro }) {
  return (
    <Canvas
      camera={{ position: [0, ALTURA_CAMARA, 0], fov: FOV, near: 0.1, far: 200 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      dpr={[1, 2]}
      onCreated={estado => onCriada?.(estado.get)}
    >
      <Camara />
      <Fundo cor={fundo.cor} imagem={fundo.imagem} video={fundo.video} />
      <LuzEstudio />
      {url && (
        <LimiteErro key={url} onErro={() => onErro?.(url)}>
          <Suspense fallback={null}>
            <Modelo url={url} ajustes={ajustes} relogio={relogio} onPronto={onPronto} />
          </Suspense>
        </LimiteErro>
      )}
    </Canvas>
  );
}
