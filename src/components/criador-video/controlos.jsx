'use client';

/** Os controlos pequenos do criador de vídeo: secções, escolhas e deslizadores. */

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { idiomaDoLocale } from '@/lib/idiomas';
import { MAX_SEGUINTES, MINIMO, juntarSeguinte } from '@/lib/sequenciaAnimacao';
import { inputCls } from '@/components/tipos/ui';

export function Seccao({ titulo, children }) {
  return (
    <section className="space-y-3 rounded-xl border border-linha bg-superficie p-4">
      {titulo && <h2 className="text-[11px] font-semibold uppercase tracking-widest text-cinza">{titulo}</h2>}
      {children}
    </section>
  );
}

/** Uma parte que abre e fecha, para o que nem sempre é preciso */
export function Abrir({ titulo, nota, aberto = false, onToggle, children }) {
  return (
    <details open={aberto} onToggle={onToggle} className="group rounded-lg border border-linha bg-papel">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[13px] font-medium text-tinta-2 hover:text-tinta">
        {titulo}
        <span className="flex items-center gap-2 text-xs font-normal text-cinza">
          {nota}
          <span aria-hidden className="transition group-open:rotate-90">›</span>
        </span>
      </summary>
      <div className="space-y-3 border-t border-linha p-3">{children}</div>
    </details>
  );
}

/** Botões lado a lado, um escolhido (MP4/WebM/GIF, Cor/Imagem/Vídeo) */
export function Opcoes({ valor, opcoes, onChange, rotulo, desativado }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="flex overflow-hidden rounded-lg border border-linha">
      {opcoes.map(o => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={valor === o.valor}
          disabled={desativado}
          onClick={() => onChange(o.valor)}
          className={`flex-1 px-1.5 py-2 text-xs font-medium transition disabled:opacity-50
            ${valor === o.valor ? 'bg-acao/15 text-acao' : 'text-cinza hover:bg-papel hover:text-tinta-2'}`}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

/** Fichas: botões pequenos em várias linhas. Com `valor`, a escolhida fica marcada */
export function Fichas({ opcoes, valor, onChange, rotulo, desativado }) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-1.5">
      {opcoes.map(o => (
        <button
          key={o.valor}
          type="button"
          title={o.ajuda}
          aria-pressed={valor === undefined ? undefined : valor === o.valor}
          disabled={desativado}
          onClick={() => onChange(o.valor)}
          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50
            ${valor === o.valor ? 'border-acao bg-acao/15 text-acao' : 'border-linha-2 bg-superficie text-tinta-2 hover:border-tinta hover:text-tinta'}`}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

export function Escolha({ rotulo, valor, opcoes, onChange, desativado, id }) {
  return (
    <label className="block" htmlFor={id}>
      <span className="mb-1.5 block text-xs font-medium text-cinza">{rotulo}</span>
      <select id={id} className={inputCls} value={valor} disabled={desativado} onChange={e => onChange(e.target.value)}>
        {opcoes.map(o => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
    </label>
  );
}

const SEM_SEGUINTES = [];

/**
 * As animações que vêm no ficheiro do modelo (`clipes`: os nomes): a primeira e, se se quiser, outras a
 * partir de certos instantes (lib/sequenciaAnimacao.js). Sem nenhuma no ficheiro, não aparece.
 * onChange({ clipe, seguintes }, chave)
 */
export function AnimacoesDoFicheiro({ clipes, clipe, seguintes = SEM_SEGUINTES, duracao, instante, onChange, desativado }) {
  const t = useTranslations('criador.item');
  if (!clipes.length) return null;
  const opcoes = [{ valor: -1, rotulo: t('nenhuma') }, ...clipes.map((nome, i) => ({ valor: i, rotulo: nome || t('animacao', { n: i + 1 }) }))];
  const mudar = (novas, chave) => onChange({ clipe, seguintes: novas }, chave);
  const mudarUma = (i, campos, chave) => mudar(seguintes.map((s, j) => (j === i ? { ...s, ...campos } : s)), chave);
  // A que se junta é a animação a seguir à última, para se notar logo a diferença
  const proxima = ((seguintes.at(-1)?.clipe ?? clipe) + 1) % clipes.length;
  const comMais = juntarSeguinte(seguintes, instante, duracao, clipes.length > 1 ? proxima : clipe === 0 ? -1 : 0);
  return (
    <div className="space-y-3">
      <Escolha rotulo={t('animacaoFicheiro')} valor={clipe} onChange={v => onChange({ clipe: Number(v), seguintes })} desativado={desativado} opcoes={opcoes} />
      {seguintes.map((s, i) => (
        <div key={i} role="group" aria-label={t('animacaoSeguinte', { n: i + 2 })} className="space-y-2 rounded-lg border border-linha p-3">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Escolha rotulo={t('depois')} valor={s.clipe} onChange={v => mudarUma(i, { clipe: Number(v) })} desativado={desativado} opcoes={opcoes} />
            </div>
            <BotaoSinal rotulo={t('tirarAnimacao')} desativado={desativado} onClick={() => mudar(seguintes.filter((_, j) => j !== i))}>×</BotaoSinal>
          </div>
          {/* Cada uma fica entre a anterior e a seguinte, para a ordem não mudar a meio do gesto */}
          <Deslizador rotulo={t('aPartirDe')} unidade="s" valor={s.t} passo={0.05} desativado={desativado}
            uso={[(seguintes[i - 1]?.t ?? 0) + MINIMO, Math.max((seguintes[i - 1]?.t ?? 0), (seguintes[i + 1]?.t ?? duracao) - 2 * MINIMO) + MINIMO]}
            onChange={v => mudarUma(i, { t: v }, `animacao-${i}`)} />
        </div>
      ))}
      {seguintes.length < MAX_SEGUINTES && (
        <button type="button" className="botao h-8 px-3 text-xs disabled:opacity-40" disabled={desativado || comMais === seguintes} onClick={() => mudar(comMais)}>
          {t('juntarAnimacao')}
        </button>
      )}
      {seguintes.length > 0 && <p className="text-xs text-cinza">{t('passagemSuave')}</p>}
    </div>
  );
}

const arredondar = n => Math.round(n * 100) / 100;

/**
 * Um deslizador com o número ao lado. O deslizador cobre os valores mais
 * usados (`uso`); no número pode escrever-se qualquer um, até aos limites.
 */
export function Deslizador({ rotulo, valor, uso, min = uso[0], max = uso[1], passo, unidade = '', onChange, desativado }) {
  const t = useTranslations('criador.controlos');
  const virgula = idiomaDoLocale(useLocale()) === 'pt'; // 1,5 em português e 1.5 em inglês; ao escrever, aceita os dois
  const [texto, setTexto] = useState(null); // enquanto se escreve
  const mostrado = arredondar(valor);

  function escrever(escrito) {
    setTexto(escrito);
    const n = Number(escrito.replace(',', '.'));
    if (escrito.trim() && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_4.75rem] items-center gap-x-3 gap-y-1">
      <span className="text-xs font-medium text-cinza">{rotulo}</span>
      <span className="flex items-center justify-end gap-0.5 text-xs text-tinta-2">
        <input
          type="text"
          inputMode="decimal"
          aria-label={t('emNumero', { rotulo })}
          value={texto ?? (virgula ? String(mostrado).replace('.', ',') : String(mostrado))}
          disabled={desativado}
          onFocus={e => e.target.select()}
          onChange={e => escrever(e.target.value)}
          onBlur={() => setTexto(null)}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className="w-13 rounded border border-transparent bg-transparent px-1 py-0.5 text-right tabular-nums hover:border-linha-2 focus:border-acao/60 focus:bg-papel focus:outline-none"
        />
        <span className="w-4">{unidade}</span>
      </span>
      <input
        type="range"
        aria-label={rotulo}
        min={Math.min(uso[0], mostrado)}
        max={Math.max(uso[1], mostrado)}
        step={passo}
        value={mostrado}
        disabled={desativado}
        onChange={e => onChange(Number(e.target.value))}
        className="col-span-2 w-full accent-acao"
      />
    </div>
  );
}

/** A cor, com o código ao lado */
export function Cor({ rotulo, valor, onChange, desativado, children }) {
  return (
    <div className="flex items-center gap-3">
      <input type="color" aria-label={rotulo} value={valor} disabled={desativado} onChange={e => onChange(e.target.value)}
        className="h-9 w-14 shrink-0 cursor-pointer rounded border border-linha bg-papel" />
      <span className="text-xs text-tinta-2">{rotulo} <span className="font-mono text-cinza">{valor}</span></span>
      {children}
    </div>
  );
}

export const ficheiroCls = `block w-full text-sm text-tinta-2 file:mr-3 file:rounded-lg file:border file:border-linha-2 file:bg-superficie
  file:px-3 file:py-1.5 file:text-sm file:text-tinta hover:file:border-tinta`;

/** Um botão só com um sinal (duplicar, tirar, tocar…) */
export function BotaoSinal({ rotulo, onClick, desativado, children, className = '' }) {
  return (
    <button type="button" aria-label={rotulo} title={rotulo} onClick={onClick} disabled={desativado}
      className={`grid size-8 shrink-0 place-items-center rounded-lg text-cinza transition hover:bg-mosaico hover:text-tinta disabled:opacity-40 ${className}`}>
      {children}
    </button>
  );
}
