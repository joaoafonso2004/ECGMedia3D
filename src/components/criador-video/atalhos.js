/**
 * Mover, rodar e escalar com o teclado e o rato no criador de vídeo (G, R e S).
 * Prepara o gesto e aplica-o à cena; a cena original só muda quando se confirma.
 */

import { ALTURA_CENA, canaisDe, itemDaCena, mudarItem, mudarPontosDoEstudio, mudarValores, valoresDosPontos } from '../../lib/cenaVideo.js';
import { marcarPonto, valorNoInstante } from '../../lib/estudios/movimento.js';

export const FERRAMENTAS = [
  { valor: 'mover', rotulo: 'Mover', tecla: 'g' },
  { valor: 'rodar', rotulo: 'Rodar', tecla: 'r' },
  { valor: 'tamanho', rotulo: 'Escalar', tecla: 's' },
];

export function prepararTransformacao(cena, id, modo, segundos, posicao, altura) {
  const item = itemDaCena(cena, id);
  if (!item) return null;
  const camara = id === 'camara';
  const tipo = camara ? 'camara' : 'objeto';
  const estudio = Boolean(cena.estudio);
  const t = estudio ? segundos / cena.duracao : segundos;
  const pontos = cena.estudio?.estilo?.animacao?.[tipo] ?? [];
  const valores = estudio ? valorNoInstante(tipo, pontos, t) : valoresDosPontos(item, canaisDe(item), t);
  return { id, modo, tipo, t, estudio, valores, posicao, altura: Math.max(altura, 1), eixo: null, dx: 0, dy: 0 };
}

function camposDoGesto({ tipo, modo, estudio, valores: v, eixo, dx, dy, altura }) {
  const horizontal = Boolean(eixo) && eixo !== 'y';
  const delta = horizontal ? dx : -dy;
  const fracao = ALTURA_CENA / altura;
  if (tipo === 'camara') {
    if (modo === 'tamanho') {
      return estudio ? { zoom: v.zoom * Math.exp((dx - dy) * 0.005) } : { distancia: v.distancia * Math.exp((dy - dx) * 0.005) };
    }
    if (modo === 'rodar') {
      const [volta, elevar] = estudio ? ['azimute', 'elevacao'] : ['angulo', 'altura'];
      return {
        ...(!eixo || eixo === 'y' ? { [volta]: v[volta] + dx * 0.45 } : {}),
        ...(!eixo || eixo === 'x' ? { [elevar]: v[elevar] + (eixo ? dx : -dy) * 0.4 } : {}),
      };
    }
    const unidade = estudio ? 100 / altura : fracao;
    return {
      ...(!eixo || eixo === 'x' ? { x: v.x + dx * unidade } : {}),
      ...(!eixo || eixo === 'y' ? { y: v.y - dy * unidade } : {}),
    };
  }
  if (modo === 'tamanho') return { escala: v.escala * Math.exp((dx - dy) * 0.005) };
  if (modo === 'rodar') {
    const campo = e => estudio ? `rotacao${e.toUpperCase()}` : `r${e}`;
    if (eixo) return { [campo(eixo)]: v[campo(eixo)] + delta * 0.6 };
    return { [campo('y')]: v[campo('y')] + dx * 0.6, [campo('x')]: v[campo('x')] - dy * 0.6 };
  }
  const unidade = estudio ? 100 / altura : fracao;
  if (eixo) return { [eixo]: v[eixo] + delta * unidade };
  return { x: v.x + dx * unidade, y: v.y - dy * unidade };
}

export function transformarCena(cena, gesto) {
  if (!gesto.dx && !gesto.dy) return cena;
  const campos = camposDoGesto(gesto);
  if (!Object.keys(campos).some(campo => campos[campo] !== gesto.valores[campo])) return cena;
  if (!gesto.estudio) return mudarItem(cena, gesto.id, item => mudarValores(item, gesto.t, campos));
  return mudarPontosDoEstudio(cena, gesto.id, (pontos, tipo) => {
    const partida = !pontos.length && gesto.t > 0.002 ? marcarPonto(tipo, [], 0) : pontos;
    return marcarPonto(tipo, partida, gesto.t, campos);
  });
}
