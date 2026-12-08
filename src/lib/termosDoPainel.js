/**
 * Os termos que se mudam na página Termos do painel: os de uma entidade
 * (só para ela) ou, pelo administrador da plataforma, a predefinição
 * (para todas as que não têm termo próprio nem do tipo).
 *
 * Um termo sem linha própria herda: entidade → tipo → predefinição →
 * valor incorporado (PADRAO). Guardar cria ou muda a linha própria;
 * repor apaga-a e o termo volta a herdar.
 */

import { CHAVES, maiuscula, resolverTermos } from './terminologia.js';

/** O que cada chave quer dizer, para quem muda os termos */
export const NOMES_DAS_CHAVES = {
  entidade:      { nome: 'Entidade',                ajuda: 'A organização (escola, hospital, empresa…)' },
  programa:      { nome: 'Programa',                ajuda: 'O 1.º nível dentro da entidade (curso, departamento…)' },
  modulo:        { nome: 'Módulo',                  ajuda: 'O 2.º nível (disciplina, serviço, equipa…)' },
  projeto:       { nome: 'Projeto',                 ajuda: 'O que se mostra dentro de cada módulo' },
  trabalho:      { nome: 'Trabalho',                ajuda: 'O que os membros enviam para aprovação' },
  biblioteca:    { nome: 'Biblioteca',              ajuda: 'A página com os trabalhos aprovados' },
  grupo1:        { nome: 'Agrupamento 1',           ajuda: 'Arruma os módulos (ano, piso…)' },
  grupo2:        { nome: 'Agrupamento 2',           ajuda: 'Dentro do 1.º (semestre, sala…)' },
  identificador: { nome: 'Número de identificação', ajuda: 'O número de cada membro na entidade' },
};

/** As chaves desta página: as fixas e, numa entidade, os nomes das funções do tipo */
export function chavesEditaveis(funcoesDoTipo = [], alvo = 'entidade') {
  const funcoes = alvo === 'entidade' ? funcoesDoTipo.map(f => `funcao.${f.slug}`) : [];
  return [...CHAVES, ...funcoes];
}

const doAlvo = (l, alvo, idEntidade) => (alvo === 'entidade'
  ? l.id_entidade != null && Number(l.id_entidade) === Number(idEntidade)
  : l.id_entidade == null && !l.tipo_entidade);

/** Os termos que valem se não houver linhas próprias do alvo (o que se herda) */
export function termosHerdados(linhas = [], { alvo = 'entidade', entidade = null, idioma = 'pt' } = {}) {
  const idEntidade = entidade?.id_entidade ?? null;
  const resto = linhas.filter(l => !doAlvo(l, alvo, idEntidade));
  return resolverTermos(resto, alvo === 'entidade' ? entidade : null, idioma);
}

/** Os termos que valem agora para o alvo (os próprios por cima dos herdados) */
export function termosAtuais(linhas = [], { alvo = 'entidade', entidade = null, idioma = 'pt' } = {}) {
  return resolverTermos(linhas, alvo === 'entidade' ? entidade : null, idioma);
}

/** De onde vem o termo desta chave: 'proprio', 'tipo', 'predefinicao' ou 'incorporado' */
export function origemDoTermo(linhas = [], chave, { alvo = 'entidade', entidade = null, idioma = 'pt' } = {}) {
  const idEntidade = entidade?.id_entidade ?? null;
  const tipo = entidade?.tipo ? String(entidade.tipo).trim().toLowerCase() : null;
  const desta = linhas.filter(l => (l.idioma ?? 'pt') === idioma && l.chave === chave);
  if (desta.some(l => doAlvo(l, alvo, idEntidade))) return 'proprio';
  if (alvo === 'entidade' && tipo && desta.some(l => l.id_entidade == null && l.tipo_entidade === tipo)) return 'tipo';
  if (alvo === 'entidade' && desta.some(l => l.id_entidade == null && !l.tipo_entidade)) return 'predefinicao';
  return 'incorporado';
}

/** O termo de uma chave (um nome de função sem termo fica com o slug: "professor" → "Professor") */
export function termoDe(termos, chave) {
  if (termos[chave]) return termos[chave];
  const nome = maiuscula(chave.replace(/^funcao\./, '').replace(/_/g, ' '));
  return { singular: nome, plural: `${nome}s`, genero: 'm' };
}

/** O que falta num termo do formulário; '' se estiver bem */
export function erroDoTermo({ singular = '', plural = '' } = {}) {
  if (!singular.trim() || !plural.trim()) return 'Escreve o singular e o plural.';
  if (singular.trim().length > 60 || plural.trim().length > 60) return 'Usa no máximo 60 letras.';
  return '';
}

const igual = (a, b) => a.singular.trim() === b.singular && a.plural.trim() === b.plural && (a.genero === 'f' ? 'f' : 'm') === b.genero;

/**
 * As linhas a gravar (upsert) a partir do que se mudou no formulário:
 * só as chaves que ficaram diferentes do que vale agora.
 *   edicoes: { chave: { singular, plural, genero } }
 */
export function linhasParaGuardar(edicoes = {}, atuais = {}, { alvo = 'entidade', idEntidade = null, idioma = 'pt' } = {}) {
  return Object.entries(edicoes)
    .filter(([chave, e]) => !igual(e, termoDe(atuais, chave)))
    .map(([chave, e]) => ({
      tipo_entidade: null,
      id_entidade: alvo === 'entidade' ? Number(idEntidade) : null,
      idioma,
      chave,
      singular: e.singular.trim(),
      plural: e.plural.trim(),
      genero: e.genero === 'f' ? 'f' : 'm',
    }));
}
