/**
 * O vídeo de um trabalho (migração 20261224_video_do_trabalho.sql).
 *
 * O vídeo é uma linha própria de media_items, ligada ao trabalho por
 * id_trabalho e sem título seu. Faz-se no criador e guarda-se no trabalho:
 *   • num trabalho por enviar, segue com ele no mesmo pedido;
 *   • num trabalho já público, só o vídeo pede aprovação.
 * Quem decide o estado é a base de dados; isto lê-o, guarda o vídeo e diz
 * o que cada página pode oferecer.
 */

/** O tipo dos vídeos feitos no criador (coluna media_items.tipo) */
const TIPO = 'video_gerado';

/** As colunas da migração, para juntar a uma consulta de trabalhos */
export const COLUNAS_VIDEO = 'id_trabalho, url_pequeno';

/** true se o erro for de a migração do vídeo ainda não ter sido corrida */
export const semColunasDoVideo = erro => /id_trabalho|url_pequeno/.test(erro?.message ?? '');

/**
 * Junta cada vídeo ao seu trabalho (item.video) e tira-o da lista: não é um
 * trabalho à parte. Um vídeo cujo trabalho não veio na lista também sai.
 */
export function juntarVideos(itens = []) {
  const videos = new Map(itens.filter(i => i.id_trabalho != null).map(v => [v.id_trabalho, v]));
  return itens.filter(i => i.id_trabalho == null).map(i => ({ ...i, video: videos.get(i.id_media_items) ?? null }));
}

/**
 * Uma consulta de trabalhos, cada um já com o seu vídeo. Sem a migração, a
 * consulta repete-se sem as colunas do vídeo.
 *   consulta: colunas => pedido ao Supabase
 */
export async function consultarComVideos(consulta, colunas) {
  let r = await consulta(`${colunas}, ${COLUNAS_VIDEO}`);
  if (semColunasDoVideo(r.error)) r = await consulta(colunas);
  return { data: juntarVideos(r.data ?? []), error: r.error };
}

/**
 * Os pedidos de aprovação de uma lista de trabalhos já com os vídeos. Um
 * trabalho e o vídeo que foi com ele são um só pedido. O vídeo de um trabalho
 * já público é um pedido à parte: { ...trabalho, soVideo: true }, com o
 * estado, a data e o motivo do vídeo.
 */
export function pedidosDeAprovacao(trabalhos = []) {
  return trabalhos.flatMap(item => {
    const { video } = item;
    if (item.status !== 'aprovado' || !['pendente', 'rejeitado'].includes(video?.status)) return [item];
    const { status, created_at, motivo_rejeicao, decidido_em } = video;
    return [item, { ...item, soVideo: true, status, created_at, motivo_rejeicao, decidido_em }];
  });
}

/** O que distingue um pedido na lista (o trabalho e o seu vídeo podem lá estar os dois) */
export const chaveDoPedido = item => (item.soVideo ? item.video : item).id_media_items;

/** O vídeo que se decide, ou se vê, com este pedido; null se não houver ou se tiver ficado de fora */
export const videoDoPedido = item =>
  (item.video && (item.soVideo || ['pendente', 'aprovado'].includes(item.video.status)) && item.video.status === item.status
    ? item.video : null);

/** Quantos pedidos são estas linhas (de media_items, com id_trabalho): o vídeo que vai com o trabalho não conta */
export function contarPedidos(linhas = []) {
  const ids = new Set(linhas.map(l => l.id_media_items));
  return linhas.filter(l => l.id_trabalho == null || !ids.has(l.id_trabalho)).length;
}

/**
 * O que impede o autor de juntar ou trocar o vídeo agora: 'trabalhoPendente'
 * ou 'videoPendente' (tem de cancelar primeiro o pedido); null se puder.
 */
export function bloqueioDoVideo(trabalho) {
  if (trabalho?.status === 'pendente') return 'trabalhoPendente';
  if (trabalho?.video?.status === 'pendente') return 'videoPendente';
  return null;
}

/**
 * O que o autor pode fazer ao vídeo de um trabalho, pela ordem em que aparece:
 *   enviar   → pedir aprovação de um vídeo guardado, num trabalho já público
 *   fazer    → abrir o criador (o primeiro vídeo, ou outro no lugar dele)
 *   cancelar → tirar o pedido de aprovação só do vídeo
 *   apagar
 * Só os trabalhos com modelo 3D se abrem no criador.
 */
export function acoesDoVideo(trabalho, { podeCriar = false } = {}) {
  const { video, status } = trabalho;
  const fazer = podeCriar && trabalho.tipo === 'modelo3d' && !bloqueioDoVideo(trabalho) ? ['fazer'] : [];
  if (!video) return fazer;
  if (status === 'pendente') return [];
  if (video.status === 'pendente') return ['cancelar'];
  return [...(status === 'aprovado' && video.status === 'pessoal' ? ['enviar'] : []), ...fazer, 'apagar'];
}

/** A frase que explica como está o vídeo (chave de painel.trabalhos.video.explicacao) */
export function situacaoDoVideo({ status, video }) {
  if (!video) return status === 'pendente' ? 'semVideoPendente' : 'semVideo';
  if (video.status === 'rejeitado') return 'rejeitado';
  if (status === 'pendente') return video.status === 'pendente' ? 'noPedido' : 'foraDoPedido';
  if (status === 'aprovado') return { pendente: 'pendente', aprovado: 'aprovado' }[video.status] ?? 'guardado';
  return 'junto';
}

/** Os ficheiros de um trabalho, para apagar com ele: o seu, a capa e os do vídeo */
export function ficheirosDoTrabalho(trabalho) {
  return [trabalho.url, trabalho.capa_url, ...ficheirosDoVideo(trabalho.video)].filter(Boolean);
}
export const ficheirosDoVideo = video => [video?.url, video?.url_pequeno].filter(Boolean);

/**
 * O trabalho onde se guarda o vídeo que se está a fazer:
 *   idPedido:     o trabalho de onde se abriu o criador ("Fazer vídeo")
 *   idsDoModelo:  os trabalhos e conteúdos que usam o modelo da cena
 * Sem pedido, é o trabalho da pessoa que tem esse modelo; null se não houver.
 */
export function trabalhoDaCena(trabalhos, { idPedido = null, idsDoModelo = [] } = {}) {
  return trabalhos.find(t => t.id_media_items === idPedido)
    ?? trabalhos.find(t => idsDoModelo.includes(t.id_media_items))
    ?? null;
}

/** O criador aberto para fazer o vídeo deste trabalho, e o trabalho aberto em "Os meus trabalhos" */
export const linkFazerVideo = id => `/painel/criador?trabalho=${id}`;
export const linkTrabalho = id => `/painel/trabalhos?ver=${id}`;

/** O id que vem no endereço (?trabalho=12); null se não for um número inteiro positivo */
export function idDoEndereco(valor) {
  return /^[1-9]\d{0,14}$/.test(valor ?? '') ? Number(valor) : null;
}

/* ─── Supabase (o cliente vem de quem chama) ─────────────────────── */

const doAutor = (sb, idUtilizador) => sb.from('media_items')
  .select(`id_media_items, titulo, tipo, url, status, estudio, created_at, ${COLUNAS_VIDEO}`)
  .eq('id_autor', idUtilizador).in('status', ['pessoal', 'pendente', 'aprovado', 'rejeitado']);

/**
 * Os trabalhos da pessoa com modelo 3D, cada um com o seu vídeo, do mais
 * recente para o mais antigo; null se a migração ainda não foi corrida.
 */
export async function trabalhosComModelo(sb, idUtilizador) {
  const { data, error } = await doAutor(sb, idUtilizador).order('created_at', { ascending: false });
  if (error) {
    if (semColunasDoVideo(error)) return null;
    throw error;
  }
  return juntarVideos(data ?? []).filter(i => i.tipo === 'modelo3d' && i.url);
}

/** Um trabalho como está agora (pode ter sido decidido entretanto); null se já não existir */
export async function trabalhoAgora(sb, idUtilizador, id) {
  const { data, error } = await doAutor(sb, idUtilizador).or(`id_media_items.eq.${id},id_trabalho.eq.${id}`);
  if (error) throw error;
  return juntarVideos(data ?? [])[0] ?? null;
}

/**
 * Guarda o endereço do vídeo no trabalho: cria a linha, ou troca o ficheiro
 * da que já existe. Devolve a linha com o estado que a base de dados lhe deu.
 */
export async function guardarVideo(sb, { trabalho, idUtilizador, url, urlPequeno = null }) {
  const ficheiros = { url, url_pequeno: urlPequeno, tipo: TIPO };
  const tabela = sb.from('media_items');
  const { data, error } = await (trabalho.video
    ? tabela.update(ficheiros).eq('id_media_items', trabalho.video.id_media_items)
    : tabela.insert({ ...ficheiros, id_trabalho: trabalho.id_media_items, id_autor: idUtilizador, status: 'pessoal' }))
    .select(`id_media_items, status, url, ${COLUNAS_VIDEO}`);
  if (error) throw error;
  return data?.[0] ?? null;
}
