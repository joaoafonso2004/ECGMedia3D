/**
 * Assistente do criador de vídeo (as regras estão em src/lib/assistente.js).
 *
 *   GET  → { disponivel }: se o servidor tem o assistente configurado (o
 *          criador esconde-o quando não tem).
 *   POST { pedido, modelos } → { campos, modelo, ignorados }: pede sessão
 *          iniciada e tem um limite de pedidos por pessoa. A chave do serviço
 *          fica só aqui, no servidor.
 */

import { NextResponse } from 'next/server';
import { sessaoDoPedido } from '@/lib/servidor';
import { ErroAssistente, criarLimite, ligacaoDoAmbiente, pedirConfiguracao } from '@/lib/assistente';

const verificarLimite = criarLimite();

export async function GET() {
  return NextResponse.json({ disponivel: Boolean(ligacaoDoAmbiente()) });
}

export async function POST(request) {
  const { user } = await sessaoDoPedido();
  if (!user) return NextResponse.json({ erro: 'Entra outra vez para usar o assistente.' }, { status: 401 });

  const limite = verificarLimite(user.id);
  if (!limite.permitido) {
    const minutos = Math.max(1, Math.ceil(limite.esperaSegundos / 60));
    return NextResponse.json(
      { erro: `Já fizeste muitos pedidos ao assistente. Tenta outra vez daqui a ${minutos} min, ou preenche os campos à mão.` },
      { status: 429 });
  }

  const corpo = await request.json().catch(() => null);
  try {
    const resultado = await pedirConfiguracao({
      pedido: corpo?.pedido,
      modelos: corpo?.modelos,
      ligacao: ligacaoDoAmbiente(),
    });
    return NextResponse.json(resultado);
  } catch (e) {
    if (e instanceof ErroAssistente) return NextResponse.json({ erro: e.message }, { status: e.estado });
    return NextResponse.json({ erro: 'O assistente falhou. Preenche os campos à mão.' }, { status: 500 });
  }
}
