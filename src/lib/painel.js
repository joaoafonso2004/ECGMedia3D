/**
 * O painel único (/painel): o que uma pessoa é e pode numa entidade.
 *
 * Cada pessoa tem funções num âmbito (a entidade inteira, um programa ou um
 * módulo: tabela atribuicoes). Uma função dada num módulo conta para a
 * entidade desse módulo. O menu do painel mostra o que alguma das suas
 * funções nessa entidade permite (menuPainel.js), e o administrador da
 * plataforma pode tudo.
 *
 * Isto só decide o que aparece. Quem decide o que se pode mesmo fazer é a
 * base de dados (tem_permissao, nas regras RLS), que olha para o âmbito.
 */

import { CHAVES_PERMISSOES } from './permissoes.js';

const igual = (a, b) => a != null && b != null && Number(a) === Number(b);

/** De que entidade é esta atribuição (módulo → programa → entidade)? null se não se souber */
export function entidadeDe(atribuicao, { programas = [], modulos = [] } = {}) {
  if (atribuicao.id_entidade != null) return Number(atribuicao.id_entidade);
  const idPrograma = atribuicao.id_programa
    ?? modulos.find(m => igual(m.id_modulo, atribuicao.id_modulo))?.id_programa;
  const programa = programas.find(p => igual(p.id_programa, idPrograma));
  return programa ? Number(programa.id_entidade) : null;
}

/** As entidades onde a pessoa está (pelas funções ou por ser membro), sem repetir */
export function idsDasEntidades({ atribuicoes = [], membros = [], programas = [], modulos = [] }) {
  const ids = [
    ...membros.map(m => Number(m.id_entidade)),
    ...atribuicoes.map(a => entidadeDe(a, { programas, modulos })),
  ].filter(id => id != null && !Number.isNaN(id));
  return [...new Set(ids)];
}

/**
 * O papel da pessoa numa entidade:
 *   permissoes:  as permissões que tem (a soma das suas funções lá; todas, se for superadmin)
 *   atribuicoes: as suas funções lá, da mais alta para a mais baixa, cada uma com a linha da função
 * verComo: (só superadmin) mostra o painel como uma função do tipo o mostraria.
 */
export function papelNaEntidade({
  idEntidade, atribuicoes = [], funcoes = [], programas = [], modulos = [], superadmin = false, verComo = null,
}) {
  const minhas = atribuicoes
    .filter(a => igual(entidadeDe(a, { programas, modulos }), idEntidade))
    .map(a => ({ ...a, funcao: funcoes.find(f => igual(f.id_funcao, a.id_funcao)) }))
    .filter(a => a.funcao)
    .sort((x, y) => y.funcao.nivel - x.funcao.nivel);

  let permissoes;
  if (superadmin && verComo) permissoes = CHAVES_PERMISSOES.filter(p => (verComo.permissoes ?? []).includes(p));
  else if (superadmin) permissoes = [...CHAVES_PERMISSOES];
  else permissoes = CHAVES_PERMISSOES.filter(p => minhas.some(a => (a.funcao.permissoes ?? []).includes(p)));

  return { permissoes, atribuicoes: minhas };
}

/**
 * Os módulos (da entidade) onde a pessoa tem esta permissão: os das funções
 * dadas no módulo, todos os do programa se a função for do programa, e todos
 * se for da entidade (ou se for superadmin). É o mesmo que tem_permissao(...)
 * decide na base de dados, para o painel mostrar só o que a pessoa pode tratar.
 *   papel:   o resultado de papelNaEntidade (atribuicoes com a função)
 *   modulos: os módulos da entidade ({ id_modulo, id_programa })
 */
export function modulosOndePode(permissao, papel, modulos = [], superadmin = false) {
  if (superadmin) return modulos.map(m => m.id_modulo);
  const com = (papel?.atribuicoes ?? []).filter(a => (a.funcao?.permissoes ?? []).includes(permissao));
  return modulosDas(com, modulos);
}

/**
 * Os módulos (da entidade) onde a pessoa está, com qualquer função: o da
 * função dada no módulo, os do programa, ou todos se a função for da entidade.
 * Serve para mostrar primeiro "os teus" (a biblioteca, por exemplo).
 */
export function modulosDaPessoa(papel, modulos = []) {
  return modulosDas(papel?.atribuicoes ?? [], modulos);
}

function modulosDas(atribuicoes, modulos) {
  if (atribuicoes.some(a => a.id_entidade != null)) return modulos.map(m => m.id_modulo);
  return modulos
    .filter(m => atribuicoes.some(a => igual(a.id_modulo, m.id_modulo) || igual(a.id_programa, m.id_programa)))
    .map(m => m.id_modulo);
}

/** Onde vale uma atribuição, para mostrar: o nome do módulo, do programa ou da entidade */
export function ondeVale(atribuicao, { programas = [], modulos = [], entidade = null } = {}) {
  if (atribuicao.id_modulo != null) return modulos.find(m => igual(m.id_modulo, atribuicao.id_modulo))?.nome ?? null;
  if (atribuicao.id_programa != null) return programas.find(p => igual(p.id_programa, atribuicao.id_programa))?.nome ?? null;
  return entidade?.nome ?? null;
}

/** A entidade a abrir: a pedida (se a pessoa a puder ver), senão a primeira */
export function escolherEntidade(entidades = [], pedida = null) {
  return entidades.find(e => e.slug === pedida) ?? entidades[0] ?? null;
}

/**
 * Para onde vai cada pessoa depois de entrar, pelos cargos antigos
 * (tipo_utilizador.role). O aluno já só usa o painel novo. O superadmin e o
 * professor continuam no antigo até as suas páginas passarem (blocos 2 e 3).
 * null se a conta não tem nenhum cargo conhecido.
 */
export function rotaDoPainel(roles = []) {
  if (roles.includes('superadmin')) return '/admin/dashboard';
  if (roles.includes('gestor') || roles.includes('gestor_disciplina')) return '/gestor/dashboard';
  if (roles.includes('utilizador')) return '/painel';
  return null;
}
