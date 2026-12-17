/**
 * O que cada pessoa pode gerir na estrutura de uma entidade (programas,
 * módulos, projetos e membros), para o painel só mostrar o que faz sentido.
 *
 * Quem decide é sempre a base de dados (tem_permissao e pode_atribuir, nas
 * regras RLS). Isto segue as mesmas regras:
 *   • uma função dada na entidade vale para tudo o que lá está;
 *   • uma função dada num programa vale para o programa e os seus módulos;
 *   • uma função dada num módulo só vale para esse módulo.
 *
 *   papel: o resultado de papelNaEntidade (painel.js), com as atribuições e a função de cada uma
 */

import { ondeVale } from './painel.js';
import { normalizar, tipoDoFicheiro } from './trabalhos.js';
import { slugTipo } from './tipos.js';

const igual = (a, b) => a != null && b != null && Number(a) === Number(b);
const comPermissao = (papel, perm) => (papel?.atribuicoes ?? []).filter(a => (a.funcao?.permissoes ?? []).includes(perm));

/** A permissão vale para a entidade inteira? */
export function podeNaEntidade(perm, papel, superadmin = false) {
  return superadmin || comPermissao(papel, perm).some(a => a.id_entidade != null);
}

/**
 * Os programas onde a pessoa tem esta permissão no próprio programa ou na
 * entidade inteira. Uma função dada só num módulo não conta (criar um módulo
 * pede gerir_modulos no programa).
 */
export function programasOndePode(perm, papel, programas = [], superadmin = false) {
  if (podeNaEntidade(perm, papel, superadmin)) return programas.map(p => p.id_programa);
  const com = comPermissao(papel, perm);
  return programas.filter(p => com.some(a => igual(a.id_programa, p.id_programa))).map(p => p.id_programa);
}

/* ─── Membros ─────────────────────────────────────────────────────── */

/** A atribuição `a` (de quem gere) cobre este alvo ({ id_entidade } | { id_programa } | { id_modulo })? */
function cobre(a, alvo, modulos) {
  if (a.id_entidade != null) return true;
  if (a.id_programa != null) {
    if (alvo.id_programa != null) return igual(a.id_programa, alvo.id_programa);
    if (alvo.id_modulo != null) return igual(modulos.find(m => igual(m.id_modulo, alvo.id_modulo))?.id_programa, a.id_programa);
    return false;
  }
  return alvo.id_modulo != null && igual(a.id_modulo, alvo.id_modulo);
}

/**
 * Onde a pessoa pode dar esta função (é o que pode_atribuir decide):
 * precisa de gerir_membros numa função de nível mais alto, num âmbito que
 * contenha o alvo. Devolve os alvos: [{ id_entidade } | { id_programa } | { id_modulo }, nome].
 *   ctx: { entidade, programas, modulos } (os da entidade escolhida)
 */
export function alvosParaFuncao(funcao, papel, { entidade = null, programas = [], modulos = [] } = {}, superadmin = false) {
  if (!funcao) return [];
  const candidatos =
    funcao.ambito === 'entidade' ? (entidade ? [{ id_entidade: entidade.id_entidade, nome: entidade.nome }] : [])
    : funcao.ambito === 'programa' ? programas.map(p => ({ id_programa: p.id_programa, nome: p.nome }))
    : modulos.map(m => ({ id_modulo: m.id_modulo, nome: m.nome }));
  if (superadmin) return candidatos;
  const gestoras = comPermissao(papel, 'gerir_membros').filter(a => a.funcao.nivel > funcao.nivel);
  return candidatos.filter(alvo => gestoras.some(a => cobre(a, alvo, modulos)));
}

/** As funções do tipo que a pessoa pode dar a alguém (em pelo menos um sítio) */
export function funcoesQuePodeDar(funcoesDoTipo = [], papel, ctx, superadmin = false) {
  return funcoesDoTipo.filter(f => alvosParaFuncao(f, papel, ctx, superadmin).length > 0);
}

/** A pessoa pode tirar esta atribuição a alguém? (a mesma regra de a dar) */
export function podeTirar(atribuicao, funcao, papel, ctx, superadmin = false) {
  const alvo = atribuicao.id_modulo != null ? { id_modulo: atribuicao.id_modulo }
    : atribuicao.id_programa != null ? { id_programa: atribuicao.id_programa }
    : { id_entidade: atribuicao.id_entidade };
  return alvosParaFuncao(funcao, papel, ctx, superadmin)
    .some(a => igual(a.id_modulo, alvo.id_modulo) || igual(a.id_programa, alvo.id_programa) || igual(a.id_entidade, alvo.id_entidade));
}

/**
 * A lista de membros da entidade: o nome, o email, o número e as funções
 * (com onde vale cada uma), por ordem do nome.
 *   membros:      linhas de membros_entidade da entidade
 *   utilizadores: { id_utilizadores, nome, email }
 *   atribuicoes:  as atribuições dentro da entidade
 *   funcoes:      as funções do tipo
 */
export function membrosDaEntidade({ membros = [], utilizadores = [], atribuicoes = [], funcoes = [], entidade = null, programas = [], modulos = [] }) {
  return membros.map(m => {
    const u = utilizadores.find(x => x.id_utilizadores === m.id_utilizador);
    const suas = atribuicoes
      .filter(a => a.id_utilizador === m.id_utilizador)
      .map(a => ({ ...a, funcao: funcoes.find(f => igual(f.id_funcao, a.id_funcao)) ?? null }))
      .filter(a => a.funcao)
      .map(a => ({ ...a, onde: ondeVale(a, { programas, modulos, entidade }) }))
      .sort((x, y) => y.funcao.nivel - x.funcao.nivel);
    return {
      id: m.id_utilizador,
      nome: u?.nome || u?.email || 'Sem nome',
      email: u?.email ?? '',
      identificador: m.identificador ?? '',
      atribuicoes: suas,
    };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}

/** Procura por nome, email ou número (sem ligar a acentos), e filtra por função e por módulo */
export function filtrarMembros(lista = [], { texto = '', idFuncao = '', idModulo = '', modulos = [] } = {}) {
  const t = normalizar(texto);
  const programaDoModulo = modulos.find(m => igual(m.id_modulo, idModulo))?.id_programa;
  return lista.filter(m =>
    (!t || [m.nome, m.email, m.identificador].some(v => normalizar(v).includes(t))) &&
    (!idFuncao || m.atribuicoes.some(a => igual(a.id_funcao, idFuncao))) &&
    (!idModulo || m.atribuicoes.some(a => a.id_entidade != null || igual(a.id_modulo, idModulo) || igual(a.id_programa, programaDoModulo)))
  );
}

/* ─── Validações dos formulários ──────────────────────────────────── */
/* texto: as mensagens de painel.validar, no idioma escolhido */

const inteiro = v => v === '' || v == null || (/^\d{1,2}$/.test(String(v).trim()) && Number(v) >= 1);

/** Programa: o nome é obrigatório */
export function erroPrograma({ nome = '' } = {}, texto) {
  if (!nome.trim()) return texto('nome');
  if (nome.trim().length > 200) return texto('nomeLongo', { n: 200 });
  return null;
}

/** Módulo: o nome e o programa são obrigatórios; os agrupamentos são números de 1 a 99 ou ficam vazios */
export function erroModulo({ nome = '', id_programa = '', ano = '', semestre = '' } = {}, texto) {
  if (!nome.trim()) return texto('nome');
  if (!id_programa) return texto('onde');
  if (!inteiro(ano) || !inteiro(semestre)) return texto('agrupamentos');
  return null;
}

/** Projeto: o título e o módulo são obrigatórios; o link, se houver, é um endereço http(s) */
export function erroProjeto({ titulo = '', id_modulo = '', projeto_url = '' } = {}, texto) {
  if (!titulo.trim()) return texto('titulo');
  if (!id_modulo) return texto('onde');
  if (projeto_url.trim() && !/^https?:\/\/\S+$/i.test(projeto_url.trim())) return texto('link');
  return null;
}

/** Um número de agrupamento do formulário para a base de dados (vazio → null) */
export const numeroOuNulo = v => (v === '' || v == null ? null : Number(v));

/**
 * O tipo de um ficheiro oficial (media_items.tipo) a partir do nome:
 * 'modelo3d', 'imagem' ou 'video'; null se o formato não for aceite.
 */
export function tipoOficial(nome) {
  return { modelo3d: 'modelo3d', imagem_externa: 'imagem', video_externo: 'video' }[tipoDoFicheiro(nome)] ?? null;
}

/** "Escola Superior de Viana" → "escola-superior-de-viana" (o endereço da entidade no site) */
export const paraSlug = slugTipo;

/** Endereços que já são páginas do site e não podem ser de uma entidade */
export const ENDERECOS_RESERVADOS = ['admin', 'api', 'auth', 'entrar', 'gestor', 'painel', 'pesquisa', 'utilizador', 'login', 'plataforma'];

/** O tipo é obrigatório: sem tipo, a entidade não tem funções nem termos seus */
export function erroEntidade({ nome = '', slug = '', tipo = '' } = {}, texto) {
  if (!nome.trim()) return texto('nome');
  const s = paraSlug(slug);
  if (!s) return texto('endereco');
  if (ENDERECOS_RESERVADOS.includes(s)) return texto('reservado', { endereco: s });
  if (!String(tipo ?? '').trim()) return texto('tipo');
  return null;
}

/* ─── Juntar um membro (rota /api/membros) ────────────────────────── */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const idOuNulo = v => (v === '' || v == null ? null : Number(v));

/**
 * Lê e confirma o pedido de juntar um membro. Devolve { erro } ou
 * { email, nome, identificador, password, id_funcao, alvo: { id_entidade, id_programa, id_modulo } }.
 * O alvo é um só: a entidade, um programa ou um módulo (o âmbito da função).
 *   texto: as mensagens de painel.membros.api, no idioma escolhido
 */
export function lerPedidoDeMembro(corpo = {}, texto) {
  const email = String(corpo.email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) return { erro: texto('emailInvalido') };
  const id_funcao = idOuNulo(corpo.id_funcao);
  if (!Number.isInteger(id_funcao)) return { erro: texto('escolheFuncao') };
  const alvo = {
    id_entidade: idOuNulo(corpo.id_entidade),
    id_programa: idOuNulo(corpo.id_programa),
    id_modulo: idOuNulo(corpo.id_modulo),
  };
  const dados = Object.values(alvo).filter(v => v != null);
  if (dados.length !== 1 || !Number.isInteger(dados[0])) return { erro: texto('escolheOnde') };
  const password = corpo.password ? String(corpo.password) : '';
  if (password && password.length < 8) return { erro: texto('passeCurta', { n: 8 }) };
  return {
    email,
    nome: String(corpo.nome ?? '').trim().slice(0, 120),
    identificador: String(corpo.identificador ?? '').trim().slice(0, 40),
    password,
    id_funcao,
    alvo,
  };
}

/**
 * O texto para um ilike que só encontra esse texto: o % e o _ deixam de
 * ser curingas ("a_b@x.pt" já não encontra "axb@x.pt").
 */
export function semCuringas(texto) {
  return String(texto ?? '').replace(/[\\%_]/g, c => `\\${c}`);
}

/**
 * Junta aos perfis ({ id_utilizadores, nome }) o email que a base de
 * dados deixa ver (emails_dos_membros). Quem não se pode ver fica sem email.
 */
export function juntarEmails(perfis, emails) {
  const porId = new Map((emails ?? []).map(e => [e.id_utilizadores, e.email]));
  return (perfis ?? []).map(p => ({ ...p, email: porId.get(p.id_utilizadores) ?? null }));
}
