/*
 * O modelo da pessoa, preparado para um estúdio: as normais que faltem no ficheiro e a animação
 * (ou animações) que ele traga. Testes em tests/modelo_estudio.test.mjs.
 */

import * as THREE from 'three';
import { animacoesEm, clipesUsados } from '../sequenciaAnimacao.js';

/** Quantos instantes de cada animação se medem para saber o espaço que o modelo ocupa */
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

/**
 * Põe `obj` no instante pedido do vídeo: começa com a animação número `clipe` do ficheiro e passa às
 * `seguintes` (lib/sequenciaAnimacao.js). Devolve null se nenhuma delas existir no ficheiro.
 */
export function animarModelo(obj, animacoes, clipe, seguintes = []) {
  const usados = clipesUsados(clipe, seguintes).filter(c => animacoes[c]?.duration > 0);
  if (!usados.length) return null;
  const mixer = new THREE.AnimationMixer(obj);
  const acoes = new Map(usados.map(c => [c, mixer.clipAction(animacoes[c]).play()]));
  let sequencia = { clipe, seguintes };

  /** Cada animação repete-se, à velocidade do ficheiro. O peso que faltar para 1 é a pose de origem */
  function mostrar(lista) {
    for (const acao of acoes.values()) acao.setEffectiveWeight(0);
    for (const { clipe: c, tempo, peso } of lista) {
      const acao = acoes.get(c);
      if (!acao) continue;
      acao.time = tempo % acao.getClip().duration;
      acao.setEffectiveWeight(peso);
    }
    mixer.update(0);
  }
  // A esfera que diz se uma malha está à vista é a da pose de origem: com ossos, deixava de servir
  obj.traverse(o => { if (o.isSkinnedMesh) o.frustumCulled = false; });
  return {
    irPara(segundos) { mostrar(animacoesEm(sequencia.clipe, sequencia.seguintes, segundos)); },
    /** Troca a ordem ou os instantes das animações com que foi criado */
    mudar(nova) { sequencia = nova; },
    /** Passa por `n` instantes de cada animação, uma de cada vez, e volta ao início */
    percorrer(n, ver) {
      for (const [c, acao] of acoes) {
        for (let i = 0; i < n; i++) {
          mostrar([{ clipe: c, tempo: acao.getClip().duration * i / n, peso: 1 }]);
          ver();
        }
      }
      // Se alguma parte for sem animação, também conta a pose de origem
      if ([sequencia.clipe, ...sequencia.seguintes.map(s => s.clipe)].includes(-1)) {
        mostrar([]);
        ver();
      }
      this.irPara(0);
    },
    /** Só a primeira animação usada: a luz do modelo mede-se sempre com ela, seja qual for a ordem */
    irParaBase(segundos) { mostrar([{ clipe: usados[0], tempo: segundos, peso: 1 }]); },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(obj);
    },
  };
}

/** A caixa do modelo. Com animações, a que serve para todos os instantes: nem sai do quadro nem entra no chão */
export function caixaDoModelo(raiz, animacao = null) {
  const caixa = new THREE.Box3();
  const juntar = () => {
    raiz.updateMatrixWorld(true);
    caixa.expandByObject(raiz, true);
  };
  if (animacao) animacao.percorrer(INSTANTES_MEDIDOS, juntar);
  else juntar();
  return caixa;
}
