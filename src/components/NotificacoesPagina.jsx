'use client';

/** Histórico das notificações, em páginas. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import {
  EVENTO_NOTIFICACAO_NOVA,
  EVENTO_NOTIFICACOES_RELIDAS,
  NOTIFICACOES_POR_PAGINA,
  TIPOS_NOTIFICACAO,
  apagarNotificacao,
  listarNotificacoes,
  marcarComoLida,
  marcarTodasComoLidas,
  tempoRelativo,
  textoDaNotificacao,
} from '@/lib/notificacoes';
import { seguirNotificacao } from '@/lib/conversas';
import { IconTipoNotificacao } from './NotificacoesSino';

/**
 * Histórico completo de notificações (a página /painel/notificacoes).
 */
export default function NotificacoesPagina({ accent = '#12616d' }) {
  const texto = useTranslations('painel.notificacoes');
  const geral = useTranslations('painel.geral');
  const comum = useTranslations('comum');
  const formato = useFormatter();
  const router = useRouter();
  const [userId, setUserId] = useState(null);
  const [filtro, setFiltro] = useState('todas'); // 'todas' | 'nao_lidas'
  const [lista, setLista] = useState([]);
  const [loading, setLoading] = useState(true);
  const [aCarregarMais, setACarregarMais] = useState(false);
  const [haMais, setHaMais] = useState(false);
  const [erro, setErro] = useState(false);
  const quantas = useRef(0); // as que já estão na lista, para não encolher ao atualizar

  const carregar = useCallback(async (id, modo) => {
    try {
      const dados = await listarNotificacoes(createSupabaseBrowser(), id, {
        apenasNaoLidas: modo === 'nao_lidas',
      });
      setLista(dados);
      setHaMais(dados.length === NOTIFICACOES_POR_PAGINA);
      setErro(false);
    } catch (e) {
      setErro(true);
      console.error('Notificações:', e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    createSupabaseBrowser().auth.getUser().then(({ data: { user } }) => {
      if (user) setUserId(user.id);
    });
  }, []);

  useEffect(() => { quantas.current = lista.length; }, [lista]);

  // Carrega a lista sempre que muda o filtro e quando o sino avisa que há novidades.
  // Só conta a resposta ao último pedido; as de um filtro antigo ignoram-se.
  useEffect(() => {
    if (!userId) return;
    let ultimo = 0;
    quantas.current = 0;

    async function ler() {
      const pedido = ++ultimo;
      const limite = Math.max(NOTIFICACOES_POR_PAGINA, quantas.current);
      try {
        const dados = await listarNotificacoes(createSupabaseBrowser(), userId, {
          limite,
          apenasNaoLidas: filtro === 'nao_lidas',
        });
        if (pedido !== ultimo) return;
        setLista(dados);
        setHaMais(dados.length === limite);
        setErro(false);
      } catch (e) {
        if (pedido !== ultimo) return;
        setErro(quantas.current === 0); // se falhar a atualizar, fica a lista que já se via
        console.error('Notificações:', e.message);
      }
      setLoading(false);
    }

    ler();
    window.addEventListener(EVENTO_NOTIFICACAO_NOVA, ler);
    window.addEventListener(EVENTO_NOTIFICACOES_RELIDAS, ler);
    return () => {
      ultimo = -1;
      window.removeEventListener(EVENTO_NOTIFICACAO_NOVA, ler);
      window.removeEventListener(EVENTO_NOTIFICACOES_RELIDAS, ler);
    };
  }, [userId, filtro]);

  async function carregarMais() {
    setACarregarMais(true);
    try {
      const dados = await listarNotificacoes(createSupabaseBrowser(), userId, {
        desde: lista.length,
        apenasNaoLidas: filtro === 'nao_lidas',
      });
      setLista(prev => [...prev, ...dados]);
      setHaMais(dados.length === NOTIFICACOES_POR_PAGINA);
    } catch (e) {
      console.error('Notificações:', e.message);
    } finally {
      setACarregarMais(false);
    }
  }

  async function abrir(n) {
    if (!n.lida) {
      setLista(prev => prev.map(x => x.id_notificacao === n.id_notificacao ? { ...x, lida: true } : x));
      try { await marcarComoLida(createSupabaseBrowser(), n.id_notificacao); } catch {}
    }
    seguirNotificacao(n, link => router.push(link));
  }

  async function alternarLida(n) {
    const supabase = createSupabaseBrowser();
    const novoValor = !n.lida;
    setLista(prev => prev.map(x => x.id_notificacao === n.id_notificacao ? { ...x, lida: novoValor } : x));
    const { error } = await supabase
      .from('notificacoes')
      .update({ lida: novoValor })
      .eq('id_notificacao', n.id_notificacao);
    if (error) carregar(userId, filtro);
  }

  async function apagar(n) {
    setLista(prev => prev.filter(x => x.id_notificacao !== n.id_notificacao));
    try {
      await apagarNotificacao(createSupabaseBrowser(), n.id_notificacao);
    } catch (e) {
      console.error('Notificações:', e.message);
      carregar(userId, filtro);
    }
  }

  async function lerTodas() {
    try {
      await marcarTodasComoLidas(createSupabaseBrowser(), userId);
      carregar(userId, filtro);
    } catch (e) {
      console.error('Notificações:', e.message);
    }
  }

  const temNaoLidas = lista.some(n => !n.lida);

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-tinta">{texto('titulo')}</h1>
          <p className="text-sm text-cinza mt-1">{texto('descricao')}</p>
        </div>
        <button
          type="button"
          onClick={lerTodas}
          disabled={!temNaoLidas}
          className="h-9 px-4 rounded-lg border border-linha text-sm font-medium text-tinta-2 hover:bg-papel hover:text-tinta transition disabled:opacity-30 disabled:cursor-default shrink-0"
        >
          {texto('marcarTodas')}
        </button>
      </div>

      <div className="flex items-center gap-6 mb-6 border-b border-linha">
        {[['todas', texto('todas')], ['nao_lidas', texto('porLer')]].map(([valor, label]) => (
          <button
            key={valor}
            onClick={() => {
              if (valor === filtro) return;
              setLoading(true);
              setFiltro(valor);
            }}
            className={`pb-3.5 px-1 text-sm font-medium transition-all relative
              ${filtro === valor ? '' : 'text-cinza hover:text-tinta-2'}`}
            style={filtro === valor ? { color: accent } : undefined}
          >
            {label}
            {filtro === valor && (
              <span className="absolute bottom-0 left-0 w-full h-0.5 rounded-t-full" style={{ backgroundColor: accent }} />
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-20 text-center text-sm text-cinza/80">{texto('aCarregar')}</p>
      ) : erro ? (
        <p className="py-20 text-center text-sm text-ecgm-r">{texto('erro')}</p>
      ) : lista.length === 0 ? (
        <div className="rounded-xl border border-linha bg-superficie py-20 text-center">
          <p className="text-lg font-semibold text-tinta">
            {filtro === 'nao_lidas' ? texto('tudoLido') : texto('vazio')}
          </p>
          <p className="text-sm text-cinza mt-2">{texto('vazioTexto')}</p>
        </div>
      ) : (
        <>
          <ul className="rounded-xl border border-linha bg-superficie divide-y divide-linha overflow-hidden">
            {lista.map(n => {
              const { titulo, mensagem } = textoDaNotificacao(n, texto, comum('semTitulo'));
              return (
              <li key={n.id_notificacao} className={`group flex flex-wrap items-start gap-x-3 gap-y-1 px-5 py-4 sm:flex-nowrap ${n.lida ? '' : 'bg-papel'}`}>
                <IconTipoNotificacao tipo={n.tipo} />
                <button type="button" onClick={() => abrir(n)} className="flex-1 min-w-0 basis-0 text-left">
                  <span className="flex items-center gap-2">
                    <span className={`text-sm ${n.lida ? 'text-tinta-2' : 'text-tinta font-medium'}`}>{titulo}</span>
                    <span className={`text-[10px] uppercase tracking-wider font-semibold ${TIPOS_NOTIFICACAO[n.tipo]?.cor ?? 'text-cinza'}`}>
                      {n.tipo in TIPOS_NOTIFICACAO && texto(`tipos.${n.tipo}`)}
                    </span>
                  </span>
                  {mensagem && <span className="block text-sm text-cinza mt-1 leading-relaxed">{mensagem}</span>}
                  <span className="block text-xs text-cinza/80 mt-1.5">
                    {tempoRelativo(n.created_at, texto, formato)} · {formato.dateTime(new Date(n.created_at), { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                </button>
                <div className="flex w-full shrink-0 items-center justify-end gap-1 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => alternarLida(n)}
                    className="h-8 px-2.5 rounded-md text-xs text-cinza hover:bg-papel hover:text-tinta transition"
                  >
                    {n.lida ? texto('marcarPorLer') : texto('marcarLida')}
                  </button>
                  <button
                    type="button"
                    onClick={() => apagar(n)}
                    className="h-8 w-8 flex items-center justify-center rounded-md text-cinza hover:bg-ecgm-r/10 hover:text-ecgm-r transition"
                    title={texto('apagar')}
                    aria-label={texto('apagar')}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </li>
              );
            })}
          </ul>

          {haMais && (
            <div className="flex justify-center mt-6">
              <button
                type="button"
                onClick={carregarMais}
                disabled={aCarregarMais}
                className="h-9 px-5 rounded-lg border border-linha text-sm text-tinta-2 hover:bg-papel hover:text-tinta transition disabled:opacity-50"
              >
                {aCarregarMais ? geral('aCarregar') : geral('carregarMais')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
