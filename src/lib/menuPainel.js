/**
 * Menu do painel, montado a partir de uma configuração (e não de listas
 * fixas em cada layout).
 *
 * Cada item diz:
 *   • que permissão é precisa (basta uma das que estiverem na lista);
 *   • que parte do painel tem de estar ligada no tipo de entidade
 *     (biblioteca, criador de vídeo, modelos 3D, aprovação);
 *   • como se escreve: com os termos do tipo ("Serviços", "As minhas submissões")
 *     ou, nos nomes que são iguais para todos, com as mensagens (painel.menu).
 *
 * Um item aparece se a parte estiver ligada E a pessoa tiver a permissão.
 * O editor de tipos usa isto na pré-visualização; o painel único (/painel)
 * vai usar o mesmo.
 */

import { osMeus } from './terminologia.js';

/** Nome da função base no plural (ex.: "Alunos"), para o item dos membros. */
function membros(termos, funcaoBase, texto) {
  return termos[`funcao.${funcaoBase}`]?.plural ?? texto('membros');
}

export const MENU_PAINEL = [
  { id: 'inicio',        grupo: 'geral',     icone: 'grelha',   href: '/painel',               rotulo: (t, base, texto) => texto('inicio') },
  { id: 'aprovacoes',    grupo: 'geral',     icone: 'visto',    href: '/painel/aprovacoes',    rotulo: (t, base, texto) => texto('aprovacoes'),
    permissoes: ['aprovar_trabalhos'], parte: 'aprovacao' },
  { id: 'meus_trabalhos', grupo: 'geral',    icone: 'enviar',   href: '/painel/trabalhos',     rotulo: t => osMeus(t.trabalho),
    permissoes: ['submeter_trabalhos'] },
  { id: 'biblioteca',    grupo: 'geral',     icone: 'livro',    href: '/painel/biblioteca',    rotulo: t => t.biblioteca.singular,
    parte: 'biblioteca' },

  { id: 'programas',     grupo: 'estrutura', icone: 'chapeu',   href: '/painel/programas',     rotulo: t => t.programa.plural,
    permissoes: ['gerir_programas'] },
  { id: 'modulos',       grupo: 'estrutura', icone: 'livro',    href: '/painel/modulos',       rotulo: t => t.modulo.plural,
    permissoes: ['gerir_modulos'] },
  { id: 'projetos',      grupo: 'estrutura', icone: 'pasta',    href: '/painel/projetos',      rotulo: t => t.projeto.plural,
    permissoes: ['gerir_projetos'] },
  { id: 'membros',       grupo: 'estrutura', icone: 'pessoas',  href: '/painel/membros',       rotulo: membros,
    permissoes: ['gerir_membros'] },

  { id: 'modelos',       grupo: 'conteudo',  icone: 'cubo',     href: '/painel/modelos',       rotulo: (t, base, texto) => texto('modelos'),
    permissoes: ['gerir_conteudo_3d'], parte: 'modelos_3d' },
  { id: 'videos',        grupo: 'conteudo',  icone: 'video',    href: '/painel/videos',        rotulo: (t, base, texto) => texto('videos'),
    permissoes: ['gerir_conteudo_3d'] },
  { id: 'criador',       grupo: 'conteudo',  icone: 'claquete', href: '/painel/criador',       rotulo: (t, base, texto) => texto('criador'),
    permissoes: ['usar_criador_video'], parte: 'criador_video' },

  { id: 'entidade',      grupo: 'conta',     icone: 'edificio', href: '/painel/entidade',      rotulo: t => t.entidade.singular,
    permissoes: ['gerir_entidade'] },
  { id: 'termos',        grupo: 'conta',     icone: 'texto',    href: '/painel/termos',        rotulo: (t, base, texto) => texto('termos'),
    permissoes: ['gerir_funcoes_e_termos'] },
  { id: 'notificacoes',  grupo: 'conta',     icone: 'sino',     href: '/painel/notificacoes',  rotulo: (t, base, texto) => texto('notificacoes') },
  { id: 'perfil',        grupo: 'conta',     icone: 'pessoa',   href: '/painel/perfil',        rotulo: (t, base, texto) => texto('perfil') },
];

/**
 * Itens do menu para quem tem estas permissões, num tipo com esta configuração.
 *   permissoes:  as permissões da pessoa (todas as funções que tem juntas)
 *   config:      a configuração do tipo (partes ligadas)
 *   termos:      os termos do tipo (como em resolverTermos)
 *   funcaoBase:  o slug da função base (para o nome do item dos membros)
 *   texto:       os textos de painel.menu, no idioma escolhido
 * Devolve [{ id, grupo, icone, href, rotulo }], com { divisor: true } entre grupos.
 */
export function itensDoMenu({ permissoes = [], config = {}, termos, funcaoBase = null, texto }) {
  const tem = new Set(permissoes);
  const visiveis = MENU_PAINEL.filter(item =>
    (!item.parte || config[item.parte] !== false) &&
    (!item.permissoes || item.permissoes.some(p => tem.has(p)))
  );

  const itens = [];
  for (const [i, item] of visiveis.entries()) {
    if (i > 0 && visiveis[i - 1].grupo !== item.grupo) itens.push({ divisor: true });
    itens.push({
      id: item.id,
      grupo: item.grupo,
      icone: item.icone,
      href: item.href,
      rotulo: item.rotulo(termos, funcaoBase, texto),
    });
  }
  return itens;
}
