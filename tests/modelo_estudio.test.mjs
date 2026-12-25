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
import { PASSAGEM } from '../src/lib/sequenciaAnimacao.js';
import { CENA_INICIAL, clipeDoEstudio, normalizarCena, normalizarEstudio, normalizarObjeto, novoObjeto, seguintesDoEstudio } from '../src/lib/cenaVideo.js';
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
    const animacao = animarModelo(obj, [clipe], 0);
    for (const [segundos, y] of [[1, 2], [0.5, 1], [3, 2], [0, 0]]) {
      animacao.irPara(segundos);
      perto(cubo.position.y, y);
    }
  });

  it('sem animação (ou com uma vazia) o modelo fica parado', () => {
    const { obj } = cuboQueSobe();
    assert.equal(animarModelo(obj, [], 0), null);
    assert.equal(animarModelo(obj, [new THREE.AnimationClip('Vazia', 0, [])], 0), null);
  });

  it('passa de uma animação para outra, com uma passagem suave e igual por qualquer ordem', () => {
    const { obj, cubo, clipe } = cuboQueSobe();
    const lado = new THREE.AnimationClip('Lado', 1, [new THREE.VectorKeyframeTrack('cubo.position', [0, 1], [10, 0, 0, 10, 0, 0])]);
    const animacao = animarModelo(obj, [clipe, lado], 0, [{ t: 2.5, clipe: 1 }, { t: 5, clipe: -1 }]);
    const em = t => { animacao.irPara(t); return cubo.position.toArray(); };
    perto(em(1)[1], 2);                       // a subir
    perto(em(2.5 + PASSAGEM)[0], 10);         // já só a segunda
    const meio = em(2.5 + PASSAGEM / 2);      // metade de cada uma
    perto(meio[0], 5);
    perto(meio[1], 0.7);
    perto(em(5 + PASSAGEM)[0], 0);            // sem animação: a pose de origem
    assert.deepEqual(em(2.5 + PASSAGEM / 2), meio); // para trás, dá o mesmo
    animacao.mudar({ clipe: 1, seguintes: [] });
    perto(em(0)[0], 10);
  });

  it('o espaço conta com todas as animações do vídeo', () => {
    const { obj, clipe } = cuboQueSobe();
    const lado = new THREE.AnimationClip('Lado', 1, [new THREE.VectorKeyframeTrack('cubo.position', [0, 1], [10, 0, 0, 10, 0, 0])]);
    const { max, min } = caixaDoModelo(obj, animarModelo(obj, [clipe, lado], 0, [{ t: 1, clipe: 1 }]));
    perto(max.x, 10.5);
    perto(min.x, -0.5);
    assert.ok(max.y > 4);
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
    const { max, min } = caixaDoModelo(obj, animarModelo(obj, [clipe], 0));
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

  it('as animações seguintes guardam-se com a cena e passam da cena livre para o estúdio', () => {
    const seguintes = [{ t: 2, clipe: 2 }, { t: 3.5, clipe: 0 }];
    const objeto = normalizarObjeto({ clipe: 1, seguintes }, modelo());
    const cena = comCenaPronta(normalizarCena(JSON.parse(JSON.stringify({ ...CENA_INICIAL, objetos: [objeto] }))), 'claro');
    assert.deepEqual(seguintesDoEstudio(cena.estudio, cena.objetos[0]), seguintes);
    // Com escolha feita no estúdio, valem as dele
    const outro = normalizarEstudio({ ...cena.estudio, clipe: 0 });
    assert.deepEqual(seguintesDoEstudio(outro, cena.objetos[0]), []);
    assert.equal('seguintes' in normalizarObjeto({ seguintes: [] }, objeto), false);
    assert.equal(seguintesDoEstudio({ id: 'claro' }, modelo()).length, 0);
  });

  it('ignora o que não é um número de animação', () => {
    for (const clipe of [undefined, null, 'andar', {}]) assert.equal('clipe' in normalizarEstudio({ id: 'claro', clipe }), false);
  });
});
