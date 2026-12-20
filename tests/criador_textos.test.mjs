/**
 * Os nomes das opções do criador de vídeo no ecrã. As listas de src/lib
 * guardam o nome em português (o assistente usa-o nas instruções); o ecrã
 * mostra o de messages/<idioma>.json, em criador.opcoes, ajudas, descricoes
 * e eixos. Estes testes garantem que as duas coisas não se separam: uma
 * opção nova, ou um nome mudado na lista, tem de ir também para as mensagens.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as cenaVideo from '../src/lib/cenaVideo.js';
import * as cenasProntas from '../src/lib/cenasProntas.js';
import * as criadorVideo from '../src/lib/criadorVideo.js';
import * as estilos from '../src/lib/estudios/estilos.js';
import * as movimento from '../src/lib/estudios/movimento.js';
import { FERRAMENTAS } from '../src/components/criador-video/atalhos.js';
import { MENSAGENS } from './mensagens.mjs';

// Como em components/criador-video/textos.js
const chaveDe = v => String(v).replace(/\W/g, '_');
const valorDe = o => o.valor ?? o.tipo ?? o.campo ?? o.id;

/** Cada grupo de criador.opcoes e a lista de onde vem */
const LISTAS = {
  canais: Object.entries(cenaVideo.CANAIS).map(([valor, c]) => ({ valor, ...c })),
  canaisCamara: Object.entries(cenaVideo.CANAIS_CAMARA).map(([valor, c]) => ({ valor, ...c })),
  transicoes: cenaVideo.TRANSICOES, movimentos: cenaVideo.MOVIMENTOS, movimentosCamara: cenaVideo.MOVIMENTOS_CAMARA,
  materiais: cenaVideo.MATERIAIS, formas: cenaVideo.FORMAS, letras: cenaVideo.LETRAS, luzes: cenaVideo.LUZES,
  chaos: cenaVideo.CHAOS, particulas: cenaVideo.PARTICULAS, musicas: cenaVideo.MUSICAS,
  cenas: cenasProntas.CENAS_PRONTAS, prontos: cenasProntas.MOVIMENTOS_PRONTOS, prontosCamara: cenasProntas.MOVIMENTOS_PRONTOS_CAMARA,
  formatos: criadorVideo.FORMATOS, resolucoes: criadorVideo.RESOLUCOES,
  estilos: estilos.ESTILOS, cores: estilos.CORES, fundos: estilos.FUNDOS, legendas: estilos.LEGENDAS,
  movEstudio: estilos.MOVIMENTOS, posicoes: estilos.POSICOES, transEstudio: estilos.TRANSICOES,
  trilhosCamara: movimento.TRILHOS.camara, trilhosObjeto: movimento.TRILHOS.objeto,
  predefCamara: [...movimento.PREDEFINICOES.camara, ...movimento.presetsDoEstudio('camara', 'post').filter(p => p.idDescricao)],
  predefObjeto: movimento.PREDEFINICOES.objeto,
  ferramentas: FERRAMENTAS,
};

const criador = idioma => MENSAGENS[idioma].criador;

describe('Criador de vídeo: os nomes das opções', () => {
  it('cada opção tem nome, ajuda e descrição em todos os idiomas, e o português é o mesmo da lista', () => {
    let vistas = 0;
    for (const [grupo, lista] of Object.entries(LISTAS)) {
      assert.ok(lista.length > 0, grupo);
      for (const o of lista) {
        const chave = chaveDe(valorDe(o));
        vistas++;
        for (const idioma of ['pt', 'en']) {
          const c = criador(idioma);
          const onde = `${idioma}: ${grupo}.${chave}`;
          // O preset da órbita do post tem só uma descrição à parte; o nome é o da órbita
          if (!o.idDescricao) assert.ok(c.opcoes[grupo]?.[chave], `falta o nome de ${onde}`);
          if (o.ajuda) assert.ok(c.ajudas[grupo]?.[chave], `falta a ajuda de ${onde}`);
          if (o.descricao) assert.ok(c.descricoes[grupo]?.[o.idDescricao ?? chave], `falta a descrição de ${onde}`);
        }
        const pt = criador('pt');
        if (!o.idDescricao) assert.equal(pt.opcoes[grupo][chave], o.rotulo ?? o.nome, `${grupo}.${chave}`);
        if (o.ajuda) assert.equal(pt.ajudas[grupo][chave], o.ajuda, `ajuda de ${grupo}.${chave}`);
        if (o.descricao) assert.equal(pt.descricoes[grupo][o.idDescricao ?? chave], o.descricao, `descrição de ${grupo}.${chave}`);
      }
    }
    assert.ok(vistas > 150, `só ${vistas} opções: alguma lista ficou vazia?`);
  });

  it('não há nomes nas mensagens para opções que já não existem', () => {
    for (const [grupo, nomes] of Object.entries(criador('pt').opcoes)) {
      const lista = LISTAS[grupo];
      assert.ok(lista, `criador.opcoes.${grupo} não corresponde a nenhuma lista`);
      for (const chave of Object.keys(nomes)) assert.ok(lista.some(o => chaveDe(valorDe(o)) === chave), `${grupo}.${chave} já não existe`);
    }
  });

  it('os eixos de cada movimento têm nome em todos os idiomas', () => {
    for (const m of cenaVideo.MOVIMENTOS.filter(m => m.eixos)) {
      for (const [eixo, texto] of Object.entries(m.eixos)) {
        assert.equal(criador('pt').eixos[m.tipo]?.[eixo], texto, `${m.tipo}.${eixo}`);
        assert.ok(criador('en').eixos[m.tipo]?.[eixo], `en: ${m.tipo}.${eixo}`);
      }
    }
  });

  it('os presets de movimento têm um id que serve de chave', () => {
    for (const p of [...movimento.PREDEFINICOES.camara, ...movimento.PREDEFINICOES.objeto]) assert.match(p.id, /^\w+$/, p.nome);
  });
});
