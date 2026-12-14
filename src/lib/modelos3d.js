/**
 * Ajustes de um modelo 3D (escala, animação, rotação e posição), como os
 * guardam as colunas de media_items. Servem aos modelos dos cartões dos
 * módulos e ao logo 3D de cada programa.
 */

/** As animações do modelo no cartão do módulo */
export const ANIMACOES_MODULO = [
  { valor: 'none',     nome: 'Sem animação', descricao: 'Fica parado no centro' },
  { valor: 'zoom',     nome: 'Zoom',         descricao: 'Avança, roda 360° e recua' },
  { valor: 'rotation', nome: 'Rotação',      descricao: 'Roda sempre no lugar' },
  { valor: 'float',    nome: 'Flutuação',    descricao: 'Sobe e desce devagar' },
  { valor: 'pulse',    nome: 'Pulsar',       descricao: 'Cresce e encolhe' },
  { valor: 'custom',   nome: 'Do ficheiro',  descricao: 'A animação que vem no GLB' },
];

/** As animações do logo do programa */
export const ANIMACOES_LOGO = ANIMACOES_MODULO.filter(a => ['none', 'rotation', 'float'].includes(a.valor));

const numero = (v, padrao) => (typeof v === 'number' && Number.isFinite(v) ? v : padrao);

/** Os ajustes de um conteúdo (com os valores por omissão de cada caso) */
export function ajustesDoItem(item = {}, tipo = 'modulo') {
  const animacoes = tipo === 'logo' ? ANIMACOES_LOGO : ANIMACOES_MODULO;
  const animacao = animacoes.some(a => a.valor === item.animacao_tipo)
    ? item.animacao_tipo
    : tipo === 'logo' ? 'rotation' : 'zoom';
  return {
    escala: numero(item.escala, tipo === 'logo' ? 1 : 1.5),
    animacao,
    rotacaoX: numero(item.rotacao_x, 0),
    rotacaoY: numero(item.rotacao_y, 0),
    rotacaoZ: numero(item.rotacao_z, 0),
    posicaoX: numero(item.posicao_x, 0),
    posicaoY: numero(item.offset_y, 0),
  };
}

/** Os ajustes para gravar em media_items */
export function colunasDosAjustes(a) {
  return {
    escala: a.escala,
    animacao_tipo: a.animacao,
    rotacao_x: a.rotacaoX,
    rotacao_y: a.rotacaoY,
    rotacao_z: a.rotacaoZ,
    posicao_x: a.posicaoX,
    offset_y: a.posicaoY,
  };
}

/** Os limites de cada ajuste no editor */
export const LIMITES = {
  escala:   { min: 0.1, max: 5, passo: 0.05 },
  rotacao:  { min: -180, max: 180, passo: 1 },
  posicao:  { min: -2, max: 2, passo: 0.05 },
};

/* ─── A lista de modelos do criador de vídeo ───────────────────── */

const semSufixo = nome => nome.replace(/\s*\(GLB\)\s*$/i, '').trim() || nome;

/**
 * Cada modelo uma só vez: o mesmo ficheiro costuma estar no cartão do módulo
 * e na galeria do projeto, com nomes quase iguais.
 * Recebe e devolve [{ id, nome, url, rotacao }], por ordem alfabética. `ids`
 * junta os números dos repetidos, para as cenas guardadas com outro número
 * continuarem a encontrar o modelo.
 */
export function modelosSemRepetidos(lista) {
  const porFicheiro = new Map();
  for (const m of lista) {
    const chave = JSON.stringify([m.url, m.rotacao]);
    const ja = porFicheiro.get(chave);
    if (!ja) { porFicheiro.set(chave, { ...m, ids: [m.id] }); continue; }
    ja.ids.push(m.id);
    // Entre "Cadeira (GLB)" e "Cadeira", fica o segundo
    if (semSufixo(ja.nome) !== ja.nome && semSufixo(m.nome) === m.nome) Object.assign(ja, { id: m.id, nome: m.nome });
  }
  return [...porFicheiro.values()]
    .map(m => ({ ...m, nome: semSufixo(m.nome) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}
