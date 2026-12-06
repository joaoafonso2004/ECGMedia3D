import { NextResponse } from 'next/server';
import { sessaoDoPedido, apagarDoArmazenamento } from '@/lib/servidor';

/* Apaga um ficheiro pelo endereço público ({ url }). Só quem pode apagar o
   conteúdo a que o ficheiro pertence (ou quem o enviou) o apaga (regra em
   lib/ficheiros.js). Faz o mesmo que DELETE /api/delete-model. */
export async function POST(request) {
  try {
    const sessao = await sessaoDoPedido();
    if (!sessao.user) {
      return NextResponse.json({ error: 'É preciso iniciar sessão.' }, { status: 401 });
    }

    const { url } = await request.json().catch(() => ({}));
    if (typeof url !== 'string' || !url) {
      return NextResponse.json({ error: 'URL do ficheiro em falta.' }, { status: 400 });
    }

    const r = await apagarDoArmazenamento(sessao, url);
    if (r.estado === 403) {
      return NextResponse.json({ error: 'Não podes apagar este ficheiro.' }, { status: 403 });
    }
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (err) {
    console.error('[API/delete-file] Erro:', err);
    return NextResponse.json({ error: 'Não foi possível apagar o ficheiro.' }, { status: 500 });
  }
}
