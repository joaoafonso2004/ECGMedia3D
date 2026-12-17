import { it } from 'node:test';
import assert from 'node:assert/strict';
import { CENA_INICIAL, novoObjeto, pontosDoEstudio } from '../src/lib/cenaVideo.js';
import { comCenaPronta } from '../src/lib/cenasProntas.js';
import { prepararTransformacao, transformarCena } from '../src/components/criador-video/atalhos.js';

const objeto = novoObjeto({ tipo: 'modelo', fonte: { origem: 'biblioteca', id: 7 } });
const base = { ...CENA_INICIAL, objetos: [objeto] };

it('roda só no eixo escolhido e deixa a cena original intacta enquanto se transforma', () => {
  const gesto = prepararTransformacao(base, objeto.id, 'rodar', 0, null, 300);
  assert.equal(transformarCena(base, gesto), base);
  const previa = transformarCena(base, { ...gesto, eixo: 'z', dx: 50 });
  assert.equal(previa.objetos[0].rz, 30);
  assert.equal(previa.objetos[0].ry, 0);
  assert.equal(base.objetos[0].rz, 0);
});

it('em estúdio, o atalho de escala acrescenta um ponto sem trocar a câmara nem o modelo original', () => {
  const cena = comCenaPronta(base, 'claro');
  const gesto = prepararTransformacao(cena, objeto.id, 'tamanho', 2, null, 300);
  const previa = transformarCena(cena, { ...gesto, dx: 24 });
  assert.equal(previa.camara, cena.camara);
  assert.equal(previa.objetos, cena.objetos);
  assert.equal(pontosDoEstudio(previa, objeto.id)[0].escala, 100);
  assert.equal(pontosDoEstudio(previa, objeto.id)[1].t, 0.4);
  assert.ok(pontosDoEstudio(previa, objeto.id)[1].escala > 110);
});
