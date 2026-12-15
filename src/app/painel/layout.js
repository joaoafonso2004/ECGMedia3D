/**
 * Painel único: o mesmo para escolas, hospitais, empresas…
 * O menu sai das permissões da pessoa na entidade escolhida e das partes
 * ligadas no tipo da entidade, com os termos desse tipo (menuPainel.js).
 * Os textos do painel só vão para o browser aqui: as páginas públicas não
 * os recebem (ver app/layout.js).
 */

import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { escolherMensagens } from '@/lib/idiomas';
import EstruturaPainel from './EstruturaPainel';
import { PainelProvider } from './PainelContexto';

const MENSAGENS_DO_PAINEL = ['comum', 'site', 'painel'];

export default async function PainelLayout({ children }) {
  const mensagens = await getMessages();
  return (
    <NextIntlClientProvider messages={escolherMensagens(mensagens, MENSAGENS_DO_PAINEL)}>
      <PainelProvider>
        <EstruturaPainel>{children}</EstruturaPainel>
      </PainelProvider>
    </NextIntlClientProvider>
  );
}
