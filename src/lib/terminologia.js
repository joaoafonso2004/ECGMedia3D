/**
 * Terminologia configurável.
 *
 * As palavras que o site e o painel mostram (os níveis da hierarquia
 * entidade → programa → módulo → projeto, e ainda trabalho, biblioteca,
 * agrupamentos, número de identificação e os nomes das funções) vêm da
 * tabela `terminologia`, por tipo de entidade, e uma entidade pode
 * substituir termos só para si. Precedência: entidade → tipo → predefinição.
 *
 * Uso numa página (servidor):
 *   const termos = await getTermos(supabase, entidade);
 *   contar(termos.programa, 3)  → "3 cursos"
 *   novo(termos.modulo)         → "Nova disciplina"
 *   termos['funcao.professor']  → { singular: 'Professor', … } (só se o tipo a tiver)
 *
 * Os objetos de termos são simples (podem passar para componentes 'use client').
 * Se a tabela ainda não existir, usa os termos predefinidos e a página não falha.
 */

/** Os quatro níveis da hierarquia. */
export const NIVEIS = ['entidade', 'programa', 'modulo', 'projeto'];
/** Todas as chaves fixas do vocabulário (os nomes das funções são `funcao.<slug>`). */
export const CHAVES = [...NIVEIS, 'trabalho', 'biblioteca', 'grupo1', 'grupo2', 'identificador'];
export const IDIOMAS = ['pt', 'en'];

const FUNCAO = /^funcao\.[a-z0-9]+(_[a-z0-9]+)*$/;

/**
 * Termos usados quando o tipo da entidade não tem os seus, e nas páginas da plataforma, que juntam
 * entidades de tipos diferentes (os números do início, a pesquisa). Por isso são neutros, os mesmos
 * do preset "Vazio" (igual à predefinição das migrações, 20261216_perspetiva_generica.sql).
 */
export const PADRAO = {
  pt: {
    entidade:      { singular: 'Entidade',         plural: 'Entidades',         genero: 'f' },
    programa:      { singular: 'Programa',         plural: 'Programas',         genero: 'm' },
    modulo:        { singular: 'Módulo',           plural: 'Módulos',           genero: 'm' },
    projeto:       { singular: 'Projeto',          plural: 'Projetos',          genero: 'm' },
    trabalho:      { singular: 'Trabalho',         plural: 'Trabalhos',         genero: 'm' },
    biblioteca:    { singular: 'Biblioteca',       plural: 'Bibliotecas',       genero: 'f' },
    grupo1:        { singular: 'Grupo',            plural: 'Grupos',            genero: 'm' },
    grupo2:        { singular: 'Subgrupo',         plural: 'Subgrupos',         genero: 'm' },
    identificador: { singular: 'Número de membro', plural: 'Números de membro', genero: 'm' },
  },
  en: {
    entidade:      { singular: 'Entity',        plural: 'Entities',       genero: 'f' },
    programa:      { singular: 'Programme',     plural: 'Programmes',     genero: 'm' },
    modulo:        { singular: 'Module',        plural: 'Modules',        genero: 'm' },
    projeto:       { singular: 'Project',       plural: 'Projects',       genero: 'm' },
    trabalho:      { singular: 'Work',          plural: 'Works',          genero: 'm' },
    biblioteca:    { singular: 'Library',       plural: 'Libraries',      genero: 'f' },
    grupo1:        { singular: 'Group',         plural: 'Groups',         genero: 'm' },
    grupo2:        { singular: 'Subgroup',      plural: 'Subgroups',      genero: 'm' },
    identificador: { singular: 'Member number', plural: 'Member numbers', genero: 'm' },
  },
};

const COLUNAS = 'tipo_entidade, id_entidade, idioma, chave, singular, plural, genero';

/* ─── Resolver ─────────────────────────────────────────────────── */

/**
 * Junta as linhas da tabela pela ordem de precedência e devolve um objeto
 * com todas as CHAVES (e os nomes das funções que existirem), cada uma
 * { singular, plural, genero, idioma }.
 */
export function resolverTermos(linhas = [], entidade = null, idioma = 'pt') {
  const lingua = IDIOMAS.includes(idioma) ? idioma : 'pt';
  const tipo = entidade?.tipo ? String(entidade.tipo).trim().toLowerCase() : null;
  const id = entidade?.id_entidade ?? entidade?.id ?? null;

  const peso = l => (l.id_entidade != null ? 3 : l.tipo_entidade ? 2 : 1);
  const aplica = l =>
    (l.idioma ?? 'pt') === lingua && (
      (l.id_entidade == null && !l.tipo_entidade) ||
      (l.id_entidade == null && tipo && l.tipo_entidade === tipo) ||
      (l.id_entidade != null && id != null && Number(l.id_entidade) === Number(id))
    );

  const termos = Object.fromEntries(
    CHAVES.map(c => [c, { ...PADRAO[lingua][c], idioma: lingua }])
  );
  for (const l of linhas.filter(aplica).sort((a, b) => peso(a) - peso(b))) {
    if (!CHAVES.includes(l.chave) && !FUNCAO.test(l.chave ?? '')) continue;
    termos[l.chave] = {
      singular: l.singular,
      plural: l.plural,
      genero: l.genero === 'f' ? 'f' : 'm',
      idioma: lingua,
    };
  }
  return termos;
}

/** Linhas da tabela num idioma (a tabela é pequena: lê-se toda). Nunca lança erro. */
export async function getLinhasTerminologia(supabase, idioma = 'pt') {
  try {
    const { data, error } = await supabase.from('terminologia').select(COLUNAS).eq('idioma', idioma);
    if (error) {
      console.error('[Supabase] Terminologia indisponível, a usar termos predefinidos:', error.message);
      return [];
    }
    return data ?? [];
  } catch {
    return [];
  }
}

/** Termos de uma entidade ({ id_entidade, tipo }), ou os predefinidos se `entidade` for nula. */
export async function getTermos(supabase, entidade = null, idioma = 'pt') {
  return resolverTermos(await getLinhasTerminologia(supabase, idioma), entidade, idioma);
}

/* ─── Frases ───────────────────────────────────────────────────── */
// Recebem um termo ({ singular, plural, genero, idioma }), p. ex. termos.modulo.

const en = t => t?.idioma === 'en';
const fem = t => t?.genero === 'f';

/** Primeira letra minúscula para usar a meio da frase ("disciplinas"), exceto siglas ("UC"). */
export function minuscula(texto = '') {
  if (texto.length > 1 && texto[1] === texto[1].toUpperCase() && texto[1] !== texto[1].toLowerCase()) return texto;
  return texto.charAt(0).toLowerCase() + texto.slice(1);
}

export function maiuscula(texto = '') {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** "1 disciplina", "3 disciplinas" */
export function contar(t, n) {
  return `${n} ${minuscula(n === 1 ? t.singular : t.plural)}`;
}

/** "Novo programa", "Nova disciplina" · "New course" */
export function novo(t) {
  if (en(t)) return `New ${minuscula(t.singular)}`;
  return `${fem(t) ? 'Nova' : 'Novo'} ${minuscula(t.singular)}`;
}

/** "Nenhum programa", "Nenhuma disciplina" · "No courses" */
export function nenhum(t) {
  if (en(t)) return `No ${minuscula(t.plural)}`;
  return `${fem(t) ? 'Nenhuma' : 'Nenhum'} ${minuscula(t.singular)}`;
}

/** "Nenhuma disciplina encontrada" · "No courses found" */
export function nenhumEncontrado(t) {
  if (en(t)) return `No ${minuscula(t.plural)} found`;
  return `${nenhum(t)} ${fem(t) ? 'encontrada' : 'encontrado'}`;
}

/** "Ainda sem projetos" · "No projects yet" */
export function aindaSem(t) {
  if (en(t)) return `No ${minuscula(t.plural)} yet`;
  return `Ainda sem ${minuscula(t.plural)}`;
}

/** "Ver disciplinas" · "View courses" */
export function ver(t) {
  return `${en(t) ? 'View' : 'Ver'} ${minuscula(t.plural)}`;
}

/** "Ver projeto" · "View project" (um só) */
export function verUm(t) {
  return `${en(t) ? 'View' : 'Ver'} ${minuscula(t.singular)}`;
}

/** "Procurar disciplina" · "Search courses" */
export function procurar(t) {
  return en(t) ? `Search ${minuscula(t.plural)}` : `Procurar ${minuscula(t.singular)}`;
}

/** "Projetos publicados", "Obras publicadas" · "Published projects" */
export function publicados(t) {
  if (en(t)) return `Published ${minuscula(t.plural)}`;
  return `${maiuscula(t.plural)} ${fem(t) ? 'publicadas' : 'publicados'}`;
}

/** "Projeto publicado", "Obra publicada" · "Published project" (um só) */
export function publicado(t) {
  if (en(t)) return `Published ${minuscula(t.singular)}`;
  return `${maiuscula(t.singular)} ${fem(t) ? 'publicada' : 'publicado'}`;
}

/** Artigo + termo: "o programa", "a disciplina" · "the course" */
export function oTermo(t) {
  if (en(t)) return `the ${minuscula(t.singular)}`;
  return `${fem(t) ? 'a' : 'o'} ${minuscula(t.singular)}`;
}

/** Artigo + plural: "os programas", "as disciplinas" · "the courses" */
export function osTermos(t) {
  if (en(t)) return `the ${minuscula(t.plural)}`;
  return `${fem(t) ? 'as' : 'os'} ${minuscula(t.plural)}`;
}

/** Contração com "de": "do programa", "da disciplina" · "of the course" */
export function doTermo(t) {
  if (en(t)) return `of the ${minuscula(t.singular)}`;
  return `${fem(t) ? 'da' : 'do'} ${minuscula(t.singular)}`;
}

/** Contração com "a": "ao programa", "à disciplina" · "to the course" */
export function aoTermo(t) {
  if (en(t)) return `to the ${minuscula(t.singular)}`;
  return `${fem(t) ? 'à' : 'ao'} ${minuscula(t.singular)}`;
}

/** Contração com "em": "neste programa", "nesta disciplina" · "in this course" */
export function nesteTermo(t) {
  if (en(t)) return `in this ${minuscula(t.singular)}`;
  return `${fem(t) ? 'nesta' : 'neste'} ${minuscula(t.singular)}`;
}

/** "Os meus trabalhos", "As minhas submissões" · "My works" */
export function osMeus(t) {
  if (en(t)) return `My ${minuscula(t.plural)}`;
  return `${fem(t) ? 'As minhas' : 'Os meus'} ${minuscula(t.plural)}`;
}

/** Ordinal em inglês: 1st, 2nd, 3rd, 4th, 11th, 21st… */
function ordinalEn(n) {
  const resto100 = n % 100;
  if (resto100 >= 11 && resto100 <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

/**
 * Rótulo de um agrupamento (ano, piso, sala…), conforme o formato do tipo:
 *   'ordinal'     → "1.º ano", "2.ª sala" · "1st year"
 *   'nome_numero' → "Piso 1", "Sala 2" · "Floor 1"
 */
export function rotuloGrupo(t, n, formato = 'ordinal') {
  if (formato === 'nome_numero') return `${t.singular} ${n}`;
  if (en(t)) return `${ordinalEn(n)} ${minuscula(t.singular)}`;
  return `${n}.${fem(t) ? 'ª' : 'º'} ${minuscula(t.singular)}`;
}
