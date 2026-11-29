import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { NextResponse } from 'next/server';
import { chaveDoUrl, chaveValida } from '@/lib/ficheiros';
import { sessaoDoPedido, podeApagarEsteFicheiro } from '@/lib/servidor';

/* ─── Cliente R2 (compatível com S3) ───────────────────────────── */
function getR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID;
  if (!accountId) throw new Error('R2_ACCOUNT_ID não definido no .env.local');

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId:     process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
}

/* Apaga do R2 o ficheiro de um conteúdo, a partir do seu endereço público.
   Só quem pode apagar esse conteúdo apaga o ficheiro (regra em lib/ficheiros.js). */
export async function DELETE(request) {
  try {
    const sessao = await sessaoDoPedido();
    if (!sessao.user) {
      return NextResponse.json({ error: 'É preciso iniciar sessão.' }, { status: 401 });
    }

    const { url } = await request.json().catch(() => ({}));
    // ex: https://pub-xxx.r2.dev/1234-modelo.glb  →  1234-modelo.glb
    const fileName = chaveDoUrl(url);
    if (!chaveValida(fileName)) {
      return NextResponse.json({ error: 'URL do ficheiro em falta ou inválido.' }, { status: 400 });
    }

    if (!(await podeApagarEsteFicheiro(sessao, fileName))) {
      return NextResponse.json({ error: 'Não podes apagar este ficheiro.' }, { status: 403 });
    }

    const bucketName = process.env.R2_BUCKET_NAME ?? 'media3d-modelos';
    await getR2Client().send(new DeleteObjectCommand({ Bucket: bucketName, Key: fileName }));

    return NextResponse.json({ ok: true, fileName }, { status: 200 });

  } catch (err) {
    console.error('[API/delete-model] Erro:', err);
    return NextResponse.json(
      { error: err.message ?? 'Erro interno no servidor.' },
      { status: 500 }
    );
  }
}
