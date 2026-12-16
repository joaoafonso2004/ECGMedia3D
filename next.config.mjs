import createNextIntlPlugin from 'next-intl/plugin';

/**
 * Páginas do painel antigo do aluno (/utilizador) que já passaram para o
 * painel novo. Quem abre um link antigo (as notificações já guardadas, por
 * exemplo) vai para a página nova.
 */
export const PAGINAS_DO_ALUNO = [
  { source: '/utilizador',                destination: '/painel' },
  { source: '/utilizador/dashboard',      destination: '/painel' },
  // As notificações de aprovação e de rejeição apontavam para aqui (até à migração 20261213_links_do_painel.sql)
  { source: '/utilizador/biblioteca',    destination: '/painel/trabalhos' },
  { source: '/utilizador/biblioteca/:id', destination: '/painel/biblioteca' },
  { source: '/utilizador/notificacoes',   destination: '/painel/notificacoes' },
  { source: '/utilizador/perfil',         destination: '/painel/perfil' },
  { source: '/utilizador/video-creator',  destination: '/painel/criador' },
];

/**
 * Páginas antigas do administrador (/admin) e do gestor (/gestor), que
 * passaram para o painel único.
 * As notificações de trabalhos por aprovar apontavam para /gestor/aprovacoes
 * (até à migração 20261213_links_do_painel.sql); os links guardados noutros
 * sítios continuam a funcionar.
 */
export const PAGINAS_DA_GESTAO = [
  { source: '/admin',                 destination: '/painel' },
  { source: '/admin/dashboard',       destination: '/painel' },
  { source: '/admin/notificacoes',    destination: '/painel/notificacoes' },
  { source: '/admin/entidades',       destination: '/painel/plataforma/entidades' },
  { source: '/admin/tipos',           destination: '/painel/plataforma/tipos' },
  { source: '/admin/tipos/:slug',     destination: '/painel/plataforma/tipos/:slug' },
  { source: '/admin/presets/:slug',   destination: '/painel/plataforma/presets/:slug' },
  { source: '/admin/programas',       destination: '/painel/programas' },
  { source: '/admin/logo',            destination: '/painel/programas' },
  { source: '/admin/disciplinas',     destination: '/painel/modulos' },
  { source: '/admin/projetos',        destination: '/painel/projetos' },
  { source: '/admin/modelos',         destination: '/painel/modelos' },
  { source: '/admin/videos',          destination: '/painel/videos' },
  { source: '/admin/gestores',        destination: '/painel/membros' },
  { source: '/admin/utilizadores',    destination: '/painel/membros' },
  { source: '/admin/terminologia',    destination: '/painel/termos' },
  { source: '/admin/video-creator',   destination: '/painel/criador' },
  { source: '/gestor',                destination: '/painel' },
  { source: '/gestor/dashboard',      destination: '/painel' },
  { source: '/gestor/aprovacoes',     destination: '/painel/aprovacoes' },
  { source: '/gestor/notificacoes',   destination: '/painel/notificacoes' },
  { source: '/gestor/disciplinas',    destination: '/painel/modulos' },
  { source: '/gestor/projetos',       destination: '/painel/projetos' },
  { source: '/gestor/modelos',        destination: '/painel/modelos' },
  { source: '/gestor/videos',         destination: '/painel/videos' },
  { source: '/gestor/utilizadores',   destination: '/painel/membros' },
  { source: '/gestor/:resto*',        destination: '/painel' },
];

/**
 * A entrada era /admin/login, mesmo para quem não gere nada. Passou para /entrar;
 * os links antigos (e o ?erro=link dos emails) continuam a funcionar.
 */
export const ENTRADA_ANTIGA = [
  { source: '/admin/login', destination: '/entrar' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  redirects: async () => [...ENTRADA_ANTIGA, ...PAGINAS_DO_ALUNO, ...PAGINAS_DA_GESTAO].map(r => ({ ...r, permanent: false })),
};

// Idiomas: a configuração de cada pedido está em src/i18n/request.js
const comIdiomas = createNextIntlPlugin('./src/i18n/request.js');

export default comIdiomas(nextConfig);
