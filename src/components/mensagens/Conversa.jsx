'use client';

/* Uma conversa: a faixa do trabalho (se for sobre um), os balões e o campo para escrever */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import {
  MAX_MENSAGEM, MENSAGENS_POR_PAGINA, chaveDoErro, enviarMensagem, juntarMensagens, linkDoTrabalho,
  listarMensagens, marcarConversaLida, porDia, trabalhosEmComum, ultimaLida,
} from '@/lib/conversas';
import { minuscula } from '@/lib/terminologia';
import { IconeCubo, IconeEnviar } from '@/components/Icones';
import { Avatar, Cabeca, MiniCapa, Rolar, SO_ICONE, Vazio, useFuncao } from './pecas';

/** O trabalho de que se fala, com o estado e o motivo da rejeição */
function Faixa({ conversa: c, termos }) {
  const texto = useTranslations('site.mensagens');
  const { genero } = termos.trabalho;
  const link = linkDoTrabalho(c);
  const estado = c.trabalho_estado && texto(`estados.${c.trabalho_estado}`, { genero });
  return (
    <div className="flex shrink-0 items-center gap-2.5 border-b border-linha bg-papel px-4 py-2">
      <MiniCapa capa={c.trabalho_capa} />
      <div className="min-w-0 flex-1 leading-snug">
        <b className="block truncate text-[13.5px] font-medium">{c.trabalho_titulo}</b>
        {(c.trabalho_modulo || estado) && <span className="block truncate text-[12.5px] text-cinza">{[c.trabalho_modulo, estado].filter(Boolean).join(' · ')}</span>}
        {c.trabalho_motivo && <span className="line-clamp-2 text-[12.5px] text-tinta-2">{texto('motivo', { motivo: c.trabalho_motivo })}</span>}
      </div>
      {link && c.id_conversa && (
        <Link href={link} className="shrink-0 text-[13px] font-medium text-acao hover:underline">{c.trabalho_meu ? texto('verTrabalho') : texto('abrirTrabalho')}</Link>
      )}
    </div>
  );
}

/** Numa conversa geral: escolher um trabalho para falar sobre ele */
function EscolherTrabalho({ conversa, termos, onEscolher, onVoltar, onFechar }) {
  const texto = useTranslations('site.mensagens');
  const comum = useTranslations('comum');
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(false);
  const { singular, plural, genero } = termos.trabalho;
  useEffect(() => {
    let ativo = true;
    trabalhosEmComum(createSupabaseBrowser(), conversa)
      .then(r => { if (ativo) setLista(r); })
      .catch(e => { console.error('Mensagens:', e.message); if (ativo) setErro(true); });
    return () => { ativo = false; };
  }, [conversa]);
  return (
    <>
      <Cabeca titulo={texto('escolher', { trabalho: minuscula(singular), genero })} onVoltar={onVoltar} onFechar={onFechar} />
      {!lista?.length ? (
        <Vazio>{erro ? texto('erros.geral') : lista ? texto('semTrabalhos', { trabalhos: minuscula(plural), nome: conversa.nome }) : texto('aCarregar')}</Vazio>
      ) : (
        <Rolar className="px-1.5 py-2">
          <ul>
            {lista.map(t => (
              <li key={t.id_trabalho}>
                <button type="button" onClick={() => onEscolher(t)} className="flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition hover:bg-papel focus-visible:bg-papel">
                  <MiniCapa capa={t.capa} />
                  <span className="min-w-0 leading-snug">
                    <span className="block truncate text-[14.5px] font-medium">{t.titulo || comum('semTitulo')}</span>
                    <span className="block truncate text-[12.5px] text-cinza">{[t.modulo, t.estado && texto(`estados.${t.estado}`, { genero })].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Rolar>
      )}
    </>
  );
}

export default function Conversa({ eu, conversa: c, novas, termos, onEnviada, onLida, onTrabalho, onVoltar, onFechar }) {
  const texto = useTranslations('site.mensagens');
  const comum = useTranslations('comum');
  const formato = useFormatter();
  const agora = useNow({ updateInterval: 60_000 });
  const funcaoDe = useFuncao();
  const id = c.id_conversa;
  const [guardadas, setGuardadas] = useState(id ? null : []); // null: a carregar
  const [haMais, setHaMais] = useState(false);
  const [escrita, setEscrita] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState(null);
  const [aEscolher, setAEscolher] = useState(false);
  const fundo = useRef(null);
  const campo = useRef(null);

  const mensagens = useMemo(
    () => juntarMensagens(guardadas ?? [], novas.filter(m => id && Number(m.id_conversa) === Number(id))),
    [guardadas, novas, id],
  );

  const pedir = useCallback(async antesDe => {
    try {
      const r = await listarMensagens(createSupabaseBrowser(), id, { antesDe });
      setGuardadas(g => juntarMensagens(g ?? [], r));
      if (antesDe !== undefined) setHaMais(r.length === MENSAGENS_POR_PAGINA);
      setErro(null);
    } catch (e) {
      console.error('Mensagens:', e.message);
      setErro('geral');
    }
  }, [id]);

  useEffect(() => { if (id) Promise.resolve(null).then(pedir); }, [id, pedir]);
  const ultima = mensagens.at(-1);
  // Sem tempo real, a lista diz que há uma mensagem que aqui ainda não está
  const falta = Boolean(id && ultima) && Number(c.ultima_id ?? 0) > Number(ultima.id_mensagem);
  useEffect(() => { if (falta) Promise.resolve().then(pedir); }, [falta, pedir]);

  // Ver a conversa marca-a como lida até à última que aqui está, mas só com o separador à frente
  const porVer = Boolean(id && ultima) && (c.por_ler > 0 || ultima.id_autor !== eu);
  const vista = useRef(null);
  useEffect(() => {
    if (!porVer) return;
    const chave = Number(ultima.id_mensagem);
    async function marcar() {
      if (document.visibilityState !== 'visible' || vista.current === chave) return;
      vista.current = chave;
      try { await marcarConversaLida(createSupabaseBrowser(), id, chave); onLida(); } catch (e) { vista.current = null; console.error('Mensagens:', e.message); }
    }
    marcar();
    document.addEventListener('visibilitychange', marcar);
    return () => document.removeEventListener('visibilitychange', marcar);
  }, [porVer, ultima, id, onLida]);

  // Ao carregar as anteriores, o que se estava a ler fica no mesmo sítio
  const primeira = mensagens[0]?.id_mensagem;
  const ateAoFundo = useRef(null);
  useLayoutEffect(() => {
    if (ateAoFundo.current === null || !fundo.current) return;
    fundo.current.scrollTop = fundo.current.scrollHeight - ateAoFundo.current;
    ateAoFundo.current = null;
  }, [primeira]);
  function verAnteriores() {
    ateAoFundo.current = fundo.current.scrollHeight - fundo.current.scrollTop;
    pedir(primeira);
  }

  // Fica no fim quando chega uma mensagem
  useLayoutEffect(() => {
    if (fundo.current) fundo.current.scrollTop = fundo.current.scrollHeight;
  }, [ultima?.id_mensagem, aEscolher]);

  // No computador, o campo fica pronto a escrever (no telemóvel, abriria logo o teclado)
  useEffect(() => {
    if (!aEscolher && window.matchMedia('(pointer: fine)').matches) campo.current?.focus();
  }, [aEscolher]);

  // O campo cresce com o texto, até cinco linhas
  useLayoutEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 128)}px`;
  }, [escrita, aEscolher]);

  async function enviar(e) {
    e?.preventDefault();
    const limpo = escrita.trim();
    if (!limpo || aEnviar) return;
    setAEnviar(true);
    setErro(null);
    try {
      const r = await enviarMensagem(createSupabaseBrowser(), c, limpo);
      setGuardadas(g => juntarMensagens(g ?? [], [{ id_mensagem: r.id_mensagem, id_autor: eu, texto: limpo, criada_em: new Date().toISOString() }]));
      setEscrita('');
      onEnviada(r.id_conversa);
    } catch (falha) {
      setErro(chaveDoErro(falha)); // o que se escreveu fica no campo
    } finally {
      setAEnviar(false);
      campo.current?.focus();
    }
  }

  if (aEscolher) {
    return (
      <EscolherTrabalho
        conversa={c}
        termos={termos}
        onVoltar={() => setAEscolher(false)}
        onFechar={onFechar}
        onEscolher={t => onTrabalho({
          id_trabalho: t.id_trabalho, trabalho_titulo: t.titulo || comum('semTitulo'), trabalho_estado: t.estado,
          trabalho_modulo: t.modulo, trabalho_capa: t.capa, trabalho_meu: t.meu, trabalho_motivo: null,
        })}
      />
    );
  }

  const nomeDoDia = d => {
    const dia = x => formato.dateTime(x, { year: 'numeric', month: 'numeric', day: 'numeric' });
    if (dia(new Date(d)) === dia(agora)) return texto('hoje');
    if (dia(new Date(d)) === dia(new Date(agora - 86_400_000))) return texto('ontem');
    return formato.dateTime(new Date(d), { weekday: 'long', day: 'numeric', month: 'long' });
  };
  const lida = ultimaLida(mensagens, eu, c.visto_outro);
  const funcao = funcaoDe(c, termos);
  const { singular, genero } = termos.trabalho;

  return (
    <>
      <Cabeca onVoltar={onVoltar} onFechar={onFechar}>
        <Avatar nome={c.nome} pequeno />
        <div className="min-w-0 flex-1 leading-snug">
          <h2 className="truncate text-[15px] font-semibold">{c.nome}</h2>
          {funcao && <p className="truncate text-[12.5px] text-cinza">{funcao}</p>}
        </div>
      </Cabeca>
      {c.trabalho_titulo && <Faixa conversa={c} termos={termos} />}

      <Rolar ref={fundo} className="px-4 py-3 [overflow-anchor:none]">
        {guardadas === null ? (
          <p className="py-8 text-center text-sm text-cinza">{erro ? texto(`erros.${erro}`) : texto('aCarregar')}</p>
        ) : mensagens.length === 0 ? (
          <p className="py-8 text-center text-sm text-cinza">{texto('primeira', { nome: c.nome })}</p>
        ) : (
          <>
            {haMais && (
              <button type="button" onClick={verAnteriores} className="mx-auto mb-2 block text-[13px] font-medium text-acao hover:underline">
                {texto('anteriores')}
              </button>
            )}
            <div role="log" aria-live="polite" className="flex flex-col">
              {porDia(mensagens, nomeDoDia).map(({ dia, mensagens: doDia }) => (
                <section key={`${dia}-${doDia[0].id_mensagem}`} className="flex flex-col">
                  <h3 className="py-2 text-center text-xs font-medium text-cinza first-letter:uppercase">{dia}</h3>
                  {doDia.map(m => {
                    const meu = m.id_autor === eu;
                    return (
                      <div key={m.id_mensagem} className={`max-w-[80%] ${meu ? 'self-end' : 'self-start'}`}>
                        <p className={`w-fit whitespace-pre-wrap rounded-[14px] px-3 py-2 text-[14.5px] leading-snug [overflow-wrap:anywhere]
                          ${meu ? 'ml-auto bg-acao text-white dark:bg-acao-escuro' : 'bg-mosaico text-tinta'}`}>{m.texto}</p>
                        <span className={`mx-1 mb-1.5 mt-0.5 block text-[11.5px] text-cinza ${meu ? 'text-right' : ''}`}>
                          <time dateTime={m.criada_em}>{formato.dateTime(new Date(m.criada_em), { hour: '2-digit', minute: '2-digit' })}</time>
                          {m.id_mensagem === lida && ` · ${texto('lida')}`}
                        </span>
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
          </>
        )}
      </Rolar>

      {c.aberta ? (
        <form onSubmit={enviar} className="shrink-0 border-t border-linha px-3 py-2.5 pb-[max(10px,env(safe-area-inset-bottom))]">
          {erro && guardadas !== null && <p role="alert" className="px-1 pb-2 text-[13px] text-ecgm-r">{texto(`erros.${erro}`)}</p>}
          <div className="flex items-end gap-2">
            {!c.trabalho_titulo && (
              <button type="button" onClick={() => setAEscolher(true)} className={`${SO_ICONE} size-10`}
                aria-label={texto('falarSobre', { trabalho: minuscula(singular), genero })} title={texto('falarSobre', { trabalho: minuscula(singular), genero })}>
                <IconeCubo tamanho={19} />
              </button>
            )}
            <textarea
              ref={campo}
              rows={1}
              value={escrita}
              maxLength={MAX_MENSAGEM}
              enterKeyHint="send"
              onChange={e => setEscrita(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) enviar(e); }}
              aria-label={texto('escreve')}
              placeholder={texto('escreve')}
              className="min-h-10 min-w-0 flex-1 resize-none rounded-[10px] border border-linha-2 bg-papel px-3 py-[9px] text-[14.5px] leading-snug text-tinta
                         placeholder:text-cinza focus:border-acao focus:outline-none focus:ring-3 focus:ring-acao/15 max-sm:text-base"
            />
            <button type="submit" disabled={!escrita.trim() || aEnviar} aria-label={texto('enviar')}
              className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-acao text-white transition hover:bg-acao-escuro disabled:opacity-40">
              <IconeEnviar tamanho={18} />
            </button>
          </div>
        </form>
      ) : (
        <p className="shrink-0 border-t border-linha bg-papel px-4 py-3 text-center text-[13px] text-cinza">{texto('soLeitura')}</p>
      )}
    </>
  );
}
