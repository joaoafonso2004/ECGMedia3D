/**
 * Assistente do criador de vídeo: a pessoa escreve o que quer ("a cadeira a
 * rodar devagar, formato TikTok, 8 segundos, fundo escuro") e recebe os
 * campos preenchidos, que confirma antes de exportar.
 *
 * O pedido vai para um serviço externo de conversa por texto, no formato
 * mais comum destes serviços (POST <url>/chat/completions). O endereço, a chave e o modelo
 * ficam no ambiente do servidor (ASSISTENTE_API_URL, ASSISTENTE_API_KEY e
 * ASSISTENTE_MODELO), nunca no browser. Sem eles, o assistente não aparece e
 * o criador funciona na mesma.
 *
 * A resposta nunca é usada diretamente: passa por normalizarConfiguracao,
 * que só deixa entrar os campos e os valores que o criador aceita.
 * Usado pela rota /api/assistente-video; testes em tests/assistente.test.mjs.
 */

import {
  ANIMACOES, FICHEIROS, FORMATOS, LIMITES, normalizarConfiguracao,
} from './criadorVideo.js';

export const MAX_PEDIDO = 300;       // caracteres do pedido
export const MAX_MODELOS = 60;       // títulos de modelos enviados com o pedido
export const MAX_TITULO_MODELO = 120;
export const LIMITE_PEDIDOS = { pedidos: 20, janelaMs: 60 * 60 * 1000 }; // por pessoa, por hora

/** Erro já escrito para a pessoa ler, com o estado HTTP a devolver */
export class ErroAssistente extends Error {
  constructor(mensagem, estado = 502) {
    super(mensagem);
    this.name = 'ErroAssistente';
    this.estado = estado;
  }
}

/** O endereço, a chave e o modelo, ou null se faltar algum (o assistente fica escondido) */
export function ligacaoDoAmbiente(env = process.env) {
  const url = env.ASSISTENTE_API_URL?.trim();
  const chave = env.ASSISTENTE_API_KEY?.trim();
  const modelo = env.ASSISTENTE_MODELO?.trim();
  return url && chave && modelo ? { url: url.replace(/\/+$/, ''), chave, modelo } : null;
}

/** As instruções do assistente: os campos, os valores aceites e os modelos da biblioteca */
export function instrucoes(modelos = []) {
  const lista = (itens, f) => itens.map(f).join(', ');
  const titulos = modelos.length ? modelos.map(m => `"${m}"`).join(', ') : '(nenhum)';
  return [
    'Ajudas a configurar um vídeo curto com um modelo 3D animado.',
    'Lê o pedido e responde só com um objeto JSON, apenas com os campos que o pedido indicar (deixa de fora os outros):',
    `- "formato": um de ${lista(FORMATOS, f => `"${f.valor}" (${f.rotulo.split(' · ')[1]})`)};`,
    `- "animacao": um de ${lista(ANIMACOES, a => `"${a.valor}" (${a.rotulo.toLowerCase()})`)};`,
    `- "velocidade": número de ${LIMITES.velocidade.min} a ${LIMITES.velocidade.max}, em que 1 é normal, "devagar" é cerca de 0.5 e "rápido" é cerca de 2;`,
    `- "duracao": segundos, de ${LIMITES.duracao.min} a ${LIMITES.duracao.max};`,
    `- "escala": tamanho do modelo, de ${LIMITES.escala.min} a ${LIMITES.escala.max}, em que 1 é normal;`,
    '- "corFundo": cor do fundo em hexadecimal, por exemplo "#111111" para escuro, "#f6f5f2" para claro, "#12616d" para azul-petróleo;',
    `- "ficheiro": um de ${lista(FICHEIROS, f => `"${f.valor}"`)};`,
    `- "titulo": um título curto (até ${LIMITES.titulo} caracteres), só se o pedido der um nome ao vídeo;`,
    `- "modelo": o título exato de um destes modelos, só se o pedido falar de um deles: ${titulos}.`,
    'Não inventes campos nem valores fora destas listas. Responde só com o JSON, sem texto à volta.',
  ].join('\n');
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

/**
 * A resposta do assistente, já validada: { campos, modelo, ignorados }.
 *   campos    — só os campos do criador que vieram e servem;
 *   modelo    — o título (como está na biblioteca) do modelo pedido, ou null;
 *   ignorados — o que veio mas não serve.
 */
export function lerResposta(texto, { modelos = [] } = {}) {
  const bruto = extrairJson(texto);
  if (!bruto) throw new ErroAssistente('O assistente não percebeu o pedido. Escreve-o de outra maneira ou preenche os campos à mão.');
  const { validos, ignorados } = normalizarConfiguracao(bruto);
  let modelo = null;
  if (typeof bruto.modelo === 'string' && bruto.modelo.trim()) {
    modelo = modelos.find(m => simples(m) === simples(bruto.modelo)) ?? null;
    if (!modelo) ignorados.push('modelo');
  }
  return { campos: validos, modelo, ignorados };
}

/** O pedido e os títulos dos modelos, limpos; lança ErroAssistente(400) se o pedido não servir */
export function validarPedido(pedido, modelos = []) {
  const texto = typeof pedido === 'string' ? pedido.trim() : '';
  if (!texto) throw new ErroAssistente('Escreve o que queres no vídeo.', 400);
  if (texto.length > MAX_PEDIDO) throw new ErroAssistente(`O pedido tem no máximo ${MAX_PEDIDO} caracteres.`, 400);
  const titulos = (Array.isArray(modelos) ? modelos : [])
    .filter(m => typeof m === 'string' && m.trim())
    .map(m => m.trim().slice(0, MAX_TITULO_MODELO))
    .slice(0, MAX_MODELOS);
  return { texto, titulos };
}

/**
 * Pede a configuração ao serviço externo e devolve-a validada (lerResposta).
 * `fetchFn` deixa os testes trocarem a rede por uma resposta inventada.
 */
export async function pedirConfiguracao({ pedido, modelos = [], ligacao, fetchFn = fetch, tempoMs = 20000 }) {
  const { texto, titulos } = validarPedido(pedido, modelos);
  if (!ligacao) throw new ErroAssistente('O assistente não está configurado neste servidor.', 503);

  let resposta;
  try {
    resposta = await fetchFn(`${ligacao.url}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ligacao.chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: ligacao.modelo,
        temperature: 0.2,
        max_tokens: 1200, // com folga: alguns serviços contam aqui mais do que o texto da resposta
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: instrucoes(titulos) },
          { role: 'user', content: texto },
        ],
      }),
      signal: AbortSignal.timeout(tempoMs),
    });
  } catch {
    throw new ErroAssistente('O assistente demorou demasiado a responder. Tenta outra vez ou preenche os campos à mão.', 504);
  }

  if (resposta.status === 429) {
    throw new ErroAssistente('O assistente está com muitos pedidos. Espera um minuto e tenta outra vez.', 503);
  }
  if (!resposta.ok) {
    throw new ErroAssistente(`O assistente não respondeu (erro ${resposta.status}). Tenta outra vez ou preenche os campos à mão.`, 502);
  }

  const dados = await resposta.json().catch(() => null);
  return lerResposta(dados?.choices?.[0]?.message?.content, { modelos: titulos });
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

const decimal = n => n.toLocaleString('pt-PT', { maximumFractionDigits: 2 });

/** Frases curtas com o que o assistente preencheu ("Formato 9:16", "Duração 8 s"…) */
export function resumoDasMudancas(campos = {}, modelo = null) {
  const r = [];
  if (modelo) r.push(`Modelo: ${modelo}`);
  if (campos.formato) r.push(`Formato ${campos.formato}`);
  if (campos.animacao) r.push(`Animação: ${ANIMACOES.find(a => a.valor === campos.animacao)?.rotulo ?? campos.animacao}`);
  if (campos.velocidade !== undefined) r.push(`Velocidade ${decimal(campos.velocidade)}×`);
  if (campos.duracao !== undefined) r.push(`Duração ${campos.duracao} s`);
  if (campos.escala !== undefined) r.push(`Escala ${decimal(campos.escala)}×`);
  if (campos.corFundo) r.push(`Fundo ${campos.corFundo}`);
  if (campos.ficheiro) r.push(`Ficheiro ${campos.ficheiro.toUpperCase()}`);
  if (campos.titulo) r.push(`Título «${campos.titulo}»`);
  return r;
}
