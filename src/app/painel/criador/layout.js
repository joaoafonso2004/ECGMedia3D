/**
 * Os textos do criador de vídeo só vão para o browser nesta página: são
 * muitos e as outras páginas do painel não os usam (ver painel/layout.js).
 */

import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { escolherMensagens } from '@/lib/idiomas';

const MENSAGENS_DO_CRIADOR = ['comum', 'site', 'painel', 'criador'];

export default async function CriadorLayout({ children }) {
  const mensagens = await getMessages();
  return (
    <NextIntlClientProvider messages={escolherMensagens(mensagens, MENSAGENS_DO_CRIADOR)}>
      {children}
    </NextIntlClientProvider>
  );
}
