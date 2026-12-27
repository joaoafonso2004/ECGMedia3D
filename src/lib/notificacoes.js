/**
 * Funções partilhadas do sistema de notificações.
 * As notificações são criadas pela base de dados (trigger em media_items);
 * aqui só se lêem, marcam como lidas e apagam.
 *
 * Cada uma traz os dados de que fala (quem enviou, o trabalho, o módulo e o
 * motivo), para o texto ser escrito no idioma escolhido. A base de dados
 * também guarda o texto em português, que serve quando não há dados.
 */

export const NOTIFICACOES_POR_PAGINA = 20;

/** Evento de janela emitido pelo sino quando chega uma notificação em tempo real. */
export const EVENTO_NOTIFICACAO_NOVA = 'notificacoes:nova';

/** Evento de janela emitido pelo sino quando volta a ler tudo, porque pode ter perdido alguma notificação. */
export const EVENTO_NOTIFICACOES_RELIDAS = 'notificacoes:relidas';

/** As cores de cada tipo (os nomes estão nas mensagens, em painel.notificacoes.tipos) */
export const TIPOS_NOTIFICACAO = {
  submissao_pendente: { cor: 'text-yellow-400', fundo: 'bg-yellow-500/10' },
  conteudo_aprovado:  { cor: 'text-green-400',  fundo: 'bg-green-500/10'  },
  conteudo_rejeitado: { cor: 'text-red-400',    fundo: 'bg-red-500/10'    },
  conteudo_removido:  { cor: 'text-cinza',      fundo: 'bg-mosaico'       },
  mensagem_nova:      { cor: 'text-acao',       fundo: 'bg-acao/10'       },
};

const CAMPOS = 'id_notificacao, tipo, titulo, mensagem, link, id_media_items, lida, created_at';
/** A coluna da migração 20261214_avisos_traduzidos.sql; enquanto não for corrida, a lista vem sem ela */
let camposExtra = ', dados';

export async function listarNotificacoes(supabase, userId, { limite = NOTIFICACOES_POR_PAGINA, desde = 0, apenasNaoLidas = false } = {}) {
  const pedir = extra => {
    const query = supabase
      .from('notificacoes')
      .select(CAMPOS + extra)
      .eq('id_destinatario', userId)
      .order('created_at', { ascending: false })
      .range(desde, desde + limite - 1);
    return apenasNaoLidas ? query.eq('lida', false) : query;
  };

  // Guarda-se o que este pedido usou: a página e o sino pedem ao mesmo tempo,
  // e o primeiro a falhar já mudou camposExtra quando o segundo falha.
  const extra = camposExtra;
  let { data, error } = await pedir(extra);
  if (error && extra && /\bdados\b/.test(error.message)) {
    camposExtra = '';
    ({ data, error } = await pedir(''));
  }
  if (error) throw error;
  return data ?? [];
}

/**
 * O título e a mensagem de uma notificação, no idioma escolhido.
 *   texto:     as mensagens de painel.notificacoes
 *   semTitulo: como se chama um trabalho sem título
 * Sem dados (antes da migração, ou um texto que a base de dados não
 * conseguiu separar), aparece o que ficou guardado, em português.
 */
export function textoDaNotificacao(n, texto, semTitulo) {
  const d = n.dados;
  if (!d || !(n.tipo in TIPOS_NOTIFICACAO)) return { titulo: n.titulo, mensagem: n.mensagem };
  if (n.tipo === 'mensagem_nova') {
    const valores = { n: d.n ?? 1, autor: d.autor ?? texto('textos.umAutor'), texto: d.texto ?? '' };
    return { titulo: texto('textos.mensagem_nova.titulo', valores), mensagem: texto('textos.mensagem_nova.mensagem', valores) };
  }
  const tipo = d.sem_gestor ? 'sem_gestor' : n.tipo;
  return {
    titulo: texto(`textos.${tipo}.titulo`),
    mensagem: texto(`textos.${tipo}.mensagem`, {
      comVideo: d.video ? 'sim' : 'nao', // o aviso é só sobre o vídeo do trabalho
      autor: d.autor ?? texto('textos.umAutor'),
      trabalho: d.trabalho ?? semTitulo,
      modulo: d.modulo ?? '', comModulo: d.modulo ? 'sim' : 'nao',
      motivo: d.motivo ?? '', comMotivo: d.motivo ? 'sim' : 'nao',
    }),
  };
}

export async function contarNaoLidas(supabase, userId) {
  const { count, error } = await supabase
    .from('notificacoes')
    .select('id_notificacao', { count: 'exact', head: true })
    .eq('id_destinatario', userId)
    .eq('lida', false);

  if (error) throw error;
  return count ?? 0;
}

export async function marcarComoLida(supabase, idNotificacao) {
  const { error } = await supabase
    .from('notificacoes')
    .update({ lida: true })
    .eq('id_notificacao', idNotificacao);

  if (error) throw error;
}

export async function marcarTodasComoLidas(supabase, userId) {
  const { error } = await supabase
    .from('notificacoes')
    .update({ lida: true })
    .eq('id_destinatario', userId)
    .eq('lida', false);

  if (error) throw error;
}

export async function apagarNotificacao(supabase, idNotificacao) {
  const { error } = await supabase
    .from('notificacoes')
    .delete()
    .eq('id_notificacao', idNotificacao);

  if (error) throw error;
}

/**
 * "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias" ou a data · "5 min ago"…
 *   texto:   as mensagens de painel.notificacoes
 *   formato: o useFormatter() do next-intl
 */
export function tempoRelativo(data, texto, formato) {
  const segundos = Math.floor((Date.now() - new Date(data).getTime()) / 1000);
  if (segundos < 60) return texto('ha.agora');

  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return texto('ha.minutos', { n: minutos });

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return texto('ha.horas', { n: horas });

  const dias = Math.floor(horas / 24);
  if (dias === 1) return texto('ha.ontem');
  if (dias < 7) return texto('ha.dias', { n: dias });

  return formato.dateTime(new Date(data), { day: 'numeric', month: 'short' });
}
