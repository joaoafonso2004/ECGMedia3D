'use client';

/*
 * Editor dos ajustes de um modelo 3D, com a pré-visualização ao lado:
 * no cartão do módulo (a mesma cena das páginas públicas) ou como logo
 * do programa.
 */

import { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { ANIMACOES_LOGO, ANIMACOES_MODULO, LIMITES } from '@/lib/modelos3d';

const Cena = dynamic(() => import('./CenaModelo'), { ssr: false, loading: () => <div className="size-full bg-mosaico" /> });
const LogoModelo3D = dynamic(() => import('@/components/LogoModelo3D'), { ssr: false });

function Deslizador({ campo, rotulo, valor, onChange, limites, formato = v => v }) {
  const id = `ajuste-${campo}`;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor={id} className="text-xs text-cinza">{rotulo}</label>
        <span className="font-mono text-xs text-acao">{formato(valor)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={limites.min}
        max={limites.max}
        step={limites.passo}
        value={valor}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full cursor-pointer accent-acao"
      />
    </div>
  );
}

export default function AjustesModelo({ tipo = 'modulo', url, ajustes, onChange }) {
  const texto = useTranslations('painel.ajustes');
  const animacoes = tipo === 'logo' ? ANIMACOES_LOGO : ANIMACOES_MODULO;
  const mudar = campo => valor => onChange({ ...ajustes, [campo]: valor });
  const graus = v => `${v}°`;
  const decimal = v => Number(v).toFixed(2);

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
      <div className="relative aspect-square overflow-hidden rounded-xl border border-linha bg-mosaico md:aspect-auto md:min-h-[360px]">
        {url && (tipo === 'logo' ? (
          <div className="grid size-full place-items-center">
            <LogoModelo3D
              url={url} escala={ajustes.escala} animacao={ajustes.animacao}
              rotacaoX={ajustes.rotacaoX} rotacaoY={ajustes.rotacaoY} rotacaoZ={ajustes.rotacaoZ}
              posicaoX={ajustes.posicaoX} posicaoY={ajustes.posicaoY}
            />
          </div>
        ) : (
          <Suspense fallback={null}>
            <Cena url={url} ajustes={ajustes} />
          </Suspense>
        ))}
      </div>

      <div className="space-y-5">
        <Deslizador campo="escala" rotulo={texto('escala')} valor={ajustes.escala} onChange={mudar('escala')} limites={LIMITES.escala} formato={decimal} />

        <fieldset>
          <legend className="mb-2 text-xs font-medium text-cinza">{texto('animacao')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {animacoes.map(a => (
              <button
                key={a.valor}
                type="button"
                aria-pressed={ajustes.animacao === a.valor}
                onClick={() => mudar('animacao')(a.valor)}
                title={texto(`animacoes.${a.valor}.descricao`)}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition
                  ${ajustes.animacao === a.valor ? 'border-acao bg-acao/10 font-semibold text-acao' : 'border-linha text-tinta-2 hover:border-linha-2'}`}
              >
                {texto(`animacoes.${a.valor}.nome`)}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-cinza">{texto('rotacaoPosicao')}</span>
            <button
              type="button"
              onClick={() => onChange({ ...ajustes, rotacaoX: 0, rotacaoY: 0, rotacaoZ: 0, posicaoX: 0, posicaoY: 0 })}
              className="text-xs text-cinza hover:text-tinta"
            >
              {texto('repor')}
            </button>
          </div>
          <div className="space-y-3">
            <Deslizador campo="rotacaoX" rotulo={texto('rotacao', { eixo: 'X' })} valor={ajustes.rotacaoX} onChange={mudar('rotacaoX')} limites={LIMITES.rotacao} formato={graus} />
            <Deslizador campo="rotacaoY" rotulo={texto('rotacao', { eixo: 'Y' })} valor={ajustes.rotacaoY} onChange={mudar('rotacaoY')} limites={LIMITES.rotacao} formato={graus} />
            <Deslizador campo="rotacaoZ" rotulo={texto('rotacao', { eixo: 'Z' })} valor={ajustes.rotacaoZ} onChange={mudar('rotacaoZ')} limites={LIMITES.rotacao} formato={graus} />
            <Deslizador campo="posicaoX" rotulo={texto('posicao', { eixo: 'X' })} valor={ajustes.posicaoX} onChange={mudar('posicaoX')} limites={LIMITES.posicao} formato={decimal} />
            <Deslizador campo="posicaoY" rotulo={texto('posicao', { eixo: 'Y' })} valor={ajustes.posicaoY} onChange={mudar('posicaoY')} limites={LIMITES.posicao} formato={decimal} />
          </div>
        </div>
      </div>
    </div>
  );
}
