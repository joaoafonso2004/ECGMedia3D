/**
 * Os textos da Plataforma (entidades, tipos e presets) só vão para o browser
 * nestas páginas: só o administrador da plataforma as usa (ver painel/layout.js).
 */

import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { escolherMensagens } from '@/lib/idiomas';

const MENSAGENS_DA_PLATAFORMA = ['comum', 'site', 'painel', 'plataforma'];

export default async function PlataformaLayout({ children }) {
  const mensagens = await getMessages();
  return (
    <NextIntlClientProvider messages={escolherMensagens(mensagens, MENSAGENS_DA_PLATAFORMA)}>
      {children}
    </NextIntlClientProvider>
  );
}
