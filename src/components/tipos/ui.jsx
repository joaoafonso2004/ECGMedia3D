'use client';

/* Peças pequenas do editor de tipos (campos, interruptor, modal, separadores) */

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';

export const inputCls = `w-full rounded-lg border border-linha bg-papel px-3 py-2 text-sm text-tinta
  placeholder:text-cinza/70 focus:outline-none focus:border-acao/60 focus:ring-1 focus:ring-acao/20 transition
  disabled:opacity-60 disabled:cursor-not-allowed`;

export function Campo({ rotulo, ajuda, children, htmlFor }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-cinza">{rotulo}</label>
      {children}
      {ajuda && <p className="mt-1.5 text-xs text-cinza/80">{ajuda}</p>}
    </div>
  );
}

/** Interruptor sim/não acessível (role="switch") */
export function Interruptor({ ligado, onChange, rotulo, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={disabled}
      onClick={() => onChange(!ligado)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors
        disabled:cursor-not-allowed disabled:opacity-50
        ${ligado ? 'border-acao bg-acao' : 'border-linha-2 bg-mosaico'}`}
    >
      <span className={`inline-block size-4.5 rounded-full bg-white shadow transition-transform ${ligado ? 'translate-x-5.5' : 'translate-x-0.5'}`} />
    </button>
  );
}

/** Masculino / feminino, como dois botões lado a lado */
export function EscolhaGenero({ valor, onChange, rotulo }) {
  const pecas = useTranslations('painel.pecas');
  return (
    <div role="radiogroup" aria-label={rotulo} className="inline-flex rounded-lg border border-linha bg-papel p-0.5">
      {[['m', pecas('generoM')], ['f', pecas('generoF')]].map(([v, texto]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => onChange(v)}
          className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition
            ${valor === v ? 'bg-superficie text-tinta shadow-sm' : 'text-cinza hover:text-tinta'}`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}

/** PT | EN */
export function EscolhaIdioma({ idioma, onChange }) {
  const pecas = useTranslations('painel.pecas');
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-cinza">{pecas('idiomaDosNomes')}</span>
      <div role="radiogroup" aria-label={pecas('idiomaDosNomes')} className="inline-flex rounded-full border border-linha bg-papel p-0.5">
        {['pt', 'en'].map(i => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={idioma === i}
            onClick={() => onChange(i)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition
              ${idioma === i ? 'bg-tinta text-papel' : 'text-cinza hover:text-tinta'}`}
          >
            {i.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Modal({ titulo, onClose, children, largura = 'max-w-lg' }) {
  const comum = useTranslations('comum');
  useEffect(() => {
    const fechar = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', fechar);
    return () => window.removeEventListener('keydown', fechar);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="absolute inset-0 bg-tinta/30 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative z-10 flex max-h-[90vh] w-full ${largura} flex-col rounded-2xl border border-linha bg-superficie shadow-2xl`}>
        <div className="flex items-center justify-between border-b border-linha px-6 py-4">
          <h2 className="text-base font-semibold text-tinta">{titulo}</h2>
          <button type="button" onClick={onClose} aria-label={comum('fechar')} className="text-xl leading-none text-cinza/80 transition hover:text-tinta">×</button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

/** Separadores com contagem de erros em cada um */
export function Separadores({ itens, ativo, onChange }) {
  const pecas = useTranslations('painel.pecas');
  return (
    <div role="tablist" aria-label={pecas('partesDoTipo')} className="flex min-w-0 max-w-full gap-1 overflow-x-auto">

      {itens.map(({ id, titulo, erros = 0 }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`sep-${id}`}
          aria-selected={ativo === id}
          aria-controls={`painel-${id}`}
          onClick={() => onChange(id)}
          className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition sm:px-4
            ${ativo === id ? 'border-acao text-tinta' : 'border-transparent text-cinza hover:text-tinta'}`}
        >
          {titulo}
          {erros > 0 && (
            <span className="min-w-5 rounded-full bg-ecgm-r px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
              {erros}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Aviso({ tipo = 'info', children }) {
  const cores = {
    info: 'border-linha bg-papel text-tinta-2',
    erro: 'border-ecgm-r/30 bg-ecgm-r/5 text-ecgm-r',
    atencao: 'border-amber-500/30 bg-amber-500/8 text-amber-800 dark:text-amber-300',
  };
  return <div className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${cores[tipo]}`}>{children}</div>;
}

/** Barra fixa no fundo: estado das alterações, Descartar e Guardar */
export function BarraGuardar({ sujo, aGuardar, onGuardar, onDescartar, erro, textoGuardar }) {
  const geral = useTranslations('painel.geral');
  const pecas = useTranslations('painel.pecas');
  return (
    <div className="barra-guardar sticky bottom-0 z-30 -mx-4 mt-8 border-t border-linha bg-papel/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <p className={`text-sm ${erro ? 'text-ecgm-r' : sujo ? 'text-acao' : 'text-cinza'}`} role="status">
          {erro || (sujo ? pecas('porGuardar') : pecas('tudoGuardado'))}
        </p>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onDescartar} disabled={!sujo || aGuardar} className="botao disabled:cursor-not-allowed disabled:opacity-40">
            {pecas('descartar')}
          </button>
          <button type="button" onClick={onGuardar} disabled={!sujo || aGuardar} className="botao-acao disabled:cursor-not-allowed disabled:opacity-50">
            {aGuardar ? geral('aGuardar') : textoGuardar ?? geral('guardar')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Pergunta antes de sair da página (fechar o separador ou recarregar) com alterações por guardar */
export function useAvisoSaida(sujo) {
  useEffect(() => {
    if (!sujo) return;
    const avisar = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [sujo]);
}

/** É administrador da plataforma? (null enquanto se verifica) */
export function useSuperadmin() {
  const [e, setE] = useState(null);
  useEffect(() => {
    let ativo = true;
    createSupabaseBrowser().rpc('e_superadmin').then(({ data }) => { if (ativo) setE(!!data); });
    return () => { ativo = false; };
  }, []);
  return e;
}

/** Mensagem curta que desaparece sozinha */
export function useAviso() {
  const comum = useTranslations('comum');
  const [aviso, setAviso] = useState(null);
  useEffect(() => {
    if (!aviso || aviso.erro) return;
    const t = setTimeout(() => setAviso(null), 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  const elemento = aviso && (
    <div role="status" className={`fixed right-5 top-5 z-[60] flex max-w-sm items-start gap-3 rounded-lg border px-4 py-2.5 text-sm text-tinta shadow-xl
      ${aviso.erro ? 'border-ecgm-r/30 bg-superficie' : 'border-linha bg-superficie'}`}>
      <span className={aviso.erro ? 'text-ecgm-r' : ''}>{aviso.texto}</span>
      <button type="button" onClick={() => setAviso(null)} aria-label={comum('fechar')} className="text-lg leading-none text-cinza hover:text-tinta">×</button>
    </div>
  );

  return [elemento, (texto, erro = false) => setAviso({ texto, erro })];
}
