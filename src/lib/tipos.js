/**
 * Tipos de entidade e presets no editor.
 *
 * O editor trabalha sempre com o mesmo objeto, os "dados" de um tipo
 * (é o formato de presets.dados na base de dados):
 *
 *   { config:  { biblioteca, criador_video, modelos_3d, aprovacao,
 *                identificador_obrigatorio, grupo1: { ligado, formato }, grupo2: { … } },
 *     termos:  { pt: { entidade: { singular, plural, genero }, … }, en: { … } },
 *     funcoes: [ { id_funcao?, slug, ambito, nivel, permissoes, e_base,
 *                  termos: { pt: { singular, plural, genero }, en: { … } } } ] }
 *
 * Um tipo vem das tabelas (tipos_entidade, funcoes e terminologia) e um
 * preset vem de presets.dados; os dois passam a este formato para o editor
 * e voltam a ele para se gravarem (guardar_tipo e guardar_preset, na
 * migração 20261129_editor_tipos.sql). validarDados(...) tem as mesmas
 * regras da base de dados, para os erros aparecerem antes de gravar.
 */

import { CHAVES, IDIOMAS, PADRAO, resolverTermos } from './terminologia.js';
import { CHAVES_PERMISSOES } from './permissoes.js';

/** Partes do painel que cada tipo liga ou desliga (por omissão, todas ligadas). */
export const CONFIG_PADRAO = {
  biblioteca: true,
  criador_video: true,
  modelos_3d: true,
  aprovacao: true,
  identificador_obrigatorio: false,
  grupo1: { ligado: false, formato: 'ordinal' },
  grupo2: { ligado: false, formato: 'ordinal' },
};

export const AMBITOS = ['entidade', 'programa', 'modulo'];
export const FORMATOS_GRUPO = ['ordinal', 'nome_numero'];
export const MAX_TERMO = 60;

const SLUG_FUNCAO = /^[a-z0-9]+(_[a-z0-9]+)*$/;
const SLUG_TIPO = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/* ─── Slugs ────────────────────────────────────────────────────── */

function semAcentos(texto = '') {
  return String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** "Câmara Municipal" → "camara-municipal" (tipos e presets) */
export function slugTipo(nome = '') {
  return semAcentos(nome).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
    .replace(/-+$/, '');
}

/** "Diretor de serviço" → "diretor_de_servico", sem repetir um dos `existentes` */
export function slugFuncao(nome = '', existentes = []) {
  const base = semAcentos(nome).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 36)
    .replace(/_+$/, '') || 'funcao';
  let slug = base;
  for (let i = 2; existentes.includes(slug); i++) slug = `${base}_${i}`;
  return slug;
}

export const slugTipoValido = s => SLUG_TIPO.test(s ?? '');

/* ─── Configuração ─────────────────────────────────────────────── */

/** A configuração com todas as opções (as que faltam ficam com o valor por omissão). */
export function normalizarConfig(config = {}) {
  const c = config && typeof config === 'object' ? config : {};
  const grupo = g => ({
    ligado: typeof c[g]?.ligado === 'boolean' ? c[g].ligado : CONFIG_PADRAO[g].ligado,
    formato: FORMATOS_GRUPO.includes(c[g]?.formato) ? c[g].formato : CONFIG_PADRAO[g].formato,
  });
  const bool = k => (typeof c[k] === 'boolean' ? c[k] : CONFIG_PADRAO[k]);
  return {
    biblioteca: bool('biblioteca'),
    criador_video: bool('criador_video'),
    modelos_3d: bool('modelos_3d'),
    aprovacao: bool('aprovacao'),
    identificador_obrigatorio: bool('identificador_obrigatorio'),
    grupo1: grupo('grupo1'),
    grupo2: grupo('grupo2'),
  };
}

/* ─── De e para a base de dados ────────────────────────────────── */

const termoSimples = t => ({ singular: t?.singular ?? '', plural: t?.plural ?? '', genero: t?.genero === 'f' ? 'f' : 'm' });
const vazioTermo = () => ({ singular: '', plural: '', genero: 'm' });

/** Todas as chaves fixas, em PT e EN, com o valor resolvido (próprio → predefinição → código). */
function termosCompletos(proprios, linhasPredefinicao) {
  return Object.fromEntries(IDIOMAS.map(idioma => {
    const herdados = resolverTermos(linhasPredefinicao, null, idioma);
    return [idioma, Object.fromEntries(CHAVES.map(chave => [
      chave,
      termoSimples(proprios?.[idioma]?.[chave] ?? herdados[chave] ?? PADRAO[idioma][chave]),
    ]))];
  }));
}

const ordenarFuncoes = funcoes => [...funcoes].sort((a, b) => b.nivel - a.nivel || a.slug.localeCompare(b.slug));

/**
 * Dados de um tipo a partir das tabelas.
 *   tipo:    linha de tipos_entidade ({ slug, config })
 *   funcoes: linhas de funcoes deste tipo
 *   linhas:  linhas de terminologia (as da predefinição e as do tipo; as de entidades são ignoradas)
 */
export function dadosDoTipo({ tipo, funcoes = [], linhas = [] }) {
  const doTipo = linhas.filter(l => l.tipo_entidade === tipo.slug && l.id_entidade == null);
  const predefinicao = linhas.filter(l => l.tipo_entidade == null && l.id_entidade == null);

  const proprios = {};
  for (const l of doTipo) {
    if (!CHAVES.includes(l.chave)) continue;
    (proprios[l.idioma] ??= {})[l.chave] = l;
  }

  const nomeFuncao = (slug, idioma) => {
    const l = doTipo.find(x => x.chave === `funcao.${slug}` && x.idioma === idioma);
    return l ? termoSimples(l) : vazioTermo();
  };

  return {
    config: normalizarConfig(tipo.config),
    termos: termosCompletos(proprios, predefinicao),
    funcoes: ordenarFuncoes(funcoes).map(f => ({
      id_funcao: f.id_funcao,
      slug: f.slug,
      ambito: f.ambito,
      nivel: f.nivel,
      permissoes: CHAVES_PERMISSOES.filter(p => (f.permissoes ?? []).includes(p)),
      e_base: !!f.e_base,
      termos: Object.fromEntries(IDIOMAS.map(i => [i, nomeFuncao(f.slug, i)])),
    })),
  };
}

/** Dados de um preset (presets.dados), com o que faltar preenchido pela predefinição. */
export function dadosDoPreset(dados = {}, linhasPredefinicao = []) {
  return {
    config: normalizarConfig(dados.config),
    termos: termosCompletos(dados.termos, linhasPredefinicao),
    funcoes: ordenarFuncoes(dados.funcoes ?? []).map(f => ({
      slug: f.slug,
      ambito: f.ambito,
      nivel: Number(f.nivel),
      permissoes: CHAVES_PERMISSOES.filter(p => (f.permissoes ?? []).includes(p)),
      e_base: !!f.e_base,
      termos: Object.fromEntries(IDIOMAS.map(i => [i, f.termos?.[i] ? termoSimples(f.termos[i]) : vazioTermo()])),
    })),
  };
}

const limparTermo = t => ({ singular: t.singular.trim(), plural: t.plural.trim(), genero: t.genero === 'f' ? 'f' : 'm' });
const termoVazio = t => !t || (!t.singular?.trim() && !t.plural?.trim());

/**
 * Prepara os dados para gravar: tira os espaços das pontas e, em EN, os
 * nomes que ficaram por preencher (o site usa então a predefinição).
 */
export function dadosParaGuardar(dados) {
  const termos = {};
  for (const idioma of IDIOMAS) {
    const doIdioma = {};
    for (const chave of CHAVES) {
      const t = dados.termos?.[idioma]?.[chave];
      if (idioma !== 'pt' && termoVazio(t)) continue;
      doIdioma[chave] = limparTermo(t ?? vazioTermo());
    }
    if (Object.keys(doIdioma).length) termos[idioma] = doIdioma;
  }
  return {
    config: normalizarConfig(dados.config),
    termos,
    funcoes: dados.funcoes.map(f => {
      const nomes = {};
      for (const idioma of IDIOMAS) {
        const t = f.termos?.[idioma];
        if (idioma !== 'pt' && termoVazio(t)) continue;
        nomes[idioma] = limparTermo(t ?? vazioTermo());
      }
      return {
        ...(f.id_funcao != null ? { id_funcao: f.id_funcao } : {}),
        slug: f.slug,
        ambito: f.ambito,
        nivel: Number(f.nivel),
        permissoes: CHAVES_PERMISSOES.filter(p => f.permissoes.includes(p)),
        e_base: !!f.e_base,
        termos: nomes,
      };
    }),
  };
}

/* ─── Validação (as mesmas regras de validar_dados_tipo) ───────── */

/**
 * Erros que impedem gravar, cada um com o separador onde se corrige:
 * [{ onde: 'vocabulario' | 'funcoes' | 'painel', mensagem }]. Lista vazia = tudo certo.
 */
export function validarDados(dados) {
  const erros = [];
  const erro = (onde, mensagem) => erros.push({ onde, mensagem });

  const termo = (t, nome, onde) => {
    if (!t?.singular?.trim() || !t?.plural?.trim()) erro(onde, `Preenche o singular e o plural de «${nome}».`);
    else if (t.singular.trim().length > MAX_TERMO || t.plural.trim().length > MAX_TERMO) {
      erro(onde, `«${nome}» tem mais de ${MAX_TERMO} letras.`);
    }
  };

  // Vocabulário: tudo em PT; em EN, o que estiver começado tem de estar completo
  for (const chave of CHAVES) {
    termo(dados.termos?.pt?.[chave], `${NOMES_CHAVES[chave]} (PT)`, 'vocabulario');
    const en = dados.termos?.en?.[chave];
    if (!termoVazio(en)) termo(en, `${NOMES_CHAVES[chave]} (EN)`, 'vocabulario');
  }

  // Painel
  const c = dados.config ?? {};
  if (c.grupo2?.ligado && !c.grupo1?.ligado) erro('painel', 'O 2.º agrupamento só pode estar ligado com o 1.º também ligado.');

  // Funções
  const funcoes = dados.funcoes ?? [];
  if (funcoes.length === 0) erro('funcoes', 'O tipo precisa de pelo menos uma função.');
  const slugs = new Set();
  for (const f of funcoes) {
    const nome = f.termos?.pt?.singular?.trim() || f.slug || 'sem nome';
    if (!SLUG_FUNCAO.test(f.slug ?? '') || f.slug.length > 40) erro('funcoes', `A função «${nome}» tem um identificador inválido.`);
    if (slugs.has(f.slug)) erro('funcoes', `Há duas funções com o identificador «${f.slug}».`);
    slugs.add(f.slug);
    if (!AMBITOS.includes(f.ambito)) erro('funcoes', `Escolhe onde se atribui a função «${nome}».`);
    const nivel = Number(f.nivel);
    if (!Number.isInteger(nivel) || nivel < 1 || nivel > 100) {
      erro('funcoes', `O nível da função «${nome}» tem de ser um número inteiro de 1 a 100.`);
    }
    if ((f.permissoes ?? []).some(p => !CHAVES_PERMISSOES.includes(p))) erro('funcoes', `A função «${nome}» tem uma permissão que não existe.`);
    for (const idioma of IDIOMAS) {
      const t = f.termos?.[idioma];
      if (idioma !== 'pt' && termoVazio(t)) continue;
      const em = idioma === 'pt' ? '' : ` em ${idioma.toUpperCase()}`;
      if (!t?.singular?.trim()) erro('funcoes', `Falta o nome da função «${nome}»${em}.`);
      else if (!t?.plural?.trim()) erro('funcoes', `Falta o plural da função «${nome}»${em}.`);
      else if (t.singular.trim().length > MAX_TERMO || t.plural.trim().length > MAX_TERMO) {
        erro('funcoes', `O nome da função «${nome}»${em} tem mais de ${MAX_TERMO} letras.`);
      }
    }
  }
  const bases = funcoes.filter(f => f.e_base).length;
  if (funcoes.length > 0 && bases !== 1) {
    erro('funcoes', bases === 0
      ? 'Escolhe a função base (a de quem entra).'
      : 'Só pode haver uma função base.');
  }

  return erros;
}

/** Nome de cada chave do vocabulário no editor (o que é, não o termo). */
export const NOMES_CHAVES = {
  entidade: 'Entidade',
  programa: 'Programa',
  modulo: 'Módulo',
  projeto: 'Projeto',
  trabalho: 'Trabalho',
  biblioteca: 'Biblioteca',
  grupo1: '1.º agrupamento',
  grupo2: '2.º agrupamento',
  identificador: 'Número de identificação',
};

/** Termos no formato de resolverTermos(...), para as frases e o menu (com os nomes das funções). */
export function termosDosDados(dados, idioma = 'pt') {
  const termos = {};
  for (const chave of CHAVES) {
    const t = dados.termos?.[idioma]?.[chave];
    const reserva = dados.termos?.pt?.[chave] ?? PADRAO.pt[chave];
    const usar = termoVazio(t) ? reserva : t;
    termos[chave] = {
      singular: usar.singular.trim() || '…',
      plural: usar.plural.trim() || '…',
      genero: usar.genero === 'f' ? 'f' : 'm',
      idioma,
    };
  }
  for (const f of dados.funcoes ?? []) {
    const t = termoVazio(f.termos?.[idioma]) ? f.termos?.pt : f.termos[idioma];
    termos[`funcao.${f.slug}`] = {
      singular: t?.singular?.trim() || f.slug,
      plural: t?.plural?.trim() || f.slug,
      genero: t?.genero === 'f' ? 'f' : 'm',
      idioma,
    };
  }
  return termos;
}

/** Dados iguais? (para saber se há alterações por guardar) */
export function mesmosDados(a, b) {
  return JSON.stringify(dadosParaGuardar(a)) === JSON.stringify(dadosParaGuardar(b));
}

/** Uma função nova, abaixo da mais baixa que já existe. */
export function novaFuncao(dados, nome = 'Nova função') {
  const niveis = dados.funcoes.map(f => Number(f.nivel)).filter(Number.isFinite);
  const nivel = Math.max(1, Math.min(...niveis, 101) - 5);
  return {
    nova: true, // enquanto for nova, o identificador acompanha o nome (depois fica fixo)
    slug: slugFuncao(nome, dados.funcoes.map(f => f.slug)),
    ambito: 'modulo',
    nivel,
    permissoes: [],
    e_base: dados.funcoes.length === 0,
    termos: { pt: { singular: nome, plural: '', genero: 'm' }, en: vazioTermo() },
  };
}
