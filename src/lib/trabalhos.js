/**
 * Os trabalhos de uma pessoa no painel (maquete B02, "Os meus trabalhos").
 *
 * Um trabalho passa por quatro estados:
 *   pessoal   → só o autor o vê e pode editá-lo;
 *   pendente  → à espera da decisão de quem aprova no módulo (o autor não o
 *               edita; quem aprova pode corrigir o título e a descrição);
 *               quem aprova nesse módulo não passa por aqui (estadoAoEnviar);
 *   aprovado  → público na página do módulo (o autor pode retirá-lo);
 *   rejeitado → tem o motivo; o autor corrige e envia de novo.
 * O que se pode mesmo fazer decide-o a base de dados (proteger_media e
 * bloquear_trabalho_em_decisao); isto só decide o que a página oferece.
 */

export const ESTADOS = ['pessoal', 'pendente', 'aprovado', 'rejeitado'];

/** Os limites do que o autor escreve (e do que quem aprova pode corrigir) */
export const MAX_TITULO = 120;
export const MAX_DESCRICAO = 1000;

/**
 * O texto corrigido por quem aprova: devolve só o que mudou, já aparado ({}
 * se nada mudou), ou { erro: 'tituloEmFalta' } se o título ficou vazio.
 */
export function textoCorrigido(item, { titulo = '', descricao = '' } = {}) {
  const novoTitulo = titulo.trim().slice(0, MAX_TITULO);
  if (!novoTitulo) return { erro: 'tituloEmFalta' };
  const novaDescricao = descricao.trim().slice(0, MAX_DESCRICAO) || null;
  const mudanca = {};
  if (novoTitulo !== (item.titulo ?? '').trim()) mudanca.titulo = novoTitulo;
  if (novaDescricao !== ((item.descricao ?? '').trim() || null)) mudanca.descricao = novaDescricao;
  return mudanca;
}

/**
 * Os trabalhos a mostrar no painel de uma entidade: os enviados para os
 * módulos dela e os que ainda não têm módulo (pessoais). Fica de fora o
 * conteúdo oficial (sem estado), que não é um trabalho de ninguém.
 */
export function trabalhosDaEntidade(itens = [], idsModulos = []) {
  const ids = new Set(idsModulos.map(Number));
  return itens.filter(i => ESTADOS.includes(i.status) && (i.id_modulo == null || ids.has(Number(i.id_modulo))));
}

/** Quantos há em cada estado, e no total */
export function contarPorEstado(itens = []) {
  const contas = Object.fromEntries(ESTADOS.map(e => [e, 0]));
  for (const i of itens) if (i.status in contas) contas[i.status] += 1;
  return { ...contas, todos: itens.length };
}

/** As ordens possíveis (os nomes estão nas mensagens, em painel.ordens) */
export const ORDENS = {
  recentes: (a, b) => data(b) - data(a),
  antigos:  (a, b) => data(a) - data(b),
  titulo:   (a, b) => (a.titulo ?? '').localeCompare(b.titulo ?? '', 'pt'),
};
const data = i => new Date(i.created_at ?? 0).getTime();

export function ordenar(itens = [], ordem = 'recentes') {
  return [...itens].sort(ORDENS[ordem] ?? ORDENS.recentes);
}

/**
 * O que o autor pode fazer a um trabalho, pela ordem em que aparece:
 *   enviar   → enviar para aprovação (só se puder submeter em algum módulo)
 *   editar   → mudar o título ou o ficheiro
 *   cancelar → tirar o pedido de aprovação (volta a pessoal)
 *   retirar  → tirar da biblioteca um trabalho aprovado (volta a pessoal)
 *   apagar
 */
export function acoesDoTrabalho(item, { podeSubmeter = false } = {}) {
  switch (item?.status) {
    case 'pessoal':   return [...(podeSubmeter ? ['enviar'] : []), 'editar', 'apagar'];
    case 'rejeitado': return [...(podeSubmeter ? ['enviar'] : []), 'editar', 'apagar'];
    case 'pendente':  return ['cancelar'];
    case 'aprovado':  return ['retirar'];
    default:          return [];
  }
}

/**
 * O estado de um trabalho enviado para um módulo. Quem aprova nesse módulo
 * publica-o logo: não faz sentido ficar à espera da decisão de si próprio.
 *   idsAprovar: os módulos onde a pessoa aprova (modulosOndePode('aprovar_trabalhos', …))
 */
export function estadoAoEnviar(idModulo, idsAprovar = []) {
  return idsAprovar.map(Number).includes(Number(idModulo)) ? 'aprovado' : 'pendente';
}

/**
 * O endereço do trabalho no site: a página do módulo, já com ele aberto
 * (/escola/curso/12?ver=34). null se faltar o módulo ou o programa.
 */
export function linkNoSite(item, { slugEntidade, modulos = [], programas = [] }) {
  const modulo = modulos.find(m => Number(m.id_modulo) === Number(item?.id_modulo));
  const programa = programas.find(p => Number(p.id_programa) === Number(modulo?.id_programa));
  if (!slugEntidade || !modulo || !programa?.codigo) return null;
  return `/${slugEntidade}/${programa.codigo.toLowerCase()}/${modulo.id_modulo}?ver=${item.id_media_items}`;
}

/* ─── Biblioteca ─────────────────────────────────────────────────── */

/** Para procurar sem ligar a maiúsculas nem acentos ("Robô" encontra "robo") */
export function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/**
 * Os trabalhos da biblioteca que passam nos filtros:
 *   idsModulos: só destes módulos (null = todos)
 *   tipo:       'modelo' | 'imagem' | 'video' | '' (todos), comparado com tipoDe(item)
 *   texto:      procura no título e no nome do autor
 */
export function filtrarBiblioteca(itens = [], { idsModulos = null, tipo = '', texto = '', tipoDe = () => '' } = {}) {
  const ids = idsModulos ? new Set(idsModulos.map(Number)) : null;
  const procura = normalizar(texto);
  return itens.filter(i =>
    (!ids || ids.has(Number(i.id_modulo)))
    && (!tipo || tipoDe(i) === tipo)
    && (!procura || normalizar(`${i.titulo ?? ''} ${i.autor?.nome ?? ''}`).includes(procura)));
}

/* ─── Ficheiros aceites ao enviar um trabalho ────────────────────── */

/** Os tipos que se escolhem no formulário (maquete B03), pela ordem dos botões (nomes em painel.ficheiro.tipos) */
export const TIPOS_FICHEIRO = [
  { tipo: 'modelo3d',       extensoes: ['glb'] },
  { tipo: 'imagem_externa', extensoes: ['png', 'jpg', 'jpeg', 'gif'] },
  { tipo: 'video_externo',  extensoes: ['mp4', 'webm', 'mov'] },
];

/** Tamanho máximo de cada ficheiro (maquete B03) */
export const LIMITE_MB = 50;

/** O maior GLB que se aceita escolher: é aliviado no browser (lib/modeloLeve.js) e só depois conta o LIMITE_MB */
export const LIMITE_ORIGINAL_MB = 200;

/** Para o atributo accept do campo de ficheiro (de um tipo só, ou de todos) */
export function aceites(tipo = null) {
  return TIPOS_FICHEIRO.filter(t => !tipo || t.tipo === tipo).flatMap(t => t.extensoes.map(e => `.${e}`)).join(',');
}
export const ACEITES = aceites();

/** O tipo do trabalho (coluna media_items.tipo) a partir do nome do ficheiro; null se não for aceite */
export function tipoDoFicheiro(nome) {
  const ext = String(nome ?? '').split('.').pop().toLowerCase();
  return TIPOS_FICHEIRO.find(t => t.extensoes.includes(ext))?.tipo ?? null;
}

/**
 * O que impede o envio de um ficheiro ({ name, size }), já escrito para a
 * pessoa ler; '' se puder seguir. Corre antes do envio, para um ficheiro
 * recusado nem chegar a sair do computador.
 *   texto: as mensagens de painel.ficheiro, no idioma escolhido
 */
export function erroDoFicheiro(ficheiro, texto) {
  if (!ficheiro) return '';
  const tipo = tipoDoFicheiro(ficheiro.name);
  if (!tipo) return texto('formato');
  if (!ficheiro.size) return texto('vazio');
  if (ficheiro.size > LIMITE_MB * 1024 * 1024) return texto('grandeReduz', { mb: LIMITE_MB, tipo });
  return '';
}

/**
 * O que impede a escolha de um modelo que ainda vai ser aliviado: como erroDoFicheiro, mas até
 * LIMITE_ORIGINAL_MB. Os outros tipos seguem a regra normal.
 */
export function erroDoOriginal(ficheiro, texto) {
  const mb = 1024 * 1024;
  if (ficheiro && tipoDoFicheiro(ficheiro.name) === 'modelo3d' && ficheiro.size > LIMITE_MB * mb) {
    return ficheiro.size > LIMITE_ORIGINAL_MB * mb ? texto('originalGrande', { mb: LIMITE_ORIGINAL_MB }) : '';
  }
  return erroDoFicheiro(ficheiro, texto);
}
