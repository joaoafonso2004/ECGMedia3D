'use client';

/* As listas da janela: as conversas, com quem começar uma, e com quem falar sobre um trabalho */

import { useEffect, useMemo, useState } from 'react';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { agruparContactos, listarContactos, procurar } from '@/lib/conversas';
import { IconeBalao, IconeCubo, IconeEscrever, IconePessoa } from '@/components/Icones';
import { Avatar, Cabeca, Procura, Rolar, SO_ICONE, Vazio, useFuncao } from './pecas';

const LINHA = 'flex w-full gap-3 rounded-[10px] px-2.5 py-2.5 text-left transition hover:bg-papel focus-visible:bg-papel';

/** "14:32", "Ontem", "seg." ou "3/12" */
function useQuando() {
  const texto = useTranslations('site.mensagens');
  const formato = useFormatter();
  const agora = useNow({ updateInterval: 60_000 });
  const dia = d => formato.dateTime(d, { year: 'numeric', month: 'numeric', day: 'numeric' });
  return data => {
    const d = new Date(data);
    if (dia(d) === dia(agora)) return formato.dateTime(d, { hour: '2-digit', minute: '2-digit' });
    if (dia(d) === dia(new Date(agora - 86_400_000))) return texto('ontem');
    return formato.dateTime(d, agora - d < 6 * 86_400_000 ? { weekday: 'short' } : { day: 'numeric', month: 'numeric' });
  };
}

export function Lista({ conversas, termosDe, onAbrir, onNova, onFechar }) {
  const texto = useTranslations('site.mensagens');
  const [procura, setProcura] = useState('');
  const quando = useQuando();
  const funcaoDe = useFuncao();
  const visiveis = procurar(conversas, procura, c => [c.nome, c.trabalho_titulo, c.ultima_texto]);

  return (
    <>
      <Cabeca titulo={texto('titulo')} onFechar={onFechar} acao={
        <button type="button" onClick={onNova} aria-label={texto('nova')} title={texto('nova')} className={SO_ICONE}><IconeEscrever tamanho={18} /></button>
      } />
      {conversas.length === 0 ? (
        <Vazio>
          <IconeBalao tamanho={30} espessura={1.5} />
          <p className="text-base font-medium text-tinta">{texto('vazio')}</p>
          <p>{texto('vazioTexto')}</p>
          <button type="button" onClick={onNova} className="botao-acao mt-2">{texto('comecar')}</button>
        </Vazio>
      ) : (
        <>
          <Procura valor={procura} onChange={setProcura} rotulo={texto('procurarConversas')} />
          <Rolar className="px-1.5 pb-3">
            {visiveis.length === 0 && <p className="px-3 py-6 text-center text-sm text-cinza">{texto('nadaEncontrado')}</p>}
            <ul>
              {visiveis.map(c => {
                const Icone = c.trabalho_titulo ? IconeCubo : IconePessoa;
                const sobre = c.trabalho_titulo ?? funcaoDe(c, termosDe(c));
                const novo = c.por_ler > 0;
                return (
                  <li key={c.id_conversa}>
                    <button type="button" onClick={() => onAbrir(c)} className={LINHA}>
                      <Avatar nome={c.nome} />
                      <span className="min-w-0 flex-1 leading-snug">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`truncate text-[14.5px] ${novo ? 'font-bold' : 'font-medium'}`}>{c.nome}</span>
                          <time dateTime={c.ultima_em} className={`shrink-0 text-xs ${novo ? 'font-medium text-acao' : 'text-cinza'}`}>{quando(c.ultima_em)}</time>
                        </span>
                        {sobre && (
                          <span className="flex items-center gap-1.5 text-[12.5px] text-cinza">
                            <Icone tamanho={13} className="shrink-0" /><span className="truncate">{sobre}</span>
                          </span>
                        )}
                        <span className={`mt-px flex items-center gap-2 text-[13.5px] ${novo ? 'font-medium text-tinta' : 'text-cinza'}`}>
                          <span className="min-w-0 flex-1 truncate">{c.ultima_minha ? texto('tu', { texto: c.ultima_texto }) : c.ultima_texto}</span>
                          {novo && (
                            <span className="h-5 min-w-5 shrink-0 rounded-full bg-acao px-1.5 text-center text-xs font-semibold leading-5 text-white">{c.por_ler}</span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Rolar>
        </>
      )}
    </>
  );
}

function Pessoa({ pessoa, funcao, onEscolher }) {
  return (
    <button type="button" onClick={() => onEscolher(pessoa)} className={`${LINHA} items-center`}>
      <Avatar nome={pessoa.nome} pequeno />
      <span className="min-w-0 leading-snug">
        <span className="block truncate text-[14.5px] font-medium">{pessoa.nome}</span>
        {funcao && <span className="block truncate text-[12.5px] text-cinza">{funcao}</span>}
      </span>
    </button>
  );
}

/** Conversa nova: as pessoas com quem se pode falar, por módulo */
export function Nova({ termosDe, onEscolher, onVoltar, onFechar }) {
  const texto = useTranslations('site.mensagens');
  const [contactos, setContactos] = useState(null);
  const [erro, setErro] = useState(false);
  const [procura, setProcura] = useState('');
  const funcaoDe = useFuncao();

  useEffect(() => {
    let ativo = true;
    listarContactos(createSupabaseBrowser())
      .then(r => { if (ativo) setContactos(r); })
      .catch(e => { console.error('Mensagens:', e.message); if (ativo) setErro(true); });
    return () => { ativo = false; };
  }, []);

  const grupos = useMemo(() => agruparContactos(procurar(contactos ?? [], procura, c => [c.nome])), [contactos, procura]);

  return (
    <>
      <Cabeca titulo={texto('nova')} onVoltar={onVoltar} onFechar={onFechar} />
      {!contactos || contactos.length === 0 ? (
        <Vazio>{erro ? texto('erros.geral') : contactos ? texto('semContactos') : texto('aCarregar')}</Vazio>
      ) : (
        <>
          <Procura valor={procura} onChange={setProcura} rotulo={texto('procurarPessoas')} />
          <Rolar className="px-1.5 pb-3">
            {grupos.length === 0 && <p className="px-3 py-6 text-center text-sm text-cinza">{texto('nadaEncontrado')}</p>}
            {grupos.map(g => (
              <section key={g.chave} className="mb-2">
                <h3 className="px-2.5 pb-1 pt-2 text-[12.5px] font-medium text-cinza">
                  {[g.administrador ? texto('administracao') : g.nome, g.entidade].filter(Boolean).join(' · ')}
                </h3>
                <ul>
                  {g.pessoas.map(p => (
                    <li key={p.id_utilizador}><Pessoa pessoa={p} funcao={funcaoDe(p, termosDe(p))} onEscolher={onEscolher} /></li>
                  ))}
                </ul>
              </section>
            ))}
          </Rolar>
        </>
      )}
    </>
  );
}

/** Quando mais do que uma pessoa aprova um trabalho: com qual delas falar */
export function ParaQuem({ titulo, pessoas, onEscolher, onVoltar, onFechar }) {
  const texto = useTranslations('site.mensagens');
  return (
    <>
      <Cabeca titulo={texto('nova')} onVoltar={onVoltar} onFechar={onFechar} />
      {pessoas.length === 0 ? <Vazio>{texto('semQuemAprova', { titulo })}</Vazio> : (
        <Rolar className="px-1.5 py-3">
          <p className="px-2.5 pb-2 text-sm text-tinta-2">{texto('comQuem', { titulo })}</p>
          <ul>{pessoas.map(p => <li key={p.id_utilizador}><Pessoa pessoa={p} onEscolher={onEscolher} /></li>)}</ul>
        </Rolar>
      )}
    </>
  );
}
