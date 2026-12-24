'use client';

/**
 * Wrapper client-side para o layout do Next.js (App Router).
 *
 * O layout.js é um Server Component — não pode usar Context directamente.
 * Este ficheiro exporta um Client Component que:
 *   1. Fornece o ModelViewerProvider a toda a árvore.
 *   2. Renderiza o ModelViewerGlobal (canvas singleton) uma única vez.
 */

import { useLayoutEffect } from 'react';
import { reporTema } from '@/lib/tema';
import { ModelViewerProvider } from '@/context/ModelViewerContext';
import ModelViewerGlobal from './ModelViewerGlobal';
import Mensagens from './mensagens/Mensagens';

export default function Providers({ children }) {
  useLayoutEffect(reporTema, []);
  return (
    <ModelViewerProvider>
      {/* Canvas WebGL único, sempre montado após o primeiro hover */}
      <ModelViewerGlobal />
      {children}
      {/* O botão das mensagens, em todas as páginas, com sessão iniciada */}
      <Mensagens />
    </ModelViewerProvider>
  );
}
