/** Página /painel/notificacoes: o histórico completo dos avisos da pessoa. */

import { getTranslations } from 'next-intl/server';
import NotificacoesPagina from '@/components/NotificacoesPagina';

export async function generateMetadata() {
  const texto = await getTranslations('painel.notificacoes');
  return { title: texto('tituloPagina') };
}

export default function PainelNotificacoesPage() {
  return <NotificacoesPagina />;
}
