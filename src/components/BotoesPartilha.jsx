'use client';

/**
 * Partilhar a página: "Partilhar" abre a janela do sistema (telemóveis e alguns computadores)
 * e "Copiar ligação" funciona em todos.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { IconeLigacao, IconePartilhar, IconeVisto } from './Icones';

const semMudancas = () => () => {};
const DURA_AVISO = 2500;

/** O endereço sem o que vier a seguir ao # */
const endereco = () => window.location.href.split('#')[0];

export default function BotoesPartilha({ titulo }) {
  const t = useTranslations('site.projeto.partilha');
  const temJanela = useSyncExternalStore(semMudancas, () => typeof navigator.share === 'function', () => false);
  const [aviso, setAviso] = useState(null); // 'copiada' | 'falhou'
  const espera = useRef(null);
  useEffect(() => () => clearTimeout(espera.current), []);

  function avisar(qual) {
    setAviso(qual);
    clearTimeout(espera.current);
    espera.current = setTimeout(() => setAviso(null), DURA_AVISO);
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(endereco());
      avisar('copiada');
    } catch {
      avisar('falhou');
    }
  }

  async function partilhar() {
    try {
      await navigator.share({ title: titulo, url: endereco() });
    } catch (erro) {
      if (erro.name !== 'AbortError') copiar(); // fechar a janela não é um erro
    }
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      {temJanela && (
        <button type="button" onClick={partilhar} className="botao-acao h-11">
          <IconePartilhar /> {t('partilhar')}
        </button>
      )}
      <button type="button" onClick={copiar} className="botao h-11">
        {aviso === 'copiada' ? <IconeVisto /> : <IconeLigacao />} {t('copiar')}
      </button>
      <span role="status" className="text-sm text-tinta-2">{aviso && t(aviso)}</span>
    </div>
  );
}
