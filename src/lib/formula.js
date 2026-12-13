/**
 * Fórmulas do criador de vídeo: a pessoa escreve, por exemplo, "3*cos(2*t)"
 * e o modelo segue esse caminho. O texto é lido por um analisador próprio
 * (números, parênteses, operações e uma lista fechada de funções). Nunca é
 * executado como código, por isso uma fórmula não consegue fazer mais nada
 * além de contas.
 *
 *   t = segundos desde o início, d = duração do vídeo, p = t / d (de 0 a 1),
 *   som = a força da música nesse instante (de 0 a 1)
 *
 * Testes em tests/formula.test.mjs.
 */

export const MAX_FORMULA = 160; // caracteres
const VARIAVEIS = ['t', 'd', 'p', 'som'];

const limitar = (n, a, b) => Math.min(b, Math.max(a, n));
const passagem = (a, b, x) => {
  const k = limitar((x - a) / (b - a || 1e-9), 0, 1);
  return k * k * (3 - 2 * k);
};

/** nome → [quantos valores leva (-1 = os que forem), função] */
const FUNCOES = {
  sin: [1, Math.sin],
  cos: [1, Math.cos],
  tan: [1, Math.tan],
  abs: [1, Math.abs],
  sqrt: [1, n => Math.sqrt(Math.max(0, n))],
  exp: [1, Math.exp],
  log: [1, n => Math.log(Math.max(1e-9, n))],
  floor: [1, Math.floor],
  round: [1, Math.round],
  sign: [1, Math.sign],
  pow: [2, Math.pow],
  mod: [2, (a, b) => a - b * Math.floor(a / (b || 1e-9))],
  min: [-1, Math.min],
  max: [-1, Math.max],
  clamp: [3, limitar],                   // clamp(x, mínimo, máximo)
  smooth: [3, passagem],                 // smooth(a, b, x): passa devagar de 0 a 1 enquanto x vai de a até b
  step: [2, (a, x) => (x >= a ? 1 : 0)], // step(a, x): 0 antes de a, 1 a partir daí
};
// Os mesmos, como se aprendem na escola
const OUTROS_NOMES = { sen: 'sin', tg: 'tan', raiz: 'sqrt', resto: 'mod', suave: 'smooth', degrau: 'step', ln: 'log' };
const CONSTANTES = { pi: Math.PI, e: Math.E };

/** Erro para a pessoa ler */
export class ErroFormula extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroFormula';
  }
}

/** "2*sen(t)" → [número 2, sinal *, nome sen, sinal (, nome t, sinal )] */
function partir(texto) {
  const pecas = [];
  const padrao = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([a-zA-Z]+)|([-+*/^%(),]))/y;
  let i = 0;
  while (texto.slice(i).trim()) {
    padrao.lastIndex = i;
    const m = padrao.exec(texto);
    if (!m) throw new ErroFormula(`Não percebo "${texto.slice(i).trim()[0]}".`);
    if (m[1] !== undefined) pecas.push({ tipo: 'numero', valor: Number(m[1]) });
    else if (m[2] !== undefined) pecas.push({ tipo: 'nome', valor: m[2].toLowerCase() });
    else pecas.push({ tipo: 'sinal', valor: m[3] });
    i = padrao.lastIndex;
  }
  return pecas;
}

/**
 * Lê a fórmula e devolve uma função ({ t, d, som }) → número.
 * Lança ErroFormula se a fórmula não fizer sentido.
 */
export function lerFormula(texto) {
  if (typeof texto !== 'string' || !texto.trim()) throw new ErroFormula('Falta a fórmula.');
  if (texto.length > MAX_FORMULA) throw new ErroFormula(`A fórmula tem no máximo ${MAX_FORMULA} caracteres.`);
  const pecas = partir(texto);
  let i = 0;
  const comer = valor => {
    if (pecas[i]?.tipo !== 'sinal' || pecas[i].valor !== valor) return false;
    i += 1;
    return true;
  };

  // Da operação mais fraca para a mais forte: soma → produto → sinal → potência → valor
  function soma() {
    let a = produto();
    for (;;) {
      const antes = a;
      if (comer('+')) { const b = produto(); a = v => antes(v) + b(v); }
      else if (comer('-')) { const b = produto(); a = v => antes(v) - b(v); }
      else return a;
    }
  }
  function produto() {
    let a = sinal();
    for (;;) {
      const antes = a;
      if (comer('*')) { const b = sinal(); a = v => antes(v) * b(v); }
      else if (comer('/')) { const b = sinal(); a = v => antes(v) / b(v); }
      else if (comer('%')) { const b = sinal(); a = v => FUNCOES.mod[1](antes(v), b(v)); }
      else return a;
    }
  }
  function sinal() {
    if (comer('-')) { const a = sinal(); return v => -a(v); }
    if (comer('+')) return sinal();
    return potencia();
  }
  function potencia() {
    const a = valor();
    if (!comer('^')) return a;
    const b = sinal();
    return v => Math.pow(a(v), b(v));
  }
  function valor() {
    const peca = pecas[i];
    if (!peca) throw new ErroFormula('A fórmula está incompleta.');
    i += 1;
    if (peca.tipo === 'numero') return () => peca.valor;
    if (peca.tipo === 'sinal') {
      if (peca.valor !== '(') throw new ErroFormula(`Não esperava "${peca.valor}" aqui.`);
      const a = soma();
      if (!comer(')')) throw new ErroFormula('Falta fechar um parêntese.');
      return a;
    }
    const nome = Object.hasOwn(OUTROS_NOMES, peca.valor) ? OUTROS_NOMES[peca.valor] : peca.valor;
    if (VARIAVEIS.includes(nome)) return v => v[nome];
    if (Object.hasOwn(CONSTANTES, nome)) return () => CONSTANTES[nome];
    if (!Object.hasOwn(FUNCOES, nome)) throw new ErroFormula(`Não conheço "${peca.valor}".`);
    if (!comer('(')) throw new ErroFormula(`Depois de "${peca.valor}" falta o parêntese.`);
    const valores = [soma()];
    while (comer(',')) valores.push(soma());
    if (!comer(')')) throw new ErroFormula('Falta fechar um parêntese.');
    const [quantos, f] = FUNCOES[nome];
    if (quantos > 0 && valores.length !== quantos) {
      throw new ErroFormula(`"${peca.valor}" leva ${quantos} ${quantos === 1 ? 'valor' : 'valores'}.`);
    }
    return v => f(...valores.map(a => a(v)));
  }

  const conta = soma();
  if (i < pecas.length) throw new ErroFormula(`Não esperava "${pecas[i].valor}" aqui.`);
  return ({ t, d, som = 0 }) => {
    const r = conta({ t, d, som, p: d > 0 ? t / d : 0 });
    return Number.isFinite(r) ? r : 0; // uma divisão por zero não estraga o vídeo
  };
}

/** O que está errado na fórmula (para mostrar ao lado do campo), ou null se estiver bem */
export function erroDaFormula(texto) {
  try {
    lerFormula(texto);
    return null;
  } catch (e) {
    return e.message;
  }
}

/* A mesma fórmula é calculada em todas as imagens do vídeo: lê-se uma só vez */
const lidas = new Map();

/** O resultado da fórmula, ou null se ela não fizer sentido */
export function calcular(texto, instante) {
  let conta = lidas.get(texto);
  if (conta === undefined) {
    try { conta = lerFormula(texto); } catch { conta = null; }
    if (lidas.size > 500) lidas.clear();
    lidas.set(texto, conta);
  }
  return conta ? conta(instante) : null;
}
