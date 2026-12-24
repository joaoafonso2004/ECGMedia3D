/*
 * O modelo da pessoa, preparado para um estúdio: as normais que faltem no ficheiro e a animação
 * que ele traga. Testes em tests/modelo_estudio.test.mjs.
 */

import * as THREE from 'three';

/** Quantos instantes da animação se medem para saber o espaço que o modelo ocupa */
const INSTANTES_MEDIDOS = 12;

/**
 * Calcula as normais das malhas que não as trazem. O cartão cinzento (luz.js) e a oclusão precisam
 * delas: sem normais, um modelo de cores vivas sai muito mais escuro do que é.
 */
export function completarNormais(obj) {
  obj.traverse(o => {
    if (o.isMesh && !o.geometry.attributes.normal) o.geometry.computeVertexNormals();
  });
}

/** Põe `obj` no instante pedido da animação `clipe`. Devolve null se não houver animação */
export function animarModelo(obj, clipe) {
  if (!clipe || !(clipe.duration > 0)) return null;
  const mixer = new THREE.AnimationMixer(obj);
  mixer.clipAction(clipe).play();
  // A esfera que diz se uma malha está à vista é a da pose de origem: com ossos, deixava de servir
  obj.traverse(o => { if (o.isSkinnedMesh) o.frustumCulled = false; });
  return {
    duracao: clipe.duration,
    /** A animação repete-se até ao fim do vídeo, à velocidade do ficheiro */
    irPara(segundos) { mixer.setTime(segundos); },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(obj);
    },
  };
}

/** A caixa do modelo. Com animação, a que serve para todos os instantes: nem sai do quadro nem entra no chão */
export function caixaDoModelo(raiz, animacao = null) {
  const caixa = new THREE.Box3();
  const juntar = () => {
    raiz.updateMatrixWorld(true);
    caixa.expandByObject(raiz, true);
  };
  if (animacao) {
    for (let i = 0; i < INSTANTES_MEDIDOS; i++) {
      animacao.irPara(animacao.duracao * i / INSTANTES_MEDIDOS);
      juntar();
    }
    animacao.irPara(0);
  } else {
    juntar();
  }
  return caixa;
}
