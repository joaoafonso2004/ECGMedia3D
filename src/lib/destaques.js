/**
 * Os projetos em destaque na página inicial: três no palco 3D e quatro nos cartões.
 *
 * São escolhidos à mão, por serem variados e virem de entidades diferentes. Se algum for
 * apagado, entra no lugar dele um projeto recente com modelo 3D, por isso a página nunca fica vazia.
 */

import { imagemDoProjeto, modeloDoProjeto } from './capaDoProjeto.js';

const NO_PALCO = [21, 50, 28];          // raposa, coração, cadeira
const NOS_CARTOES = [22, 54, 33, 46];   // dragão, cadeira de rodas, planta, câmara
const ANIMACAO = { 21: 1 };             // a animação que toca no palco (a raposa anda)

/** Junta ao projeto o que a página mostra; null se lhe faltar o caminho até à entidade */
function preparar(projeto) {
  const modulo = projeto.modulo;
  const programa = modulo?.programa;
  const entidade = programa?.entidade;
  if (!entidade?.slug || !programa.codigo) return null;
  return {
    id: projeto.id_projetos,
    titulo: projeto.titulo,
    onde: [modulo.nome, entidade.nome].filter(Boolean).join(' · '),
    entidade: entidade.slug,
    caminho: `/${entidade.slug}/${programa.codigo.toLowerCase()}/${modulo.id_modulo}/${projeto.id_projetos}`,
    imagem: imagemDoProjeto(projeto, modulo),
    modelo: modeloDoProjeto(projeto),
    animacao: ANIMACAO[projeto.id_projetos] ?? 0,
  };
}

/** Os da lista `ids` que existem, completados com os primeiros de `resto`, à vez entre entidades */
function completar(ids, disponiveis, resto) {
  const escolhidos = ids.map(id => disponiveis.find(p => p.id === id)).filter(Boolean);
  while (escolhidos.length < ids.length) {
    const vezes = p => escolhidos.filter(e => e.entidade === p.entidade).length;
    const livres = resto.filter(p => !escolhidos.includes(p));
    if (livres.length === 0) break;
    escolhidos.push(livres.reduce((melhor, p) => (vezes(p) < vezes(melhor) ? p : melhor)));
  }
  return escolhidos;
}

/** projetos: do mais recente para o mais antigo. Devolve { palco, cartoes }. */
export function escolherDestaques(projetos = []) {
  const todos = projetos.map(preparar).filter(p => p?.modelo && p.titulo);
  const reservados = new Set([...NO_PALCO, ...NOS_CARTOES]);
  const resto = todos.filter(p => !reservados.has(p.id));
  // No palco a imagem aparece antes do modelo, por isso quem não tem imagem só vai para os cartões
  const palco = completar(NO_PALCO, todos.filter(p => p.imagem), resto.filter(p => p.imagem));
  const cartoes = completar(NOS_CARTOES, todos, resto.filter(p => !palco.includes(p)));
  return { palco, cartoes };
}

/** Os destaques da base de dados; vazios se a consulta falhar (o resto da página aparece na mesma) */
export async function getDestaques(sb) {
  const { data, error } = await sb
    .from('projetos')
    .select(`id_projetos, titulo, projeto_url,
      media_items!id_projetos ( tipo, url ),
      modulo ( id_modulo, nome, modulo_media ( media_items ( tipo, url ) ),
        programa ( codigo, entidade ( nome, slug ) ) )`)
    .order('id_projetos', { ascending: false });
  if (error) console.error('[Supabase] Erro ao carregar os destaques:', error.message);
  return escolherDestaques(data ?? []);
}
