'use client';

import { useSyncExternalStore } from 'react';
import { abrirMensagens, janela } from '@/lib/conversas';
import { IconeBalao } from '@/components/Icones';

/** Abre a conversa sobre um trabalho ({ id, titulo }). Não aparece se as mensagens não estiverem ligadas. */
export default function BotaoFalar({ trabalho, className = 'botao', children }) {
  const { disponivel } = useSyncExternalStore(janela.ouvir, janela.ler, janela.noServidor);
  if (!disponivel) return null;
  return (
    <button type="button" onClick={() => abrirMensagens({ trabalho })} className={className}>
      <IconeBalao tamanho={17} /><span className="truncate">{children}</span>
    </button>
  );
}
