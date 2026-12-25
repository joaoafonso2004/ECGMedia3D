/**
 * A imagem que representa um projeto fora da sua página: nos destaques do início, nos cartões
 * da entidade, na pesquisa e quando se partilha a ligação. Só contas, sem pedidos à base de dados.
 *
 * Um projeto vem com `projeto_url` e os anexos em `media_items`; o módulo, com `modulo_media`.
 */

import { tipoDoUrl, tipoMedia } from './media.js';

const nomeDoFicheiro = url => (url ?? '').split(/[?#]/)[0].split('/').pop().toLowerCase();
const mediaDoModulo = modulo => (modulo?.modulo_media ?? []).flatMap(mm => mm.media_items ?? []).filter(m => m.url);

/** O modelo 3D do projeto: o do próprio projeto, ou o primeiro anexado */
export function modeloDoProjeto(projeto) {
  if (tipoDoUrl(projeto?.projeto_url) === 'modelo') return projeto.projeto_url;
  return (projeto?.media_items ?? []).find(m => tipoMedia(m) === 'modelo')?.url ?? null;
}

/**
 * A imagem do projeto: a sua, ou a primeira anexada. A capa do módulo só serve se for do mesmo
 * modelo 3D, para não mostrar a imagem de outro projeto. null se não houver nenhuma.
 */
export function imagemDoProjeto(projeto, modulo = null) {
  if (tipoDoUrl(projeto?.projeto_url) === 'imagem') return projeto.projeto_url;
  const anexada = (projeto?.media_items ?? []).find(m => m.url && tipoMedia(m) === 'imagem')?.url;
  if (anexada) return anexada;

  const doModulo = mediaDoModulo(modulo);
  const modelo = nomeDoFicheiro(modeloDoProjeto(projeto));
  const mesmo = modelo && doModulo.some(m => tipoMedia(m) === 'modelo' && nomeDoFicheiro(m.url) === modelo);
  return (mesmo && doModulo.find(m => tipoMedia(m) === 'imagem')?.url) || null;
}

/** Os ids dos projetos que a pesquisa devolveu sem imagem (o id é o fim do caminho) */
export function projetosSemImagem(resultados = []) {
  return resultados
    .filter(r => r.tipo === 'projeto' && !r.imagem)
    .map(r => Number(r.caminho?.split('/').pop()))
    .filter(id => Number.isInteger(id) && id > 0);
}

/**
 * Até `n` imagens de um programa, para o mosaico do seu cartão: uma de cada módulo e só depois
 * a segunda de cada um, para se ver a variedade. Devolve [{ id, titulo, imagem }].
 */
export function mosaicoDoPrograma(modulos = [], n = 3) {
  const porModulo = modulos.map(m => (m.projetos ?? [])
    .map(p => ({ id: p.id_projetos, titulo: p.titulo, imagem: imagemDoProjeto(p, m) }))
    .filter(p => p.imagem));
  const maior = Math.max(0, ...porModulo.map(l => l.length));
  const vistas = new Set();
  return Array.from({ length: maior }, (_, volta) => porModulo.map(l => l[volta]).filter(Boolean)).flat()
    .filter(p => !vistas.has(p.imagem) && vistas.add(p.imagem))
    .slice(0, n);
}
