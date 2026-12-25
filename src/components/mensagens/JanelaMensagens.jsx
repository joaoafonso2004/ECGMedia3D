'use client';

/**
 * A janela das mensagens (maquete A): o botão com o contador no canto e,
 * aberta, a lista de conversas, uma conversa ou a escolha da pessoa. A
 * página continua a funcionar por trás; no telemóvel, ocupa o ecrã todo.
 *
 * As mensagens novas chegam pelo tempo real do Supabase; sem ele, a lista
 * volta a ser pedida a cada 30 segundos. Sem a migração das mensagens
 * (20261225_mensagens.sql), nada disto aparece.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import {
  EVENTO_ABRIR_MENSAGENS, EVENTO_TRABALHO_MUDOU, contactosDoTrabalho, conversaCom, janela, listarConversas, pedidoPorAbrir, totalPorLer,
} from '@/lib/conversas';
import { EVENTO_NOTIFICACAO_NOVA } from '@/lib/notificacoes';
import { IDIOMA_PADRAO, idiomaDoLocale } from '@/lib/idiomas';
import { getLinhasTerminologia, resolverTermos } from '@/lib/terminologia';
import { IconeBalao, IconeFechar } from '@/components/Icones';
import { Cabeca, Vazio } from './pecas';
import Conversa from './Conversa';
import { Lista, Nova, ParaQuem } from './Listas';

const LISTA = { tipo: 'lista' };

/** Os termos de cada tipo de entidade, para os nomes das funções e do trabalho */
function useTermos(ligar) {
  const idioma = idiomaDoLocale(useLocale());
  const [linhas, setLinhas] = useState([]);
  useEffect(() => {
    if (!ligar) return;
    let ativo = true;
    const sb = createSupabaseBrowser();
    // Uma função que só tenha nome em português aparece com esse nome
    Promise.all([...new Set([IDIOMA_PADRAO, idioma])].map(i => getLinhasTerminologia(sb, i)))
      .then(r => { if (ativo) setLinhas(r.flat()); });
    return () => { ativo = false; };
  }, [ligar, idioma]);
  return useCallback(x => {
    const entidade = { id_entidade: x?.id_entidade, tipo: x?.tipo_entidade };
    return { ...resolverTermos(linhas, entidade, IDIOMA_PADRAO), ...resolverTermos(linhas, entidade, idioma) };
  }, [linhas, idioma]);
}

export default function JanelaMensagens({ eu }) {
  const texto = useTranslations('site.mensagens');
  const caminho = usePathname();
  const [conversas, setConversas] = useState(null); // null: por ler, ou a migração por correr
  const [aberta, setAberta] = useState(false);
  const [vista, setVista] = useState(LISTA);
  const [novas, setNovas] = useState([]);           // mensagens acabadas de chegar
  const [tempoReal, setTempoReal] = useState(null); // null a ligar, true ligado, false em baixo
  const botao = useRef(null);
  const caixa = useRef(null);
  const termosDe = useTermos(aberta);

  const carregar = useCallback(async () => {
    try {
      const lista = await listarConversas(createSupabaseBrowser());
      setConversas(lista);
      return lista;
    } catch (e) {
      console.error('Mensagens:', e.message); // fica o que já estava
      return null;
    }
  }, []);

  useEffect(() => {
    let ativo = true;
    listarConversas(createSupabaseBrowser())
      .then(l => { if (ativo) setConversas(l); })
      .catch(e => console.error('Mensagens:', e.message));
    return () => { ativo = false; };
  }, []);

  /* ─── Tempo real ─── */
  const disponivel = conversas !== null;
  useEffect(() => {
    if (!disponivel) return;
    const sb = createSupabaseBrowser();
    // Uma mensagem muda a conversa e a mensagem: a lista pede-se uma só vez
    let espera;
    const daquiAPouco = () => { clearTimeout(espera); espera = setTimeout(carregar, 200); };
    let caiu = false;
    const canal = sb.channel(`mensagens-${eu}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensagens' }, ({ new: m }) => {
        setNovas(n => [...n.slice(-50), m]);
        daquiAPouco();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversas' }, daquiAPouco)
      .subscribe(estado => {
        if (estado === 'SUBSCRIBED') {
          if (caiu) carregar(); // o que chegou enquanto a ligação esteve em baixo
          caiu = false;
          setTempoReal(true);
        } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(estado)) {
          caiu = true;
          setTempoReal(false);
        }
      });
    return () => { clearTimeout(espera); sb.removeChannel(canal); };
  }, [disponivel, eu, carregar]);

  useEffect(() => {
    if (!disponivel) return;
    const t = tempoReal === false ? setInterval(carregar, 30_000) : null;
    window.addEventListener('focus', carregar);
    return () => { clearInterval(t); window.removeEventListener('focus', carregar); };
  }, [disponivel, tempoReal, carregar]);

  // O estado do trabalho de que se fala: mudado nesta página, ou por outra pessoa (chega um aviso).
  // O aviso de uma mensagem não conta: essa já vem pelo tempo real.
  useEffect(() => {
    if (!disponivel) return;
    const aoNotificar = e => { if (e.detail?.tipo !== 'mensagem_nova') carregar(); };
    window.addEventListener(EVENTO_TRABALHO_MUDOU, carregar);
    window.addEventListener(EVENTO_NOTIFICACAO_NOVA, aoNotificar);
    return () => {
      window.removeEventListener(EVENTO_TRABALHO_MUDOU, carregar);
      window.removeEventListener(EVENTO_NOTIFICACAO_NOVA, aoNotificar);
    };
  }, [disponivel, carregar]);

  /* ─── O que está aberto ─── */
  // A conversa aberta segue a lista: o estado do trabalho, o "Lida" e se ainda se pode escrever
  const conversa = useMemo(() => {
    if (vista.tipo !== 'conversa') return null;
    const { id_conversa: id } = vista.conversa;
    return conversas?.find(c => c.id_conversa === id && id != null) ?? vista.conversa;
  }, [vista, conversas]);

  // O sino e as páginas sabem se há mensagens e que conversa se está a ver
  useEffect(() => {
    janela.mudar({ disponivel, aberta: disponivel && aberta, conversa: aberta ? conversa?.id_conversa ?? null : null });
    // O aviso do sino e a barra de guardar afastam-se do botão (globals.css)
    if (disponivel) document.documentElement.dataset.mensagens = aberta ? 'aberta' : 'fechada';
  }, [disponivel, aberta, conversa]);
  useEffect(() => () => {
    janela.fechar();
    delete document.documentElement.dataset.mensagens;
  }, []);

  const fechar = useCallback(() => {
    setAberta(false);
    setVista(v => (v.tipo === 'conversa' ? v : LISTA)); // voltar a abrir continua a conversa
    requestAnimationFrame(() => botao.current?.focus());
  }, []);

  // O botão some-se por trás da janela no telemóvel: seguir para uma página fecha-a
  const [paginaVista, setPaginaVista] = useState(caminho);
  if (paginaVista !== caminho) {
    setPaginaVista(caminho);
    if (aberta && window.matchMedia('(max-width: 639px)').matches) setAberta(false);
  }

  useEffect(() => {
    if (aberta && !caixa.current?.contains(document.activeElement)) caixa.current?.focus();
  }, [aberta, vista.tipo]);

  const abrirConversa = c => setVista({ tipo: 'conversa', conversa: c });

  /** A conversa com uma pessoa: a que já existe, ou uma por começar */
  const conversarCom = useCallback((pessoa, lista) => {
    setVista({ tipo: 'conversa', conversa: conversaCom(lista, pessoa) ?? { ...pessoa, id_conversa: null, aberta: true, por_ler: 0, visto_outro: 0 } });
  }, []);

  /* ─── Pedidos das outras páginas (abrirMensagens) ─── */
  useEffect(() => {
    if (!disponivel) return;
    async function aoAbrir({ detail }) {
      const lista = (await carregar()) ?? [];
      setAberta(true);
      if (detail?.conversa) {
        const c = lista?.find(x => Number(x.id_conversa) === Number(detail.conversa));
        setVista(c ? { tipo: 'conversa', conversa: c } : LISTA);
      } else if (detail?.trabalho) {
        const { id, titulo, estado, modulo, capa, meu } = detail.trabalho;
        setVista({ tipo: 'espera' });
        try {
          const pessoas = (await contactosDoTrabalho(createSupabaseBrowser(), id))
            .map(p => ({
              ...p, id_outro: p.id_utilizador, id_trabalho: id, trabalho_titulo: titulo,
              trabalho_estado: estado, trabalho_modulo: modulo, trabalho_capa: capa, trabalho_meu: meu,
            }));
          if (pessoas.length === 1) conversarCom(pessoas[0], lista);
          else setVista({ tipo: 'paraQuem', titulo, pessoas });
        } catch (e) {
          console.error('Mensagens:', e.message);
          setVista({ tipo: 'erro' });
        }
      }
    }
    const espera = pedidoPorAbrir();
    if (espera) aoAbrir({ detail: espera });
    window.addEventListener(EVENTO_ABRIR_MENSAGENS, aoAbrir);
    return () => window.removeEventListener(EVENTO_ABRIR_MENSAGENS, aoAbrir);
  }, [disponivel, carregar, conversarCom]);

  if (!disponivel) return null;

  const porLer = totalPorLer(conversas);
  const paraALista = () => setVista(LISTA);
  const comum = { onFechar: fechar, onVoltar: paraALista };

  return (
    <>
      {aberta && (
        <section
          ref={caixa}
          role="dialog"
          aria-label={texto('titulo')}
          tabIndex={-1}
          // Escape fecha só esta janela, e não a que estiver aberta na página por trás
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } }}
          className="fixed inset-0 z-[55] flex h-dvh flex-col bg-superficie text-tinta outline-none
                     sm:inset-auto sm:bottom-[92px] sm:right-6 sm:h-[584px] sm:max-h-[calc(100dvh-108px)] sm:w-[384px]
                     sm:overflow-hidden sm:rounded-2xl sm:border sm:border-linha-2 sm:shadow-2xl sm:shadow-tinta/20"
        >
          {vista.tipo === 'conversa' ? (
            <Conversa
              key={conversa.id_conversa ?? `${conversa.id_outro}-${conversa.id_trabalho ?? ''}`}
              eu={eu}
              conversa={conversa}
              novas={novas}
              termos={termosDe(conversa)}
              onEnviada={async id => {
                const lista = await carregar();
                const c = lista?.find(x => Number(x.id_conversa) === Number(id));
                // Uma conversa que acabou de nascer passa a ser a da lista (se ainda for a que está aberta)
                if (c) setVista(v => (v.tipo === 'conversa' && v.conversa.id_conversa == null && v.conversa.id_outro === c.id_outro ? { tipo: 'conversa', conversa: c } : v));
              }}
              onLida={carregar}
              onTrabalho={t => conversarCom({ ...conversa, ...t }, conversas)}
              {...comum}
            />
          ) : vista.tipo === 'nova' ? (
            <Nova termosDe={termosDe} onEscolher={p => conversarCom({ ...p, id_outro: p.id_utilizador }, conversas)} {...comum} />
          ) : vista.tipo === 'paraQuem' ? (
            <ParaQuem titulo={vista.titulo} pessoas={vista.pessoas} onEscolher={p => conversarCom(p, conversas)} {...comum} />
          ) : vista.tipo === 'lista' ? (
            <Lista conversas={conversas} termosDe={termosDe} onAbrir={abrirConversa} onNova={() => setVista({ tipo: 'nova' })} onFechar={fechar} />
          ) : (
            <><Cabeca {...comum} titulo={texto('titulo')} /><Vazio>{vista.tipo === 'erro' ? texto('erros.geral') : texto('aCarregar')}</Vazio></>
          )}
        </section>
      )}

      <button
        ref={botao}
        type="button"
        onClick={() => { if (aberta) fechar(); else { setAberta(true); carregar(); } }}
        aria-expanded={aberta}
        aria-label={aberta ? texto('fechar') : porLer > 0 ? texto('porLer', { n: porLer }) : texto('titulo')}
        className="fixed bottom-4 right-4 z-[45] grid size-14 place-items-center rounded-full bg-acao text-white shadow-lg shadow-tinta/20
                   transition-colors hover:bg-acao-escuro focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-acao
                   sm:bottom-6 sm:right-6 print:hidden"
      >
        {aberta ? <IconeFechar tamanho={22} /> : <IconeBalao tamanho={24} />}
        {!aberta && porLer > 0 && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-6 min-w-6 rounded-full bg-ecgm-r px-1.5 text-center text-[13px] font-semibold leading-6 text-white ring-2 ring-papel">
            {porLer > 99 ? '99+' : porLer}
          </span>
        )}
      </button>
    </>
  );
}
