/**
 * A imagem que aparece quando se cola a ligação de um projeto numa mensagem: a capa do projeto,
 * em JPEG de 1200 × 630, que todas as aplicações abrem. Sem capa, usa a imagem geral do site.
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { supabase } from '@/lib/supabase';
import { imagemDoProjeto } from '@/lib/capaDoProjeto';
import { lerImagem } from '@/lib/ficheiroRemoto';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/jpeg';
export const dynamic = 'force-dynamic';

async function getImagem(id) {
  if (!/^\d+$/.test(id)) return null;
  const { data } = await supabase
    .from('projetos')
    .select('id_projetos, projeto_url, media_items!id_projetos ( tipo, url ), modulo ( modulo_media ( media_items ( tipo, url ) ) )')
    .eq('id_projetos', id)
    .maybeSingle();
  return data && imagemDoProjeto(data, data.modulo);
}

async function capa(id) {
  try {
    const url = await getImagem(id);
    const original = url && await lerImagem(url);
    if (!original) return null;
    return await sharp(original)
      .resize(size.width, size.height, { fit: 'cover' })
      .flatten({ background: '#ebe9e3' })
      .jpeg({ quality: 84 })
      .toBuffer();
  } catch (erro) {
    console.error('Não foi possível preparar a imagem de partilha:', erro.message);
    return null;
  }
}

export default async function ImagemDePartilha({ params }) {
  const { projeto } = await params;
  const imagem = await capa(projeto) ?? await readFile(join(process.cwd(), 'src/app/opengraph-image.jpg'));
  return new Response(imagem, {
    headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=3600, s-maxage=86400' },
  });
}
