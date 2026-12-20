/**
 * O relógio do criador de vídeo, partilhado pela cena, pela linha do tempo e
 * pela gravação. Fica num ref (e não no estado do React) porque muda em
 * todas as imagens.
 *
 *   t        — o instante da pré-visualização, em segundos
 *   aTocar   — se o tempo anda
 *   duracao  — no fim, volta ao início
 *   fixo     — o instante a desenhar ao gravar; null na pré-visualização
 *   ouvintes — funções (t, voltouAoInicio) avisadas em cada imagem
 */
export const novoRelogio = duracao => ({ t: 0, aTocar: false, duracao, fixo: null, ouvintes: new Set() });

/** Faz andar o tempo da pré-visualização e avisa quem o mostra */
export function avancar(r, segundos) {
  if (r.fixo !== null) return;
  if (r.aTocar) {
    r.t += Math.min(segundos, 0.1); // se a página ficou parada, não salta para a frente
    if (r.t >= r.duracao) {
      r.t = 0;
      r.ouvintes.forEach(f => f(0, true));
    }
  }
  r.ouvintes.forEach(f => f(r.t, false));
}

/** O instante que se está a desenhar */
export const instanteDo = relogio => relogio.current.fixo ?? relogio.current.t;

/** Camada do three.js das ajudas ao ecrã (o contorno do objeto escolhido): não fazem sombra nem reflexo */
export const CAMADA_AJUDAS = 1;
