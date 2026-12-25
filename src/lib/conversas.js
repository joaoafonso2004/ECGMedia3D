/**
 * As mensagens entre as pessoas (migração 20261225_mensagens.sql): ler e
 * enviar, abrir a janela a partir de qualquer página e arrumar o que ela
 * mostra. Quem fala com quem é a base de dados que decide.
 */

export const MAX_MENSAGEM = 2000;
export const MENSAGENS_POR_PAGINA = 40;
/** Páginas onde o botão não aparece: o criador precisa do ecrã todo, e na entrada ainda não há sessão */
const SEM_BOTAO = [/^\/painel\/criador(\/|$)/, /^\/entrar(\/|$)/];
export const escondeMensagens = caminho => SEM_BOTAO.some(r => r.test(caminho ?? ''));

/* ─── O estado da janela, partilhado com o sino e com as páginas ─── */

const FECHADA = Object.freeze({ disponivel: false, aberta: false, conversa: null });
let estado = FECHADA;
const ouvintes = new Set();

/** Para o useSyncExternalStore: const { disponivel } = useJanelaMensagens() */
export const janela = {
  ler: () => estado,
  noServidor: () => FECHADA,
  ouvir(f) { ouvintes.add(f); return () => ouvintes.delete(f); },
  mudar(parte) {
    if (Object.keys(parte).every(c => estado[c] === parte[c])) return;
    estado = { ...estado, ...parte };
    ouvintes.forEach(f => f());
  },
  fechar() { janela.mudar(FECHADA); },
};

export const EVENTO_ABRIR_MENSAGENS = 'mensagens:abrir';

/** O estado de um trabalho mudou nesta página: a janela volta a pedir as conversas, que o mostram */
export const EVENTO_TRABALHO_MUDOU = 'mensagens:trabalho-mudou';
export const avisarTrabalhoMudou = () => window.dispatchEvent(new Event(EVENTO_TRABALHO_MUDOU));

let porAbrir = null;

/**
 * Abre a janela: { conversa: 12 } numa conversa, ou { trabalho: { id, titulo… } }
 * para falar sobre um trabalho. Sem a janela na página, o pedido espera por ela.
 */
export function abrirMensagens(pedido) {
  if (!estado.disponivel) { porAbrir = pedido; return; }
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_MENSAGENS, { detail: pedido }));
}
/** O pedido que ficou à espera da janela (uma só vez) */
export function pedidoPorAbrir() {
  const pedido = porAbrir;
  porAbrir = null;
  return pedido;
}

/** Abrir uma notificação: a de uma mensagem abre a conversa, as outras a sua página */
export function seguirNotificacao(n, irPara) {
  if (n.tipo !== 'mensagem_nova') { if (n.link) irPara(n.link); return; }
  if (!n.dados?.conversa) return;
  const { disponivel } = estado;
  abrirMensagens({ conversa: n.dados.conversa });
  if (!disponivel) irPara('/painel'); // no criador de vídeo não há janela
}

/* ─── Supabase (o cliente vem de quem chama) ─────────────────────── */

const semFuncao = erro => erro?.code === 'PGRST202' || erro?.code === '42883';

async function pedir(sb, funcao, valores) {
  const { data, error } = await sb.rpc(funcao, valores);
  if (error) throw error;
  return data ?? [];
}

/** As minhas conversas, ou null se a migração ainda não foi corrida (a janela não aparece) */
export async function listarConversas(sb) {
  const { data, error } = await sb.rpc('as_minhas_conversas');
  if (semFuncao(error)) return null;
  if (error) throw error;
  return data ?? [];
}

export const listarContactos = sb => pedir(sb, 'os_meus_contactos');
export const contactosDoTrabalho = (sb, idTrabalho) => pedir(sb, 'contactos_do_trabalho', { p_trabalho: idTrabalho });
export const trabalhosEmComum = (sb, c) => pedir(sb, 'trabalhos_em_comum', { p_com: c.id_outro, p_entidade: c.id_entidade });
export const marcarConversaLida = (sb, idConversa, ate) => pedir(sb, 'marcar_conversa_lida', { p_conversa: idConversa, p_ate: ate });

/** As últimas mensagens (ou as anteriores a uma), da mais antiga para a mais nova */
export async function listarMensagens(sb, idConversa, { antesDe = null } = {}) {
  let q = sb.from('mensagens').select('id_mensagem, id_autor, texto, criada_em').eq('id_conversa', idConversa);
  if (antesDe) q = q.lt('id_mensagem', antesDe);
  const { data, error } = await q.order('id_mensagem', { ascending: false }).limit(MENSAGENS_POR_PAGINA);
  if (error) throw error;
  return (data ?? []).reverse();
}

/** Envia para a conversa c, que pode ainda não existir (nasce com a primeira mensagem) */
export async function enviarMensagem(sb, c, texto) {
  const [enviada] = await pedir(sb, 'enviar_mensagem', c.id_conversa
    ? { p_texto: texto, p_conversa: c.id_conversa }
    : { p_texto: texto, p_para: c.id_outro, p_entidade: c.id_entidade, p_trabalho: c.id_trabalho ?? null });
  return enviada;
}

/* ─── Arrumar ────────────────────────────────────────────────────── */

/** Junta mensagens sem repetir (a mesma pode vir da resposta e do tempo real), por ordem */
export function juntarMensagens(...listas) {
  const porId = new Map(listas.flat().map(m => [Number(m.id_mensagem), m]));
  return [...porId.entries()].sort((a, b) => a[0] - b[0]).map(([, m]) => m);
}

export const totalPorLer = conversas => (conversas ?? []).reduce((n, c) => n + (c.por_ler ?? 0), 0);

/** A última mensagem minha que o outro já viu (é a que diz "Lida"), ou null */
export function ultimaLida(mensagens, eu, vistoOutro) {
  const lidas = mensagens.filter(m => m.id_autor === eu && Number(m.id_mensagem) <= Number(vistoOutro ?? 0));
  return lidas.length ? lidas[lidas.length - 1].id_mensagem : null;
}

/** [{ dia, mensagens }], com o dia que diaDe(data) disser */
export function porDia(mensagens, diaDe) {
  const dias = [];
  for (const m of mensagens) {
    const dia = diaDe(m.criada_em);
    if (dias.at(-1)?.dia !== dia) dias.push({ dia, mensagens: [] });
    dias.at(-1).mensagens.push(m);
  }
  return dias;
}

/** Sem acentos nem maiúsculas, para procurar */
export const simples = texto => String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function procurar(lista, procura, textosDe) {
  const partes = simples(procura).split(/\s+/).filter(Boolean);
  if (!partes.length) return lista;
  return lista.filter(x => {
    const onde = simples(textosDe(x).filter(Boolean).join(' '));
    return partes.every(p => onde.includes(p));
  });
}

/**
 * Os contactos por grupos: cada módulo, os programas, a entidade e, no fim,
 * os administradores. Ninguém aparece duas vezes no mesmo grupo.
 *   → [{ chave, nome (null nos administradores), entidade (null se só houver uma), pessoas }]
 */
export function agruparContactos(contactos) {
  const variasEntidades = new Set(contactos.map(c => c.id_entidade)).size > 1;
  const grupos = new Map();
  for (const c of contactos) {
    const nome = c.administrador ? null : c.modulo ?? c.programa ?? c.entidade;
    const chave = `${c.id_entidade}|${c.administrador ? 'admin' : `${c.modulo ? 'm' : c.programa ? 'p' : 'e'}|${nome}`}`;
    if (!grupos.has(chave)) {
      grupos.set(chave, { chave, nome, entidade: variasEntidades && nome !== c.entidade ? c.entidade : null, administrador: Boolean(c.administrador), pessoas: [] });
    }
    const { pessoas } = grupos.get(chave);
    if (!pessoas.some(p => p.id_utilizador === c.id_utilizador)) pessoas.push(c);
  }
  return [...grupos.values()].sort((a, b) => a.administrador - b.administrador);
}

/** A conversa que já existe com esta pessoa (sobre este trabalho, ou a geral), ou null */
export function conversaCom(conversas, { id_outro, id_entidade, id_trabalho = null }) {
  return (conversas ?? []).find(c => c.id_outro === id_outro && (id_trabalho
    ? Number(c.id_trabalho) === Number(id_trabalho)
    : !c.trabalho_titulo && Number(c.id_entidade) === Number(id_entidade))) ?? null;
}

/** A página do painel onde este trabalho se vê, ou null */
export function linkDoTrabalho(c) {
  if (!c.id_trabalho) return null;
  return `/painel/${c.trabalho_meu ? 'trabalhos' : 'aprovacoes'}?ver=${c.id_trabalho}`;
}

/** Os erros da base de dados vêm em português: aqui, a chave de cada um em site.mensagens.erros */
const ERROS = [
  [/^Escreve a mensagem/, 'vazia'],
  [/^A mensagem é muito comprida/, 'comprida'],
  [/^Não podes enviar mensagens a esta pessoa/, 'semPermissao'],
  [/^Sobre um trabalho falam/, 'soAutorEAprova'],
  [/^Enviaste muitas mensagens/, 'muitas'],
];
export const chaveDoErro = erro => ERROS.find(([padrao]) => padrao.test(String(erro?.message ?? '')))?.[1] ?? 'geral';
