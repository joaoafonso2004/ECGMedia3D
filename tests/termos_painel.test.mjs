/**
 * Testes da página Termos do painel (src/lib/termosDoPainel.js): de onde
 * vem cada termo (próprio, do tipo, da predefinição ou o original), o que
 * se herda, e o que se grava ao guardar.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  chavesEditaveis, erroDoTermo, linhasParaGuardar, origemDoTermo, termoDe, termosAtuais, termosHerdados,
} from '../src/lib/termosDoPainel.js';
import { CHAVES } from '../src/lib/terminologia.js';
import { tradutor } from './mensagens.mjs';

const validar = tradutor('painel.validar');

const entidade = { id_entidade: 7, tipo: 'hospital' };
const linha = (alvo, chave, singular, plural, genero = 'm') => ({ idioma: 'pt', chave, singular, plural, genero, tipo_entidade: null, id_entidade: null, ...alvo });
const linhas = [
  linha({}, 'programa', 'Área', 'Áreas', 'f'),                                   // predefinição
  linha({ tipo_entidade: 'hospital' }, 'modulo', 'Serviço', 'Serviços'),         // do tipo
  linha({ tipo_entidade: 'hospital' }, 'funcao.diretor', 'Diretor clínico', 'Diretores clínicos'),
  linha({ id_entidade: 7 }, 'modulo', 'Unidade', 'Unidades', 'f'),               // da entidade
  linha({ id_entidade: 8 }, 'projeto', 'Caso', 'Casos'),                         // de outra entidade
];
const ctx = { alvo: 'entidade', entidade, idioma: 'pt' };

describe('De onde vem cada termo', () => {
  it('próprio, do tipo, da predefinição ou o original', () => {
    assert.equal(origemDoTermo(linhas, 'modulo', ctx), 'proprio');
    assert.equal(origemDoTermo(linhas, 'funcao.diretor', ctx), 'tipo');
    assert.equal(origemDoTermo(linhas, 'programa', ctx), 'predefinicao');
    assert.equal(origemDoTermo(linhas, 'projeto', ctx), 'incorporado');
  });

  it('na predefinição só conta a linha sem tipo nem entidade', () => {
    const pre = { alvo: 'predefinicao', entidade, idioma: 'pt' };
    assert.equal(origemDoTermo(linhas, 'programa', pre), 'proprio');
    assert.equal(origemDoTermo(linhas, 'modulo', pre), 'incorporado');
  });

  it('o termo de outra entidade não conta', () => {
    assert.equal(termosAtuais(linhas, ctx).projeto.singular, 'Projeto');
  });
});

describe('Herdar e repor', () => {
  it('o próprio fica por cima do tipo; sem ele, herda-se o do tipo', () => {
    assert.equal(termosAtuais(linhas, ctx).modulo.singular, 'Unidade');
    assert.equal(termosHerdados(linhas, ctx).modulo.singular, 'Serviço');
  });

  it('a predefinição herda os termos originais', () => {
    const pre = { alvo: 'predefinicao', entidade, idioma: 'pt' };
    assert.equal(termosAtuais(linhas, pre).programa.singular, 'Área');
    assert.equal(termosHerdados(linhas, pre).programa.singular, 'Programa');
  });
});

describe('As chaves da página', () => {
  it('numa entidade entram os nomes das funções do tipo; na predefinição não', () => {
    const funcoes = [{ slug: 'diretor' }, { slug: 'aluno' }];
    assert.deepEqual(chavesEditaveis(funcoes, 'entidade'), [...CHAVES, 'funcao.diretor', 'funcao.aluno']);
    assert.deepEqual(chavesEditaveis(funcoes, 'predefinicao'), CHAVES);
  });

  it('uma função sem termo mostra o slug', () => {
    assert.equal(termoDe({}, 'funcao.chefe_de_equipa').singular, 'Chefe de equipa');
  });
});

describe('Guardar', () => {
  const atuais = termosAtuais(linhas, ctx);

  it('só grava o que mudou, na entidade', () => {
    const edicoes = {
      modulo: { singular: 'Unidade', plural: 'Unidades', genero: 'f' },           // igual: não grava
      projeto: { singular: ' Caso clínico ', plural: 'Casos clínicos', genero: 'm' },
    };
    assert.deepEqual(linhasParaGuardar(edicoes, atuais, { alvo: 'entidade', idEntidade: 7, idioma: 'pt' }), [{
      tipo_entidade: null, id_entidade: 7, idioma: 'pt', chave: 'projeto',
      singular: 'Caso clínico', plural: 'Casos clínicos', genero: 'm',
    }]);
  });

  it('na predefinição grava sem entidade', () => {
    const [l] = linhasParaGuardar({ grupo1: { singular: 'Piso', plural: 'Pisos', genero: 'm' } }, atuais, { alvo: 'predefinicao', idioma: 'en' });
    assert.equal(l.id_entidade, null);
    assert.equal(l.idioma, 'en');
  });

  it('singular e plural obrigatórios', () => {
    assert.match(erroDoTermo({ singular: 'Piso', plural: ' ' }, validar), /singular e o plural/);
    assert.equal(erroDoTermo({ singular: 'Piso', plural: 'Pisos' }, validar), '');
  });
});
