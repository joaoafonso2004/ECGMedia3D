'use client';

/* O menu do painel tal como cada função o vê, e o que cada uma pode e não pode fazer */

import { useState } from 'react';
import { minuscula } from '@/lib/terminologia';
import { PERMISSOES, descreverPermissao } from '@/lib/permissoes';
import { useTranslations } from 'next-intl';
import { itensDoMenu } from '@/lib/menuPainel';
import IconeMenu from '@/components/painel/IconesMenu';

/** termos: os do idioma que se está a editar (o menu); termosSite: os do idioma do site (as frases) */
export default function SeparadorPreVisualizacao({ dados, nomeTipo, termos, termosSite }) {
  const textoMenu = useTranslations('painel.menu');
  const texto = useTranslations('plataforma.previa');
  const textoPermissao = useTranslations('plataforma.permissoes');
  const ordenadas = [...dados.funcoes].sort((a, b) => Number(b.nivel) - Number(a.nivel));
  const [escolhida, setEscolhida] = useState(ordenadas[0]?.slug ?? null);
  const funcao = ordenadas.find(f => f.slug === escolhida) ?? ordenadas[0];
  if (!funcao) return <p className="text-sm text-cinza">{texto('semFuncoes')}</p>;

  const base = dados.funcoes.find(f => f.e_base);
  const itens = itensDoMenu({ permissoes: funcao.permissoes, config: dados.config, termos, funcaoBase: base?.slug, texto: textoMenu });
  const nome = termos[`funcao.${funcao.slug}`]?.singular ?? funcao.slug;
  const pode = PERMISSOES.filter(p => funcao.permissoes.includes(p.chave));
  const naoPode = PERMISSOES.filter(p => !funcao.permissoes.includes(p.chave));
  const inferiores = ordenadas.filter(f => Number(f.nivel) < Number(funcao.nivel)).map(f => termos[`funcao.${f.slug}`]?.singular ?? f.slug);

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label={texto('verPainelDe')} className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs text-cinza">{texto('verPainelDe')}</span>
        {ordenadas.map(f => (
          <button
            key={f.slug}
            type="button"
            role="radio"
            aria-checked={f === funcao}
            onClick={() => setEscolhida(f.slug)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition
              ${f === funcao ? 'border-tinta bg-tinta text-papel' : 'border-linha text-tinta-2 hover:border-tinta'}`}
          >
            {termos[`funcao.${f.slug}`]?.singular ?? f.slug}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        {/* O menu, com o aspeto da barra lateral do painel */}
        <div className="overflow-hidden rounded-xl border border-linha bg-superficie" aria-label={texto('menuDe', { nome })}>
          <div className="border-b border-linha px-4 py-3.5">
            <p className="text-[15px] font-bold tracking-tight text-tinta">ECGMedia3D</p>
            <p className="mt-0.5 text-xs text-cinza">{nomeTipo} · {nome}</p>
          </div>
          <ul className="space-y-0.5 p-2">
            {itens.map((item, i) => item.divisor
              ? <li key={`d${i}`} aria-hidden="true" className="mx-2.5 my-2 border-t border-linha" />
              : (
                <li key={item.id} className="flex items-center gap-3 rounded-[10px] px-3 py-2 text-[14px] text-tinta-2">
                  <span className="text-cinza"><IconeMenu nome={item.icone} /></span>
                  <span className="truncate">{item.rotulo}</span>
                </li>
              ))}
          </ul>
        </div>

        {/* O que pode e não pode fazer */}
        <div className="space-y-4">
          <div className="rounded-xl border border-linha bg-superficie p-5">
            <h3 className="text-base font-semibold text-tinta">{nome}</h3>
            <p className="mt-1 text-sm text-cinza">
              {texto(`onde.${funcao.ambito}`, { termo: minuscula(termosSite[funcao.ambito].singular), genero: termosSite[funcao.ambito].genero })}
              {funcao.e_base && ` ${texto('eBase')}`}
            </p>
            {funcao.permissoes.includes('gerir_membros') && (
              <p className="mt-1 text-sm text-cinza">
                {inferiores.length ? texto('podeDar', { lista: inferiores.join(', ') }) : texto('naoPodeDar')}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-linha bg-superficie p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ecgm-g">{texto('pode')}</p>
              {pode.length === 0
                ? <p className="text-sm text-cinza">{texto('nada')}</p>
                : <ul className="space-y-1.5">{pode.map(p => (
                    <li key={p.chave} className="flex gap-2 text-sm text-tinta-2">
                      <span aria-hidden="true" className="text-ecgm-g">✓</span>{descreverPermissao(p.chave, termosSite, textoPermissao)}
                    </li>
                  ))}</ul>}
            </div>
            <div className="rounded-xl border border-linha bg-superficie p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-cinza">{texto('naoPode')}</p>
              {naoPode.length === 0
                ? <p className="text-sm text-cinza">{texto('tudo')}</p>
                : <ul className="space-y-1.5">{naoPode.map(p => (
                    <li key={p.chave} className="flex gap-2 text-sm text-cinza">
                      <span aria-hidden="true">✕</span>{descreverPermissao(p.chave, termosSite, textoPermissao)}
                    </li>
                  ))}</ul>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
