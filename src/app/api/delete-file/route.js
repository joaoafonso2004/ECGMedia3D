import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { NextResponse } from 'next/server';
import { chaveValida } from '@/lib/ficheiros';
import { sessaoDoPedido, podeApagarEsteFicheiro } from '@/lib/servidor';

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

/* Apaga do R2 um ficheiro pelo nome. Só quem pode apagar o conteúdo a que
   o ficheiro pertence o apaga (regra em lib/ficheiros.js). */
export async function POST(request) {
  try {
    const sessao = await sessaoDoPedido();
    if (!sessao.user) {
      return NextResponse.json({ error: 'É preciso iniciar sessão.' }, { status: 401 });
    }

    const { fileName } = await request.json().catch(() => ({}));
    if (!chaveValida(fileName)) {
      return NextResponse.json({ error: 'Nome do ficheiro em falta ou inválido.' }, { status: 400 });
    }

    if (!(await podeApagarEsteFicheiro(sessao, fileName))) {
      return NextResponse.json({ error: 'Não podes apagar este ficheiro.' }, { status: 403 });
    }

    const bucketName = process.env.R2_BUCKET_NAME ?? 'media3d-modelos';
    await getR2Client().send(new DeleteObjectCommand({ Bucket: bucketName, Key: fileName }));

    return NextResponse.json({ success: true }, { status: 200 });

  } catch (err) {
    console.error('[API/delete-file] Erro:', err);
    return NextResponse.json(
      { error: err.message ?? 'Erro interno no servidor.' },
      { status: 500 }
    );
  }
}
