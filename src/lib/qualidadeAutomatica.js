/**
 * A qualidade do 3D ajusta-se ao aparelho: se as imagens saem devagar, desenham-se menos píxeis.
 *
 * Num telemóvel ou num portátil fraco, o que mais pesa é o número de píxeis. O medidor conta as
 * imagens por segundo e, quando ficam poucas durante uns segundos, desce um degrau. Não volta a
 * subir, para a nitidez não andar a mudar à vista, e o degrau vale para o resto da visita.
 * Só contas, sem browser. Testes em tests/qualidade_automatica.test.mjs.
 */

/** Parte da densidade de píxeis do ecrã em cada degrau */
export const DEGRAUS = [1, 0.75, 0.55, 0.4];

const POUCAS = 24;        // imagens por segundo; os modos de poupança dos browsers ficam nas 30
const JANELA = 1.5;       // segundos de cada medição
const SEGUIDAS = 2;       // medições más seguidas para descer
const PAUSA = 0.5;        // um intervalo destes é o separador escondido, e não um aparelho lento
const MENOR_DENSIDADE = 0.5;

let degrauDaVisita = 0;
export const degrauAtual = () => degrauDaVisita;

/**
 * Devolve medir(segundos desde a imagem anterior), que avisa com o degrau novo quando é preciso descer.
 * Sem a página em foco, o próprio browser atrasa as imagens: chama-se medir(0) e a contagem recomeça.
 */
export function criarMedidor(aoDescer, degrau = degrauDaVisita) {
  let tempo = 0, imagens = 0, mas = 0;
  return segundos => {
    if (degrau >= DEGRAUS.length - 1) return;
    if (!(segundos > 0) || segundos > PAUSA) {
      tempo = 0;
      imagens = 0;
      mas = 0;
      return;
    }
    tempo += segundos;
    imagens++;
    if (tempo < JANELA) return;
    mas = imagens / tempo < POUCAS ? mas + 1 : 0;
    tempo = 0;
    imagens = 0;
    if (mas < SEGUIDAS) return;
    mas = 0;
    degrau++;
    degrauDaVisita = Math.max(degrauDaVisita, degrau);
    aoDescer(degrau);
  };
}

/** A densidade com que se desenha: a do ecrã, até `maximo`, vezes a parte do degrau */
export function densidade(doEcra, maximo, degrau) {
  const inteira = Math.min(Math.max(1, doEcra || 1), maximo);
  return Math.max(MENOR_DENSIDADE, inteira * DEGRAUS[Math.min(degrau, DEGRAUS.length - 1)]);
}

/** Telemóvel em poupança de dados ou com pouca memória: o modelo não carrega sozinho */
export function deveEsperar() {
  if (typeof navigator === 'undefined') return false;
  return Boolean(navigator.connection?.saveData) || (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2);
}
