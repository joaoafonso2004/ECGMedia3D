/**
 * Assistente do criador de vídeo: a pessoa escreve o que quer ("três cadeiras
 * a dançar com confetes e a câmara a dar a volta") e recebe a cena montada,
 * que confirma antes de gravar e pode desfazer.
 *
 * O pedido vai para um serviço externo de conversa por texto, no formato
 * mais comum destes serviços (POST <url>/chat/completions). O endereço, a chave e o modelo
 * ficam no ambiente do servidor (ASSISTENTE_API_URL, ASSISTENTE_API_KEY e
 * ASSISTENTE_MODELO), nunca no browser. Sem eles, o assistente não aparece e
 * o criador funciona na mesma.
 *
 * A resposta é uma lista de mudanças em JSON. Nunca é usada diretamente:
 * aplicarMudancas passa tudo pelas regras de lib/cenaVideo.js, que só deixam
 * entrar o que existe no criador, dentro dos limites.
 * Usado pela rota /api/assistente-video; testes em tests/assistente.test.mjs.
 */

import { FICHEIROS, FORMATOS, FPS_POSSIVEIS, RESOLUCOES, aspetoDe } from './criadorVideo.js';
import {
  CAMARA_INICIAL, CANAIS, CANAIS_CAMARA, CENA_INICIAL, CHAOS, FORMAS, LIMITES, LUZES, MATERIAIS, MOVIMENTOS, MOVIMENTOS_CAMARA, MUSICAS,
  PARTICULAS, TRANSICOES, comChao, normalizarAmbiente, normalizarCamara, normalizarCena, normalizarObjeto, normalizarVideo, novoObjeto,
  proximoId, tamanhoDoModelo,
} from './cenaVideo.js';
import { CENAS_PRONTAS, MOVIMENTOS_PRONTOS, MOVIMENTOS_PRONTOS_CAMARA, comCenaPronta, comMovimentoPronto, semCenaPronta } from './cenasProntas.js';

export const MAX_PEDIDO = 600;       // caracteres do pedido
const MAX_ESPERA = 20;                // segundos que se espera por vez no serviço
export const MAX_MODELOS = 60;       // títulos de modelos enviados com o pedido
export const MAX_TITULO_MODELO = 120;
export const MAX_FALTA = 160;        // caracteres do aviso do que não dá para fazer
export const LIMITE_PEDIDOS = { pedidos: 20, janelaMs: 60 * 60 * 1000 }; // por pessoa, por hora

/**
 * Erro para a pessoa ler, com o estado HTTP a devolver. `chave` é o texto em
 * criador.assistente.erros (a rota escreve-o no idioma do site) e `valores` o que entra nele.
 */
export class ErroAssistente extends Error {
  constructor(chave, estado = 502, valores = {}) {
    super(chave);
    this.name = 'ErroAssistente';
    this.chave = chave;
    this.estado = estado;
    this.valores = valores;
  }
}

/** O endereço, a chave e o modelo, ou null se faltar algum (o assistente fica escondido) */
export function ligacaoDoAmbiente(env = process.env) {
  const url = env.ASSISTENTE_API_URL?.trim();
  const chave = env.ASSISTENTE_API_KEY?.trim();
  const modelo = env.ASSISTENTE_MODELO?.trim();
  return url && chave && modelo ? { url: url.replace(/\/+$/, ''), chave, modelo } : null;
}

/** Em que língua o serviço escreve a "falta", para a pessoa a ler no idioma do site */
const LINGUA_DA_FALTA = { pt: 'português de Portugal', en: 'inglês' };

/** As instruções do assistente: o que há no criador e como se pede. Curtas, porque contam para o limite do serviço. */
export function instrucoes(modelos = [], idioma = 'pt') {
  const valores = lista => lista.map(i => i.valor ?? i.tipo).join('|');
  const com = (lista, f) => lista.map(i => `${i.valor ?? i.tipo} (${f(i)})`).join(', ');
  return [
    'Montas cenas 3D animadas para um vídeo curto. Lê o pedido e responde só com um objeto JSON com as mudanças a fazer na cena. O que o pedido não fala fica de fora.',
    'Espaço: x para a direita, y para cima, z para a câmara; o centro é 0,0,0. Vê-se y de -5 a 5 e, em 16:9, x de -8 a 8 (em 9:16, só de -2.8 a 2.8). Um modelo no tamanho 1 tem uns 6 de lado (em 9:16, 3.4): para vários ao mesmo tempo, usa escala 0.3 a 0.5 e afasta-os. Ângulos em graus, tempo em segundos.',
    'Campos da resposta, todos opcionais menos "falta":',
    '- "novo": true se o pedido descreve um vídeo de raiz (a cena começa vazia); fica de fora se só muda ou acrescenta alguma coisa à cena atual.',
    `- "video": {"formato": ${valores(FORMATOS)} (TikTok e Reels são 9:16), "duracao": 1 a ${LIMITES.duracao.max}, "musica": ${valores(MUSICAS.filter(m => m.valor !== 'ficheiro'))}, "ciclo": true para repetir sem se notar, "ficheiro": ${valores(FICHEIROS)}, "resolucao": ${valores(RESOLUCOES)} (4K é 2160), "fps": ${FPS_POSSIVEIS.join('|')}, "titulo": nome do vídeo, só se o pedido o disser}`,
    `- "ambiente": {"cor": "#rrggbb", "cor2": segunda cor, em baixo (null tira), "luz": ${valores(LUZES)}, "intensidade": 0 a 3, "chao": ${valores(CHAOS)}, "particulas": ${valores(PARTICULAS)}}`,
    `- "camara": {"pronto": ${valores(MOVIMENTOS_PRONTOS_CAMARA)}, "angulo": à volta, "altura": -85 a 85 (graus, 90 é de cima), "distancia": 1 normal, 0.5 perto, 2 longe, "movimentos": [${valores(MOVIMENTOS_CAMARA)}], "pontos", "formulas"}`,
    `- "objetos": lista. Um que já existe leva "id" e só o que muda; um novo leva um destes: "modelo": título exato da biblioteca, "texto": até ${LIMITES.texto} caracteres, em 3D, "forma": ${valores(FORMAS)}. E ainda:`,
    `  "pronto": ${com(MOVIMENTOS_PRONTOS, m => m.rotulo.toLowerCase())};`,
    `  "movimentos": lista de {"tipo", "velocidade": 1 normal (negativa anda ao contrário), "forca": 1 normal, "eixo": x|y|z, "inicio", "fim"}, todos ao mesmo tempo. Tipos: ${com(MOVIMENTOS, m => m.ajuda.replace(/\.$/, '').toLowerCase())}. Num objeto que já existe, a lista substitui a que lá está;`,
    `  "pontos": lista de {"t", e os valores nesse instante, "transicao": ${valores(TRANSICOES)}}, para ir de um sítio ao outro;`,
    '  "formulas": {"x": "3*cos(2*t)"}: contas com t (segundos), p (0 a 1 ao longo do vídeo) e som (força da música, 0 a 1); sin, cos, abs, mod, min, max, smooth(a,b,t). Somam-se ao valor; em escala e opacidade multiplicam;',
    `  valores fixos: ${Object.keys(CANAIS).join(', ')} (rx, ry, rz viram; explodir separa as peças: 0 juntas, 1 separadas; opacidade de 0 a 1); "entra" e "sai": segundos em que aparece e desaparece; "aspeto": {"material": ${valores(MATERIAIS)}, "cor"};`,
    '  "copias": quantas cópias lado a lado, "espaco": distância entre elas (nas fórmulas, i é o número da cópia: 0, 1, 2…; para n cópias em círculo, com "espaco": 0, "x": "5*cos(t+i*6.28/n)" e "z": "5*sin(t+i*6.28/n)").',
    '- "tirar": ["o2"], os objetos a tirar.',
    `- "base": ${com(CENAS_PRONTAS, c => c.ajuda.replace(/\.$/, '').toLowerCase())}: um estúdio pronto à volta de um modelo, com a luz, a câmara e o movimento já feitos ("modelo" ao lado escolhe o modelo). Usa-o se o pedido falar de um vídeo bonito, de produto ou de apresentação. Num estúdio só contam o modelo e o "video": não lhe juntes objetos, câmara nem ambiente.`,
    `- "falta": texto vazio se deu para fazer tudo; senão, em poucas palavras e em ${LINGUA_DA_FALTA[idioma] ?? LINGUA_DA_FALTA.pt}, o que o criador não faz (vozes, pessoas a falar, modelos que não estão na biblioteca, perguntas sem ligação ao vídeo). Faz na mesma o resto.`,
    'Com chão, os objetos novos pousam nele sozinhos (o chão está em y -3; em 9:16, -1.7): não lhes dês y. Com um texto por cima de um modelo, dá ao modelo escala 0.75 e, sem chão, y -0.8.',
    `Modelos da biblioteca: ${modelos.length ? modelos.map(m => `"${m}"`).join(', ') : '(nenhum)'}. "a cadeira" chega para escolher um título; se houver vários parecidos, escolhe o primeiro. Se o pedido só disser "o modelo", usa o que está na cena.`,
    'Exemplos (com a cadeira como o1):',
    'mais devagar e com fundo azul → {"objetos": [{"id": "o1", "movimentos": [{"tipo": "rodar", "velocidade": 0.5}]}], "ambiente": {"cor": "#1d4ed8"}, "falta": ""}',
    'três cópias da cadeira a saltar em onda, formato TikTok, com a câmara a dar a volta → {"novo": true, "video": {"formato": "9:16", "duracao": 8}, "ambiente": {"chao": "espelho"}, "camara": {"pronto": "volta", "distancia": 1.4}, "objetos": [{"modelo": "Cadeira", "copias": 3, "espaco": 2, "escala": 0.45, "formulas": {"y": "2*abs(sin(3*t-i*0.7))"}}], "falta": ""}',
    'a cadeira cai do céu, depois abre-se em peças, e aparece a palavra NOVO no fim → {"novo": true, "video": {"duracao": 8}, "ambiente": {"chao": "sombra"}, "objetos": [{"modelo": "Cadeira", "escala": 0.8, "pronto": "queda", "movimentos": [{"tipo": "explodir", "inicio": 2.5, "fim": 6}]}, {"texto": "NOVO", "y": 3.4, "entra": 5.5, "pontos": [{"t": 5.5, "escala": 0}, {"t": 6.3, "escala": 1, "transicao": "mola"}]}], "falta": ""}',
    'Não inventes campos nem valores fora destas listas. Responde sempre com um objeto JSON, sem texto à volta.',
  ].join('\n');
}

/* ─── A cena de agora, para pedidos como "mais devagar" ────────── */

const MAX_ESTADO = 2600; // caracteres

/** Só o que é diferente do normal, para ocupar pouco */
const diferente = (item, base, campos) => Object.fromEntries(campos.filter(c => item[c] !== base[c]).map(c => [c, item[c]]));

function movimentacao(item, canais, comPontos) {
  const r = {};
  if (item.movimentos.length) {
    r.movimentos = item.movimentos.map(m => ({
      tipo: m.tipo, ...(m.eixo ? { eixo: m.eixo } : {}), velocidade: m.velocidade * m.sentido,
      ...diferente(m, { forca: 1, inicio: 0, fim: null }, ['forca', 'inicio', 'fim']),
    }));
  }
  if (item.pontos.length && comPontos) {
    r.pontos = item.pontos.map((ponto, i) => ({
      t: ponto.t, ...diferente(ponto, i ? item.pontos[i - 1] : {}, Object.keys(canais)), transicao: ponto.transicao,
    }));
  }
  if (Object.keys(item.formulas).length) r.formulas = item.formulas;
  return r;
}

/** A cena em texto, para o serviço saber de onde parte; null se não vier uma cena (vem do browser, por isso é validada) */
export function estadoAtual(atual) {
  const cena = normalizarCena(atual);
  if (!cena) return null;
  const descrever = comPontos => JSON.stringify({
    video: { formato: cena.formato, duracao: cena.duracao, ...diferente(cena, CENA_INICIAL, ['musica', 'ciclo', 'ficheiro', 'fps', 'resolucao']) },
    ambiente: diferente(cena.ambiente, CENA_INICIAL.ambiente, Object.keys(cena.ambiente)),
    camara: { ...diferente(cena.camara, CAMARA_INICIAL, Object.keys(CANAIS_CAMARA)), ...movimentacao(cena.camara, CANAIS_CAMARA, comPontos) },
    objetos: cena.objetos.map(o => ({
      id: o.id,
      ...(o.tipo === 'modelo' ? { modelo: o.nome } : { [o.tipo]: o[o.tipo] }),
      ...diferente(o, { ...novoObjeto({ tipo: o.tipo }) }, [...Object.keys(CANAIS), 'entra', 'sai']),
      ...(o.aspeto.material === 'original' ? {} : { aspeto: o.aspeto }),
      ...movimentacao(o, CANAIS, comPontos),
    })),
  });
  const inteiro = descrever(true);
  return `A cena está agora assim: ${(inteiro.length <= MAX_ESTADO ? inteiro : descrever(false)).slice(0, MAX_ESTADO)}`;
}

/** O objeto JSON da resposta, mesmo que venha entre ``` ou com texto à volta; null se não houver */
export function extrairJson(texto) {
  if (typeof texto !== 'string') return null;
  const tentar = t => { try { return JSON.parse(t); } catch { return undefined; } };
  let objeto = tentar(texto.trim());
  if (objeto === undefined) {
    const inicio = texto.indexOf('{');
    const fim = texto.lastIndexOf('}');
    if (inicio >= 0 && fim > inicio) objeto = tentar(texto.slice(inicio, fim + 1));
  }
  return objeto && typeof objeto === 'object' && !Array.isArray(objeto) ? objeto : null;
}

// Para comparar títulos sem ligar a maiúsculas, acentos e espaços
const simples = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** A resposta do serviço: { mudancas, falta }. `falta` é o que o pedido queria e o criador não faz, ou null. */
export function lerResposta(texto) {
  const bruto = extrairJson(texto);
  if (!bruto) throw new ErroAssistente('naoPercebeu');
  const { falta, ...mudancas } = bruto;
  const aviso = typeof falta === 'string' ? falta.trim().replace(/[.\s]+$/, '').slice(0, MAX_FALTA) : '';
  return { mudancas, falta: aviso || null };
}

/* ─── Aplicar as mudanças à cena ───────────────────────────────── */

const lista = v => (Array.isArray(v) ? v : []).filter(x => x && typeof x === 'object');

/** O modelo com esse título; se não houver um igual, o primeiro que o tenha lá dentro */
function procurarModelo(titulo, biblioteca) {
  const t = simples(titulo);
  if (!t) return null;
  return biblioteca.find(m => simples(m.nome) === t) ?? biblioteca.find(m => simples(m.nome).includes(t)) ?? null;
}

/** Junta a um objeto (ou à câmara) os valores, o movimento pronto e os outros movimentos que vierem */
function comPedido(item, pedido, normalizar, duracao) {
  const { movimentos, pontos, formulas, pronto, ...valores } = pedido;
  let o = normalizar(valores, item);
  if (typeof pronto === 'string') o = comMovimentoPronto(o, pronto, duracao);
  // Com um movimento pronto, os outros juntam-se a ele; sem ele, trocam os que lá estão
  const pedidos = Array.isArray(movimentos) ? movimentos.map(m => (typeof m === 'string' ? { tipo: m } : m)) : movimentos;
  const juntos = Array.isArray(pedidos) && pronto ? [...o.movimentos, ...pedidos] : pedidos;
  return normalizar({ movimentos: juntos, pontos, formulas }, o);
}

/** As cópias de um objeto novo: lado a lado, e com o número de cada uma no lugar do i das fórmulas */
function copiasDe(pedido) {
  const { copias, espaco, ...um } = pedido;
  const quantas = Math.min(LIMITES.objetos, Math.max(1, Math.round(Number(copias)) || 1));
  if (quantas === 1) return [um];
  const distancia = espaco == null || !Number.isFinite(Number(espaco)) ? 3 : Number(espaco);
  return Array.from({ length: quantas }, (_, i) => ({
    ...um,
    x: (Number(um.x) || 0) + (i - (quantas - 1) / 2) * distancia,
    ...(um.formulas && typeof um.formulas === 'object'
      ? { formulas: Object.fromEntries(Object.entries(um.formulas).map(([c, f]) => [c, String(f).replace(/\bi\b/g, i)])) } : {}),
  }));
}

/** O último instante de que as mudanças falam (um ponto, o fim de um movimento, uma entrada) */
function ultimoInstante(m) {
  const tempos = [m.camara, ...lista(m.objetos)].filter(Boolean).flatMap(item => [
    item.entra, item.sai, ...lista(item.pontos).map(p => p.t), ...lista(item.movimentos).flatMap(x => [x.inicio, x.fim]),
  ]);
  return Math.max(0, ...tempos.map(Number).filter(Number.isFinite));
}

/**
 * Aplica as mudanças pedidas à cena: { cena, ignorados }.
 *   biblioteca — [{ id, nome }] dos modelos que a pessoa pode usar
 *   ignorados  — o que foi pedido mas não existe (modelos, sobretudo), para lhe dizer
 * O que não fizer sentido fica de fora; a cena que sai é sempre válida.
 */
export function aplicarMudancas(cena, mudancas, biblioteca = []) {
  const ignorados = [];
  const m = mudancas && typeof mudancas === 'object' ? mudancas : {};
  const modelo = titulo => {
    const achado = procurarModelo(titulo, biblioteca);
    if (!achado) ignorados.push(`o modelo «${String(titulo).slice(0, 60)}»`);
    return achado && { fonte: { origem: 'biblioteca', id: achado.id }, nome: achado.nome };
  };

  let c = { ...cena, ...normalizarVideo(m.video) };
  // O que acontece mais tarde também tem de caber no vídeo, com um segundo para se ver
  const ultimo = ultimoInstante(m);
  if (ultimo >= c.duracao) c = { ...c, ...normalizarVideo({ duracao: Math.ceil(ultimo + 1) }) };
  const comBase = CENAS_PRONTAS.some(x => x.valor === m.base);
  // Num estúdio só conta o modelo: os outros pedidos de objetos ficam de fora
  const pedidos = comBase ? [] : lista(m.objetos);

  if (comBase) {
    const titulo = m.modelo ?? lista(m.objetos).find(o => o.modelo)?.modelo;
    const principal = titulo ? modelo(titulo) : null;
    const deInicio = principal ? { ...c, objetos: [novoObjeto({ tipo: 'modelo', ...principal }), ...(m.novo ? [] : c.objetos.slice(1))] } : c;
    c = comCenaPronta(deInicio, m.base, { selecao: 'o1', biblioteca });
    if (m.video?.duracao) c = { ...c, ...normalizarVideo({ duracao: m.video.duracao }) };
  } else if (pedidos.length || m.camara || m.ambiente || Array.isArray(m.tirar)) {
    // Mexer nos objetos, na câmara ou no cenário só se faz na cena livre
    c = semCenaPronta(c);
  }
  if (!comBase && m.novo === true && pedidos.some(o => !o.id)) {
    c = { ...c, objetos: [], camara: CAMARA_INICIAL, ambiente: CENA_INICIAL.ambiente };
  }

  if (Array.isArray(m.tirar)) c = { ...c, objetos: c.objetos.filter(o => !m.tirar.includes(o.id)) };
  if (m.ambiente && typeof m.ambiente === 'object') {
    const { chao, ...resto } = m.ambiente;
    c = { ...c, ambiente: normalizarAmbiente(resto, c.ambiente) };
    if (CHAOS.some(x => x.valor === chao)) c = comChao(c, chao);
  }

  const lado = tamanhoDoModelo(aspetoDe(c.formato));
  for (const pedido of pedidos) {
    const atual = c.objetos.find(o => o.id === pedido.id);
    const { modelo: titulo, ...resto } = pedido;
    const doModelo = titulo ? modelo(titulo) : null;
    if (titulo && !doModelo) continue;
    if (atual) {
      const novo = comPedido(atual, { ...resto, ...(atual.tipo === 'modelo' ? doModelo : null) }, normalizarObjeto, c.duracao);
      c = { ...c, objetos: c.objetos.map(o => (o === atual ? novo : o)) };
      continue;
    }
    const tipo = doModelo ? 'modelo' : typeof pedido.texto === 'string' ? 'texto' : typeof pedido.forma === 'string' ? 'forma' : null;
    if (!tipo) continue;
    for (const um of copiasDe(resto)) {
      if (c.objetos.length >= LIMITES.objetos) break;
      // Onde fica, se o pedido não disser: pousado no chão; um texto, por cima dos modelos e à frente deles, para não ficar tapado
      const sitio = tipo === 'texto'
        ? (c.objetos.length || pedidos.some(o => o.modelo) ? { y: lado * 0.57, z: lado * 0.3 } : {})
        : c.ambiente.chao === 'nenhum' ? {} : { assente: true, y: c.ambiente.alturaChao };
      const base = novoObjeto({ tipo, ...doModelo, ...sitio }, proximoId([...cena.objetos, ...c.objetos]));
      c = { ...c, objetos: [...c.objetos, comPedido(base, um, normalizarObjeto, c.duracao)] };
    }
  }

  if (m.camara && typeof m.camara === 'object') c = { ...c, camara: comPedido(c.camara, m.camara, normalizarCamara, c.duracao) };
  return { cena: c, ignorados: [...new Set(ignorados)] };
}

/** O pedido e os títulos dos modelos, limpos; lança ErroAssistente(400) se o pedido não servir */
export function validarPedido(pedido, modelos = []) {
  const texto = typeof pedido === 'string' ? pedido.trim() : '';
  if (!texto) throw new ErroAssistente('vazio', 400);
  if (texto.length > MAX_PEDIDO) throw new ErroAssistente('longo', 400, { max: MAX_PEDIDO });
  const titulos = (Array.isArray(modelos) ? modelos : [])
    .filter(m => typeof m === 'string' && m.trim())
    .map(m => m.trim().slice(0, MAX_TITULO_MODELO))
    .slice(0, MAX_MODELOS);
  return { texto, titulos };
}

/**
 * Faz o pedido ao serviço externo e devolve { mudancas, falta } (lerResposta).
 * `atual` é a cena neste momento (estadoAtual).
 * `idioma` ('pt' ou 'en') é a língua em que vem a `falta`.
 * `fetchFn` deixa os testes trocarem a rede por uma resposta inventada, e `dormir` a espera.
 */
export async function pedirMudancas({
  pedido, modelos = [], atual = null, ligacao, idioma = 'pt', fetchFn = fetch, tempoMs = 40000, dormir = ms => new Promise(r => setTimeout(r, ms)),
}) {
  const { texto, titulos } = validarPedido(pedido, modelos);
  if (!ligacao) throw new ErroAssistente('semConfiguracao', 503);

  const estado = estadoAtual(atual);
  const signal = AbortSignal.timeout(tempoMs); // o mesmo para todas as tentativas
  const pedir = extra => fetchFn(`${ligacao.url}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ligacao.chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: ligacao.modelo,
      temperature: 0.3,
      max_tokens: 1800, // com folga para uma cena cheia; alguns serviços contam isto tudo para o limite por minuto
      messages: [
        { role: 'system', content: [instrucoes(titulos, idioma), estado].filter(Boolean).join('\n') },
        { role: 'user', content: texto },
      ],
      ...extra,
    }),
    signal,
  });

  let resposta;
  try {
    const extras = { response_format: { type: 'json_object' }, reasoning_effort: 'low' };
    resposta = await pedir(extras);
    // 429: já houve muitos pedidos neste minuto. Se o serviço disser que falta pouco, espera-se e repete-se
    const falta = Number(resposta.headers?.get('retry-after'));
    if (resposta.status === 429 && falta > 0 && falta <= MAX_ESPERA) {
      await dormir(falta * 1000 + 250);
      resposta = await pedir(extras);
    }
    // 400: o serviço recusou a própria resposta por não ser JSON certo (ou não conhece os
    // extras). Pede-se outra vez sem eles; o extrairJson trata do resto.
    if (resposta.status === 400) resposta = await pedir({});
  } catch {
    throw new ErroAssistente('demorou', 504);
  }

  if (resposta.status === 429) {
    throw new ErroAssistente('muitosPedidos', 503);
  }
  if (!resposta.ok) {
    throw new ErroAssistente('naoRespondeu', 502, { estado: resposta.status });
  }

  const dados = await resposta.json().catch(() => null);
  return lerResposta(dados?.choices?.[0]?.message?.content);
}

/**
 * Limite de pedidos por pessoa (numa janela de tempo). Fica na memória do
 * servidor: na Vercel cada instância conta à parte, por isso é um travão
 * contra abusos e não uma conta exata.
 * Devolve uma função (id, agora) → { permitido, esperaSegundos }.
 */
export function criarLimite({ pedidos, janelaMs } = LIMITE_PEDIDOS) {
  const registos = new Map(); // id → instantes dos pedidos dentro da janela
  return function verificar(id, agora = Date.now()) {
    const recentes = (registos.get(id) ?? []).filter(t => agora - t < janelaMs);
    if (recentes.length >= pedidos) {
      registos.set(id, recentes);
      return { permitido: false, esperaSegundos: Math.ceil((recentes[0] + janelaMs - agora) / 1000) };
    }
    recentes.push(agora);
    registos.set(id, recentes);
    return { permitido: true, esperaSegundos: 0 };
  };
}

/* ─── O que mudou, para mostrar à pessoa ───────────────────────── */

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Frases curtas com as diferenças entre a cena de antes e a de agora ("Formato 9:16", "Juntou 3 × Cadeira"…).
 * texto: as mensagens de criador, no idioma do site (os nomes das opções estão em criador.opcoes).
 */
export function resumoDasMudancas(antes, agora, texto) {
  // O nome de uma opção (o mesmo do ecrã); um valor que não está na lista fica como está
  const opcao = (lista, grupo, valor) => (lista.some(o => (o.valor ?? o.tipo) === valor)
    ? texto(`opcoes.${grupo}.${String(valor).replace(/\W/g, '_')}`) : valor);
  const nomeDe = o => (o.tipo === 'texto' ? `«${o.texto}»`
    : o.nome || (o.forma && opcao(FORMAS, 'formas', o.forma)) || texto('resumo.modelo3d'));
  const contar = nomes => {
    const quantos = new Map();
    nomes.forEach(n => quantos.set(n, (quantos.get(n) ?? 0) + 1));
    return [...quantos].map(([n, q]) => (q > 1 ? `${q} × ${n}` : n)).join(', ');
  };
  // O movimento em poucas palavras: "rodar, flutuar", "3 pontos no tempo", "uma fórmula"
  const movimentoDe = (item, lista, grupo) => [
    ...item.movimentos.map(m => opcao(lista, grupo, m.tipo).toLowerCase()),
    item.pontos.length > 1 ? texto('resumo.pontos', { n: item.pontos.length }) : null,
    Object.keys(item.formulas).length ? texto('resumo.formula') : null,
  ].filter(Boolean).join(', ') || texto('resumo.parado');
  const mexeu = (a, b) => !igual([a.movimentos, a.pontos, a.formulas], [b.movimentos, b.pontos, b.formulas]);

  const r = [];
  const deAntes = new Map(antes.objetos.map(o => [o.id, o]));
  const novos = agora.objetos.filter(o => !deAntes.has(o.id) || deAntes.get(o.id).tipo !== o.tipo);
  const tirados = antes.objetos.filter(o => !agora.objetos.some(x => x.id === o.id));
  if (novos.length) r.push(texto('resumo.juntou', { lista: contar(novos.map(nomeDe)) }));
  if (tirados.length) r.push(texto('resumo.tirou', { lista: contar(tirados.map(nomeDe)) }));
  for (const o of agora.objetos) {
    const a = deAntes.get(o.id);
    if (!a || a.tipo !== o.tipo || igual(a, o)) continue;
    const partes = [];
    if (nomeDe(a) !== nomeDe(o)) partes.push(texto('resumo.era', { nome: nomeDe(a) }));
    if (mexeu(a, o)) partes.push(movimentoDe(o, MOVIMENTOS, 'movimentos'));
    if (['x', 'y', 'z', 'rx', 'ry', 'rz'].some(c => a[c] !== o[c])) partes.push(texto('resumo.outraPosicao'));
    if (a.escala !== o.escala) partes.push(texto('resumo.tamanho', { n: o.escala }));
    if (!igual(a.aspeto, o.aspeto)) {
      const material = opcao(MATERIAIS, 'materiais', o.aspeto.material).toLowerCase();
      partes.push(o.aspeto.material === 'original' ? material : `${material} ${o.aspeto.cor}`);
    }
    if (a.entra !== o.entra || a.sai !== o.sai) partes.push(texto('resumo.outroTempo'));
    r.push(texto('resumo.objeto', { nome: nomeDe(o), partes: partes.join(', ') || texto('resumo.mudou') }));
  }
  if (!igual(antes.camara, agora.camara)) {
    r.push(texto('resumo.camara', {
      movimento: mexeu(antes.camara, agora.camara) ? movimentoDe(agora.camara, MOVIMENTOS_CAMARA, 'movimentosCamara') : texto('resumo.outraPosicao'),
    }));
  }

  const [x, y] = [antes.ambiente, agora.ambiente];
  if (x.cor !== y.cor || x.cor2 !== y.cor2) r.push(y.cor2 ? texto('resumo.fundoDuas', { cor: y.cor, cor2: y.cor2 }) : texto('resumo.fundo', { cor: y.cor }));
  if (x.luz !== y.luz || x.intensidade !== y.intensidade) r.push(texto('resumo.luz', { nome: opcao(LUZES, 'luzes', y.luz).toLowerCase() }));
  if (x.chao !== y.chao) r.push(texto('resumo.chao', { nome: opcao(CHAOS, 'chaos', y.chao).toLowerCase() }));
  if (x.particulas !== y.particulas) r.push(texto('resumo.particulas', { nome: opcao(PARTICULAS, 'particulas', y.particulas).toLowerCase() }));

  if (antes.estudio?.id !== agora.estudio?.id) {
    r.push(agora.estudio ? texto('resumo.cenaPronta', { nome: opcao(CENAS_PRONTAS, 'cenas', agora.estudio.id) }) : texto('resumo.cenaLivre'));
  }
  if (antes.formato !== agora.formato) r.push(texto('resumo.formato', { formato: agora.formato }));
  if (antes.duracao !== agora.duracao) r.push(texto('resumo.duracao', { n: agora.duracao }));
  if (antes.musica !== agora.musica) r.push(texto('resumo.musica', { nome: opcao(MUSICAS, 'musicas', agora.musica).toLowerCase() }));
  if (antes.ciclo !== agora.ciclo) r.push(texto(agora.ciclo ? 'resumo.ciclo' : 'resumo.semCiclo'));
  if (antes.ficheiro !== agora.ficheiro) r.push(texto('resumo.ficheiro', { ficheiro: agora.ficheiro.toUpperCase() }));
  if (antes.resolucao !== agora.resolucao) r.push(texto('resumo.qualidade', { resolucao: agora.resolucao }));
  if (antes.fps !== agora.fps) r.push(texto('resumo.fps', { fps: agora.fps }));
  if (antes.titulo !== agora.titulo) r.push(texto('resumo.titulo', { titulo: agora.titulo }));
  return r;
}
