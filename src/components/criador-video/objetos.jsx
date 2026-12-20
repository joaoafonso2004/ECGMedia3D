'use client';

/**
 * Os objetos da cena do criador de vídeo: modelos 3D, textos em 3D e formas.
 * Todos ficam do mesmo tamanho no tamanho 1, podem mudar de material e
 * abrir-se em peças, e são postos no sítio de cada instante por
 * lib/cenaVideo.js.
 */

import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { FontLoader, SkeletonUtils, TextGeometry } from 'three-stdlib';
import { ALTURA_CENA, estadoDoObjeto, separaPecas, tamanhoDoModelo } from '@/lib/cenaVideo';
import { abrirMaterial, atualizarMaterial, criarMaterial, dividirEmPecas } from './materiais';
import { CAMADA_AJUDAS, instanteDo } from './relogio';

const graus = THREE.MathUtils.degToRad;

/** Um ficheiro que não abre não deita a página abaixo */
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

/* ─── O que se vê dentro de cada objeto ────────────────────────── */

const malhasDe = raiz => {
  const malhas = [];
  raiz.traverse(m => { if (m.isMesh) malhas.push(m); });
  return malhas;
};

/**
 * As medidas do conteúdo, para o centrar (ou pousar) e pôr do tamanho certo.
 * Mede-o fora da cena: lá dentro, as medidas viriam com o tamanho que a
 * animação lhe dá nesse instante.
 */
function medir(raiz) {
  const pai = raiz.parent;
  raiz.parent = null;
  const caixa = new THREE.Box3().setFromObject(raiz);
  raiz.parent = pai;
  const tamanho = caixa.getSize(new THREE.Vector3());
  return { caixa, tamanho, centro: caixa.getCenter(new THREE.Vector3()), maior: Math.max(tamanho.x, tamanho.y, tamanho.z) || 1 };
}

/**
 * Põe uma árvore do three.js na cena: com o material escolhido, centrada e
 * do tamanho `lado`. `registar` entrega os materiais ao Objeto, que lhes muda
 * a opacidade e a abertura das peças em cada imagem.
 */
function Conteudo({ raiz, original, lado, objeto, selecionado, registar, relogio }) {
  const abre = separaPecas(objeto);
  const { tipo, aspeto: { material, cor } } = objeto;
  const medidas = useMemo(() => medir(raiz), [raiz]);

  useLayoutEffect(() => {
    const malhas = malhasDe(raiz);
    const antes = malhas.map(m => [m.geometry, m.material]);
    const pecas = abre ? dividirEmPecas(original) : null;
    const novos = [];
    malhas.forEach((m, i) => {
      const trocar = deAntes => {
        const novo = criarMaterial(material, cor, tipo === 'modelo' ? deAntes : null);
        if (pecas) abrirMaterial(novo);
        novos.push(novo);
        return novo;
      };
      m.material = Array.isArray(m.material) ? m.material.map(trocar) : trocar(m.material);
      if (pecas) m.geometry = pecas[i];
    });
    registar(novos);
    return () => {
      registar([]);
      novos.forEach(n => n.dispose());
      malhas.forEach((m, i) => { [m.geometry, m.material] = antes[i]; });
    };
  }, [raiz, original, tipo, material, cor, abre, registar]);

  const { caixa, tamanho, centro, maior } = medidas;
  return (
    <group scale={lado / maior}>
      <group position={[-centro.x, objeto.assente ? -caixa.min.y : -centro.y, -centro.z]}>
        <primitive object={raiz} />
        {selecionado && <Contorno tamanho={tamanho} centro={centro} relogio={relogio} />}
      </group>
    </group>
  );
}

/** A caixa à volta do objeto escolhido: só com a pré-visualização parada, e nunca no vídeo */
function Contorno({ tamanho, centro, relogio }) {
  const linhas = useRef(null);
  const arestas = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(tamanho.x, tamanho.y, tamanho.z)), [tamanho]);
  useEffect(() => () => arestas.dispose(), [arestas]);
  useFrame(() => {
    const { fixo, aTocar } = relogio.current;
    if (linhas.current) linhas.current.visible = fixo === null && !aTocar;
  });
  return (
    <lineSegments ref={linhas} geometry={arestas} position={centro} raycast={() => null} renderOrder={10}
      onUpdate={l => l.layers.set(CAMADA_AJUDAS)}>
      <lineBasicMaterial color="#2a8f9b" depthTest={false} transparent toneMapped={false} />
    </lineSegments>
  );
}

function Modelo({ modelo, aspeto, onPronto, ...resto }) {
  const { objeto, relogio } = resto;
  const { scene: original, animations } = useGLTF(modelo.url);
  const [rx, ry, rz] = modelo.rotacao;
  // A orientação guardada com o modelo (há ficheiros que vêm deitados) conta para as medidas
  const raiz = useMemo(() => {
    const g = new THREE.Group();
    g.rotation.set(graus(rx), graus(ry), graus(rz));
    g.add(SkeletonUtils.clone(original));
    return g;
  }, [original, rx, ry, rz]);

  useEffect(() => {
    onPronto?.(modelo.url, animations.map(a => a.name || '')); // sem nome, o painel mostra «Animação 1»…
  }, [onPronto, modelo.url, animations]);

  // A animação que vem no ficheiro, sempre no instante certo do vídeo
  const clipe = animations[objeto.clipe] ?? null;
  const mixer = useRef(null);
  useEffect(() => {
    if (!clipe) return undefined;
    const m = new THREE.AnimationMixer(raiz);
    m.clipAction(clipe).play();
    mixer.current = m;
    return () => {
      mixer.current = null;
      m.stopAllAction();
      m.uncacheRoot(raiz);
    };
  }, [raiz, clipe]);
  useFrame(() => { mixer.current?.setTime(instanteDo(relogio)); }, -1);

  return <Conteudo raiz={raiz} original={original} lado={tamanhoDoModelo(aspeto)} {...resto} />;
}

const FICHEIRO_DA_LETRA = { simples: '/letras/simples.json', classica: '/letras/classica.json' };

function Texto({ aspeto, ...resto }) {
  const { texto, letra, grossura } = resto.objeto;
  const tipoDeLetra = useLoader(FontLoader, FICHEIRO_DA_LETRA[letra]);
  const raiz = useMemo(() => new THREE.Mesh(new TextGeometry(texto, {
    font: tipoDeLetra, size: 1, height: grossura, curveSegments: 6,
    bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 3,
  })), [texto, tipoDeLetra, grossura]);
  useEffect(() => () => raiz.geometry.dispose(), [raiz]);

  // As letras têm sempre a mesma altura, a não ser que o texto não coubesse na largura
  const lado = useMemo(() => {
    const { maior } = medir(raiz);
    const minimo = Math.min(1, aspeto);
    return Math.min(maior * 1.15 * minimo, ALTURA_CENA * aspeto * 0.86);
  }, [raiz, aspeto]);
  return <Conteudo raiz={raiz} original={raiz} lado={lado} {...resto} />;
}

const GEOMETRIAS = {
  cubo: () => new THREE.BoxGeometry(1, 1, 1, 5, 5, 5),
  esfera: () => new THREE.SphereGeometry(0.5, 48, 32),
  cilindro: () => new THREE.CylinderGeometry(0.35, 0.35, 1, 48, 6),
  cone: () => new THREE.ConeGeometry(0.45, 1, 48, 6),
  anel: () => new THREE.TorusGeometry(0.38, 0.12, 24, 72),
  cristal: () => new THREE.OctahedronGeometry(0.5),
  podio: () => new THREE.CylinderGeometry(0.5, 0.5, 0.14, 72),
};

function Forma({ aspeto, ...resto }) {
  const { forma } = resto.objeto;
  const raiz = useMemo(() => new THREE.Mesh(GEOMETRIAS[forma]()), [forma]);
  useEffect(() => () => raiz.geometry.dispose(), [raiz]);
  return <Conteudo raiz={raiz} original={raiz} lado={tamanhoDoModelo(aspeto)} {...resto} />;
}

/* ─── Um objeto da cena ────────────────────────────────────────── */

export function Objeto({ objeto, modelo, relogio, duracao, ciclo, som, selecionado, onAgarrar, onPronto, onErro }) {
  const grupo = useRef(null);
  const aspeto = useThree(s => s.size.width / s.size.height);
  const materiais = useRef([]);
  const registar = useCallback(lista => { materiais.current = lista; }, []);

  useFrame(() => {
    const g = grupo.current;
    if (!g) return;
    const v = estadoDoObjeto(objeto, instanteDo(relogio), { duracao, ciclo, som });
    g.visible = v.visivel && v.opacidade > 0.002 && v.escala > 0.0005;
    g.position.set(v.x, v.y, v.z);
    g.rotation.set(graus(v.rx), graus(v.ry), graus(v.rz));
    g.scale.setScalar(Math.max(v.escala, 0.0005));
    materiais.current.forEach(m => atualizarMaterial(m, v));
  }, -1);

  // Para o objeto andar com o rato: quantas unidades vale um píxel à distância a que ele está
  function agarrar(e) {
    e.stopPropagation();
    const { camera } = e;
    const frente = camera.getWorldDirection(new THREE.Vector3());
    const longe = grupo.current.getWorldPosition(new THREE.Vector3()).sub(camera.position).dot(frente);
    onAgarrar?.({
      id: objeto.id,
      direita: new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).toArray(),
      cima: new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).toArray(),
      unidades: (2 * Math.max(longe, 0.5) * Math.tan(graus(camera.fov / 2))) / (e.nativeEvent.target.clientHeight || 1),
    });
  }

  const comum = { objeto, aspeto, relogio, registar, selecionado };
  return (
    <group ref={grupo} onPointerDown={agarrar}>
      <LimiteErro onErro={() => onErro?.(modelo?.url)}>
        <Suspense fallback={null}>
          {objeto.tipo === 'modelo' && <Modelo modelo={modelo} onPronto={onPronto} {...comum} />}
          {objeto.tipo === 'texto' && <Texto {...comum} />}
          {objeto.tipo === 'forma' && <Forma {...comum} />}
        </Suspense>
      </LimiteErro>
    </group>
  );
}
