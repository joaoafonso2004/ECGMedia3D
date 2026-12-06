import { NextResponse } from 'next/server';
import { sessaoDoPedido, enviarParaArmazenamento } from '@/lib/servidor';

/* Envia um ficheiro para a pasta de quem pediu, no Supabase Storage.
   Só as páginas antigas usam esta rota (até 4,5 MB, o limite da Vercel);
   o painel novo envia diretamente do browser (lib/envio.js). */
export async function POST(request) {
  const sessao = await sessaoDoPedido();
  if (!sessao.user) {
    return NextResponse.json({ error: 'É preciso iniciar sessão para enviar ficheiros.' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'Nenhum ficheiro enviado.' }, { status: 400 });
    }

    const r = await enviarParaArmazenamento(sessao, file);
    if (r.erro) return NextResponse.json({ error: r.erro }, { status: r.estado });
    return NextResponse.json({ url: r.url, fileName: r.caminho }, { status: 200 });
  } catch (err) {
    console.error('[API/upload] Erro:', err);
    return NextResponse.json({ error: 'Não foi possível enviar o ficheiro.' }, { status: 500 });
  }
}
