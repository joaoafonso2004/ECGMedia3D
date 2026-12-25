/** Estrutura comum a todas as páginas: o tipo de letra, o idioma, o tema claro ou escuro e o canvas 3D partilhado. */

import { Geist, Geist_Mono } from "next/font/google";
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import "./globals.css";
import Providers from '@/components/Providers';
import { SCRIPT_TEMA } from '@/lib/tema';
import { escolherMensagens } from '@/lib/idiomas';

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata() {
  const t = await getTranslations('site.meta');
  // O título, a descrição e a imagem (opengraph-image) de cada página também servem para partilhar a ligação
  return {
    title: 'ECGMedia3D',
    description: t('geral'),
    openGraph: { siteName: 'ECGMedia3D', type: 'website' },
    twitter: { card: 'summary_large_image' },
  };
}

/** Os textos que os componentes de todo o site usam no browser */
const MENSAGENS_DO_SITE = ['comum', 'site'];

export default async function RootLayout({ children }) {
  const [locale, mensagens] = await Promise.all([getLocale(), getMessages()]);

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // O script do tema pode pôr a classe .dark antes de o React carregar
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="min-h-full flex flex-col">
        {/* Providers fornece o contexto + canvas WebGL singleton a toda a app */}
        <NextIntlClientProvider messages={escolherMensagens(mensagens, MENSAGENS_DO_SITE)}>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
