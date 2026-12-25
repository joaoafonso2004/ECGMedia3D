'use client';

/* eslint-disable @next/next/no-img-element -- imagens do armazenamento e de outros sites */

/**
 * O palco da página inicial: um projeto em 3D e as miniaturas para trocar.
 * A imagem aparece logo; o modelo carrega por trás, quando o browser está livre.
 * Em poupança de dados ou com pouca memória, fica só a imagem.
 *
 * destaques: os de lib/destaques.js ({ id, titulo, onde, caminho, imagem, modelo, animacao })
 */

import { Component, useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CENARIO_INICIAL, cenarioDe } from '@/lib/cenarios';
import { deveEsperar } from '@/lib/qualidadeAutomatica';

const CanvasInicio = dynamic(() => import('./CanvasInicio'), { ssr: false });
const FUNDO = cenarioDe(CENARIO_INICIAL).fundo;

/** Sem WebGL, o canvas dá erro ao abrir: fica a imagem */
class SemCanvas extends Component {
  constructor(props) {
    super(props);
    this.state = { falhou: false };
  }
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  render() {
    return this.state.falhou ? null : this.props.children;
  }
}

export default function PalcoInicio({ destaques, abrir }) {
  const t = useTranslations('site.inicio.palco');
  const [indice, setIndice] = useState(0);
  const [com3d, setCom3d] = useState(false);
  const [pronto, setPronto] = useState(null); // o endereço do modelo que já se vê
  const atual = destaques[indice];
  const marcarPronto = useCallback(url => setPronto(url), []);

  /* Primeiro a página, depois o 3D */
  useEffect(() => {
    if (deveEsperar()) return;
    const comecar = () => setCom3d(true);
    if (!window.requestIdleCallback) {
      const espera = setTimeout(comecar, 300);
      return () => clearTimeout(espera);
    }
    const pedido = window.requestIdleCallback(comecar, { timeout: 1500 });
    return () => window.cancelIdleCallback(pedido);
  }, []);

  return (
    <div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl sm:aspect-[16/11]" style={{ backgroundColor: FUNDO }}>
        <img src={atual.imagem} alt={atual.titulo} className="absolute inset-0 size-full object-cover" />
        {com3d && (
          <SemCanvas>
            <div className={`absolute inset-0 transition-opacity duration-500 ${pronto === atual.modelo ? '' : 'opacity-0'}`}>
              <CanvasInicio
                modelo={atual.modelo}
                animacao={atual.animacao}
                titulo={t('modelo', { titulo: atual.titulo })}
                onPronto={marcarPronto}
              />
            </div>
          </SemCanvas>
        )}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 sm:inset-x-4 sm:bottom-4">
          <p className="min-w-0 rounded-[10px] bg-superficie px-3.5 py-2 text-tinta" aria-live="polite">
            <span className="block truncate font-semibold tracking-tight">{atual.titulo}</span>
            <span className="block truncate text-[13px] text-tinta-2">{atual.onde}</span>
          </p>
          <Link href={atual.caminho} className="botao pointer-events-auto h-11 shrink-0">{abrir}</Link>
        </div>
      </div>

      {destaques.length > 1 && (
        <div role="group" aria-label={t('escolher')} className="mt-2.5 grid grid-cols-3 gap-2.5">
          {destaques.map((d, i) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setIndice(i)}
              aria-pressed={i === indice}
              aria-label={d.titulo}
              className={`overflow-hidden rounded-xl border-2 bg-mosaico transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-acao/30
                          ${i === indice ? 'border-acao' : 'border-transparent hover:border-linha-2'}`}
            >
              <img src={d.imagem} alt="" loading="lazy" className="aspect-[2/1] w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
