/**
 * Os cenários do visualizador 3D: um fundo de cor, um pedestal e a luz de cada um.
 * Sem o three.js, para a escolha aparecer na página antes de o 3D carregar.
 * O nome de cada um está nas mensagens (site.cenarios.<id>).
 *
 *   fundo, base: a cor do fundo e do pedestal
 *   ambiente:    a força dos reflexos do estúdio
 *   luz:         a força da luz principal, que faz a sombra
 *   sombra:      quanto escurece a sombra do pedestal no chão
 */
export const CENARIOS = [
  { id: 'claro', fundo: '#dcd8d1', base: '#efebe4', ambiente: 0.55, luz: 2.6, sombra: 0.16 },
  { id: 'cor', fundo: '#b5573c', base: '#c8705a', ambiente: 0.55, luz: 2.8, sombra: 0.22 },
  { id: 'escuro', fundo: '#0d1424', base: '#26314a', ambiente: 0.4, luz: 2.6, sombra: 0.4 },
];

export const CENARIO_INICIAL = CENARIOS[0].id;

export const cenarioDe = id => CENARIOS.find(c => c.id === id) ?? null;
