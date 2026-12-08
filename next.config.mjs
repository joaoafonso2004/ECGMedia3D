/**
 * Páginas do painel antigo do aluno (/utilizador) que já passaram para o
 * painel novo. Quem abre um link antigo (as notificações já guardadas, por
 * exemplo) vai para a página nova. O criador de vídeo fica em
 * /utilizador/video-creator até ser refeito (Fase 3).
 */
export const PAGINAS_DO_ALUNO = [
  { source: '/utilizador',                destination: '/painel' },
  { source: '/utilizador/dashboard',      destination: '/painel' },
  // As notificações de aprovação e de rejeição apontam para aqui
  { source: '/utilizador/biblioteca',     destination: '/painel/trabalhos' },
  { source: '/utilizador/biblioteca/:id', destination: '/painel/biblioteca' },
  { source: '/utilizador/notificacoes',   destination: '/painel/notificacoes' },
  { source: '/utilizador/perfil',         destination: '/painel/perfil' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  headers: async () => [
    {
      source: '/admin/video-creator',
      headers: [
        { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        { key: 'Cross-Origin-Opener-Policy',   value: 'same-origin'  },
      ],
    },
  ],
  redirects: async () => PAGINAS_DO_ALUNO.map(r => ({ ...r, permanent: false })),
};

export default nextConfig;
