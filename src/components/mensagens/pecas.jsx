'use client';

/* As peças que as vistas da janela das mensagens partilham */

import { useTranslations } from 'next-intl';
import { iniciais } from '@/lib/iniciais';
import { IconeAnterior, IconeCubo, IconeFechar, IconePesquisa } from '@/components/Icones';

export const SO_ICONE = 'grid size-9 shrink-0 place-items-center rounded-[10px] text-tinta-2 transition hover:bg-papel hover:text-tinta';

/** O nome da função de uma pessoa ("Aluno", "Professora"…), ou "Administrador" */
export function useFuncao() {
  const texto = useTranslations('site.mensagens');
  return (x, termos) => (x.administrador ? texto('administrador') : x.funcao ? termos[`funcao.${x.funcao}`]?.singular ?? null : null);
}

export function Avatar({ nome, pequeno = false }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-mosaico font-semibold text-tinta-2 ${pequeno ? 'size-9 text-[12.5px]' : 'size-10 text-[13.5px]'}`}>
      {iniciais(nome)}
    </span>
  );
}

/** O topo de cada vista: voltar, o título (ou children) e fechar */
export function Cabeca({ titulo, onVoltar, onFechar, acao, children }) {
  const texto = useTranslations('site.mensagens');
  return (
    <header className="flex min-h-16 shrink-0 items-center gap-2 border-b border-linha py-2.5 pl-4 pr-3">
      {onVoltar && (
        <button type="button" onClick={onVoltar} aria-label={texto('voltar')} className={`${SO_ICONE} -ml-2`}><IconeAnterior tamanho={19} /></button>
      )}
      {children ?? <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-tight">{titulo}</h2>}
      {acao}
      <button type="button" onClick={onFechar} aria-label={texto('fechar')} className={SO_ICONE}><IconeFechar tamanho={18} /></button>
    </header>
  );
}

export function Procura({ valor, onChange, rotulo }) {
  return (
    <div className="relative shrink-0 px-4 pb-2 pt-3">
      <IconePesquisa tamanho={16} className="pointer-events-none absolute left-7 top-[23px] text-cinza" />
      <input
        type="search"
        value={valor}
        onChange={e => onChange(e.target.value)}
        aria-label={rotulo}
        placeholder={rotulo}
        autoComplete="off"
        className="h-[38px] w-full rounded-[10px] border border-linha-2 bg-superficie pl-9 pr-3 text-[14.5px] text-tinta
                   placeholder:text-cinza focus:border-acao focus:outline-none focus:ring-3 focus:ring-acao/15"
      />
    </div>
  );
}

export const Rolar = ({ children, className = '', ...resto }) => (
  <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin] ${className}`} {...resto}>{children}</div>
);

export const Vazio = ({ children }) => (
  <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center text-sm text-cinza">{children}</div>
);

/** A capa de um trabalho, em pequeno */
export function MiniCapa({ capa }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-mosaico text-cinza">
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem do armazenamento */}
      {capa ? <img src={capa} alt="" className="size-full object-cover" loading="lazy" /> : <IconeCubo tamanho={18} />}
    </span>
  );
}
