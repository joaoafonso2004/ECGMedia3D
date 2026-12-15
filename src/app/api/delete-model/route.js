import { NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { sessaoDoPedido, apagarDoArmazenamento } from '@/lib/servidor';

/* Apaga o ficheiro de um conteúdo, a partir do seu endereço público.
   Só quem pode apagar esse conteúdo (ou quem enviou o ficheiro) o apaga
   (regra em lib/ficheiros.js). Links externos não se apagam. */
export async function DELETE(request) {
  const texto = await getTranslations('painel.ficheiro');
  try {
    const sessao = await sessaoDoPedido();
    if (!sessao.user) {
      return NextResponse.json({ error: texto('semSessao') }, { status: 401 });
    }

    const { url } = await request.json().catch(() => ({}));
    if (typeof url !== 'string' || !url) {
      return NextResponse.json({ error: texto('semEndereco') }, { status: 400 });
    }

    const r = await apagarDoArmazenamento(sessao, url);
    if (r.estado === 403) {
      return NextResponse.json({ error: texto('naoPodesApagar') }, { status: 403 });
    }
    return NextResponse.json({ ok: true, fileName: r.caminho }, { status: 200 });
  } catch (err) {
    console.error('[API/delete-model] Erro:', err);
    return NextResponse.json({ error: texto('naoApagado') }, { status: 500 });
  }
}
