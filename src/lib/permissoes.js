/**
 * Catálogo de permissões das funções.
 *
 * É o mesmo da base de dados (catalogo_permissoes(), na migração
 * 20261128_tipos_funcoes.sql): a tabela funcoes só aceita estas chaves e
 * as regras de segurança usam-nas através de tem_permissao(...).
 * Um teste confirma que as duas listas são iguais.
 *
 * As descrições estão em messages/<idioma>.json (plataforma.permissoes) e
 * usam os termos do tipo de entidade (módulo, trabalho…).
 */

import { minuscula } from './terminologia.js';

export const PERMISSOES = [
  { chave: 'submeter_trabalhos',     grupo: 'trabalhos' },
  { chave: 'aprovar_trabalhos',      grupo: 'trabalhos' },
  { chave: 'gerir_projetos',         grupo: 'conteudo' },
  { chave: 'gerir_conteudo_3d',      grupo: 'conteudo' },
  { chave: 'usar_criador_video',     grupo: 'conteudo' },
  { chave: 'gerir_modulos',          grupo: 'estrutura' },
  { chave: 'gerir_programas',        grupo: 'estrutura' },
  { chave: 'gerir_entidade',         grupo: 'estrutura' },
  { chave: 'gerir_membros',          grupo: 'pessoas' },
  { chave: 'gerir_funcoes_e_termos', grupo: 'pessoas' },
  { chave: 'ver_estatisticas',       grupo: 'pessoas' },
];

export const CHAVES_PERMISSOES = PERMISSOES.map(p => p.chave);

/** Grupos para mostrar as permissões arrumadas no editor (os nomes estão em plataforma.permissoes.grupos). */
export const GRUPOS_PERMISSOES = ['trabalhos', 'conteudo', 'estrutura', 'pessoas'];

/**
 * Descrição de uma permissão com os termos do tipo de entidade:
 * num hospital, "Aprovar e rejeitar submissões" e "Criar e editar serviços".
 * texto: as mensagens de plataforma.permissoes, no idioma dos termos.
 */
export function descreverPermissao(chave, termos, texto) {
  const plural = t => minuscula(t.plural);
  const entidade = { termo: minuscula(termos.entidade.singular), genero: termos.entidade.genero };
  switch (chave) {
    case 'submeter_trabalhos':     return texto('submeter_trabalhos', { trabalhos: plural(termos.trabalho) });
    case 'aprovar_trabalhos':      return texto('aprovar_trabalhos', { trabalhos: plural(termos.trabalho) });
    case 'gerir_projetos':         return texto('gerir_projetos', { projetos: plural(termos.projeto) });
    case 'gerir_conteudo_3d':      return texto('gerir_conteudo_3d');
    case 'usar_criador_video':     return texto('usar_criador_video');
    case 'gerir_modulos':          return texto('gerir_modulos', { modulos: plural(termos.modulo) });
    case 'gerir_programas':        return texto('gerir_programas', { programas: plural(termos.programa) });
    case 'gerir_entidade':         return texto('gerir_entidade', entidade);
    case 'gerir_membros':          return texto('gerir_membros');
    case 'gerir_funcoes_e_termos': return texto('gerir_funcoes_e_termos', entidade);
    case 'ver_estatisticas':       return texto('ver_estatisticas');
    default:                       return chave;
  }
}

/** A função (linha de `funcoes`, com o array `permissoes`) tem esta permissão? */
export function funcaoTem(funcao, permissao) {
  return Array.isArray(funcao?.permissoes) && funcao.permissoes.includes(permissao);
}
