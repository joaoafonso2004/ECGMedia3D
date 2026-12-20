/**
 * Assistente do criador de vídeo (as regras estão em src/lib/assistente.js).
 *
 *   GET  → { disponivel }: se o servidor tem o assistente configurado (o
 *          criador esconde-o quando não tem).
 *   POST { pedido, modelos, atual } → { mudancas, falta }: pede sessão
 *          iniciada e tem um limite de pedidos por pessoa. A chave do serviço
 *          fica só aqui, no servidor.
 */

import { NextResponse } from 'next/server';
import { getLocale, getTranslations } from 'next-intl/server';
import { idiomaDoLocale } from '@/lib/idiomas';
import { sessaoDoPedido } from '@/lib/servidor';
import { ErroAssistente, criarLimite, ligacaoDoAmbiente, pedirMudancas } from '@/lib/assistente';

export const maxDuration = 60; // segundos: pode ter de esperar pela vez no serviço

const verificarLimite = criarLimite();

export async function GET() {
  return NextResponse.json({ disponivel: Boolean(ligacaoDoAmbiente()) });
}

export async function POST(request) {
  const texto = await getTranslations('criador.assistente.erros');
  const { user } = await sessaoDoPedido();
  if (!user) return NextResponse.json({ erro: texto('entrar') }, { status: 401 });

  const limite = verificarLimite(user.id);
  if (!limite.permitido) {
    const minutos = Math.max(1, Math.ceil(limite.esperaSegundos / 60));
    return NextResponse.json(
      { erro: texto('limite', { minutos }) },
      { status: 429 });
  }

  const corpo = await request.json().catch(() => null);
  try {
    const resultado = await pedirMudancas({
      pedido: corpo?.pedido,
      modelos: corpo?.modelos,
      atual: corpo?.atual,
      ligacao: ligacaoDoAmbiente(),
      idioma: idiomaDoLocale(await getLocale()),
    });
    return NextResponse.json(resultado);
  } catch (e) {
    if (e instanceof ErroAssistente) return NextResponse.json({ erro: texto(e.chave, e.valores) }, { status: e.estado });
    return NextResponse.json({ erro: texto('falhou') }, { status: 500 });
  }
}
