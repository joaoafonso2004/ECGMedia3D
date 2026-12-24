/**
 * O modelo preparado para um estúdio (src/lib/estudios/modelo.js): as normais em falta, a animação
 * do ficheiro no instante certo e o espaço que o modelo ocupa enquanto mexe.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { animarModelo, caixaDoModelo, completarNormais } from '../src/lib/estudios/modelo.js';
import { CENA_INICIAL, clipeDoEstudio, normalizarCena, normalizarEstudio, novoObjeto } from '../src/lib/cenaVideo.js';
import { comCenaPronta } from '../src/lib/cenasProntas.js';

const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

/** Um cubo de lado 1 que em 2 segundos sobe 4 unidades */
function cuboQueSobe() {
  const obj = new THREE.Group();
  const cubo = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  cubo.name = 'cubo';
  obj.add(cubo);
  const clipe = new THREE.AnimationClip('Subir', 2, [new THREE.VectorKeyframeTrack('cubo.position', [0, 2], [0, 0, 0, 0, 4, 0])]);
  return { obj, cubo, clipe };
}

describe('completarNormais', () => {
  it('calcula as que faltam e não mexe nas que vêm no ficheiro', () => {
    const sem = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    sem.geometry.deleteAttribute('normal');
    const com = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    const antes = com.geometry.attributes.normal;
    completarNormais(new THREE.Group().add(sem, com));
    assert.deepEqual([...sem.geometry.attributes.normal.array.slice(0, 3)], [0, 0, 1]);
    assert.equal(com.geometry.attributes.normal, antes);
  });
});

describe('animarModelo', () => {
  it('põe o modelo no instante pedido, para a frente e para trás, e repete a animação', () => {
    const { obj, cubo, clipe } = cuboQueSobe();
    const animacao = animarModelo(obj, clipe);
    for (const [segundos, y] of [[1, 2], [0.5, 1], [3, 2], [0, 0]]) {
      animacao.irPara(segundos);
      perto(cubo.position.y, y);
    }
  });

  it('sem animação (ou com uma vazia) o modelo fica parado', () => {
    const { obj } = cuboQueSobe();
    assert.equal(animarModelo(obj, undefined), null);
    assert.equal(animarModelo(obj, new THREE.AnimationClip('Vazia', 0, [])), null);
  });
});

describe('caixaDoModelo', () => {
  it('parado, é a caixa do modelo', () => {
    const { max, min } = caixaDoModelo(cuboQueSobe().obj);
    perto(min.y, -0.5);
    perto(max.y, 0.5);
  });

  it('com animação, conta com todo o movimento e volta ao início', () => {
    const { obj, cubo, clipe } = cuboQueSobe();
    const { max, min } = caixaDoModelo(obj, animarModelo(obj, clipe));
    perto(min.y, -0.5);
    assert.ok(max.y > 4, `o topo do movimento ficou de fora: ${max.y}`);
    perto(cubo.position.y, 0);
  });
});

describe('a animação escolhida num estúdio', () => {
  const modelo = (clipe = -1) => ({ ...novoObjeto({ tipo: 'modelo', fonte: { origem: 'biblioteca', id: 1 } }), clipe });

  it('sem escolha, toca a primeira ou a que o modelo já tocava na cena livre', () => {
    const de = clipe => {
      const cena = comCenaPronta({ ...CENA_INICIAL, objetos: [modelo(clipe)] }, 'claro');
      return clipeDoEstudio(cena.estudio, cena.objetos[0]);
    };
    assert.equal(de(-1), 0);
    assert.equal(de(2), 2);
  });

  it('a escolha guarda-se com a cena, passa para outro estúdio e pode ser nenhuma', () => {
    for (const clipe of [-1, 1]) {
      const pronta = comCenaPronta({ ...CENA_INICIAL, objetos: [modelo()] }, 'claro');
      const cena = { ...pronta, estudio: normalizarEstudio({ ...pronta.estudio, clipe }) };
      const aberta = comCenaPronta(normalizarCena(JSON.parse(JSON.stringify(cena))), 'foco');
      assert.equal(clipeDoEstudio(aberta.estudio, aberta.objetos[0]), clipe);
    }
  });

  it('ignora o que não é um número de animação', () => {
    for (const clipe of [undefined, null, 'andar', {}]) assert.equal('clipe' in normalizarEstudio({ id: 'claro', clipe }), false);
  });
});
