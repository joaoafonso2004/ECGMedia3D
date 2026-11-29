/**
 * Os trabalhos de uma pessoa no painel (maquete B02, "Os meus trabalhos").
 *
 * Um trabalho passa por quatro estados:
 *   pessoal   → só o autor o vê e pode editá-lo;
 *   pendente  → à espera da decisão de quem aprova no módulo (não se edita);
 *   aprovado  → público na página do módulo (o autor pode retirá-lo);
 *   rejeitado → tem o motivo; o autor corrige e envia de novo.
 * O que se pode mesmo fazer decide-o a base de dados (proteger_media e
 * bloquear_trabalho_em_decisao); isto só decide o que a página oferece.
 */

export const ESTADOS = ['pessoal', 'pendente', 'aprovado', 'rejeitado'];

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

export const ORDENS = {
  recentes: { rotulo: 'mais recentes', comparar: (a, b) => data(b) - data(a) },
  antigos:  { rotulo: 'mais antigos',  comparar: (a, b) => data(a) - data(b) },
  titulo:   { rotulo: 'título (A–Z)',  comparar: (a, b) => (a.titulo ?? '').localeCompare(b.titulo ?? '', 'pt') },
};
const data = i => new Date(i.created_at ?? 0).getTime();

export function ordenar(itens = [], ordem = 'recentes') {
  return [...itens].sort((ORDENS[ordem] ?? ORDENS.recentes).comparar);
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

/* ─── Ficheiros aceites ao enviar um trabalho ────────────────────── */

const TIPOS_FICHEIRO = [
  { tipo: 'modelo3d',       extensoes: ['glb'] },
  { tipo: 'imagem_externa', extensoes: ['png', 'jpg', 'jpeg', 'gif'] },
  { tipo: 'video_externo',  extensoes: ['mp4', 'webm', 'mov'] },
];

/** Para o atributo accept do campo de ficheiro */
export const ACEITES = TIPOS_FICHEIRO.flatMap(t => t.extensoes.map(e => `.${e}`)).join(',');

/** O tipo do trabalho (coluna media_items.tipo) a partir do nome do ficheiro; null se não for aceite */
export function tipoDoFicheiro(nome) {
  const ext = String(nome ?? '').split('.').pop().toLowerCase();
  return TIPOS_FICHEIRO.find(t => t.extensoes.includes(ext))?.tipo ?? null;
}
