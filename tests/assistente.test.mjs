/**
 * Assistente do criador de vídeo (src/lib/assistente.js): o pedido ao
 * serviço externo (com uma resposta inventada, sem rede), a leitura e
 * validação da resposta e o limite de pedidos por pessoa.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ErroAssistente, LIMITE_PEDIDOS, MAX_PEDIDO, criarLimite, extrairJson, instrucoes, ligacaoDoAmbiente,
  lerResposta, pedirConfiguracao, resumoDasMudancas, validarPedido,
} from '../src/lib/assistente.js';
import { ANIMACOES, FORMATOS } from '../src/lib/criadorVideo.js';

const LIGACAO = { url: 'https://servico.exemplo/v1', chave: 'chave-de-teste', modelo: 'modelo-de-teste' };
const MODELOS = ['Cadeira com tecido', 'Abacate'];

/** Um fetch falso que guarda o pedido e responde como o serviço */
function servicoFalso(conteudo, { estado = 200 } = {}) {
  const pedidos = [];
  const fetchFn = async (url, opcoes) => {
    pedidos.push({ url, opcoes, corpo: JSON.parse(opcoes.body) });
    return {
      ok: estado >= 200 && estado < 300,
      status: estado,
      json: async () => ({ choices: [{ message: { content: conteudo } }] }),
    };
  };
  return { fetchFn, pedidos };
}

describe('Assistente: configuração do servidor', () => {
  it('só fica ligado com o endereço, a chave e o modelo', () => {
    assert.equal(ligacaoDoAmbiente({}), null);
    assert.equal(ligacaoDoAmbiente({ ASSISTENTE_API_URL: 'https://x/v1', ASSISTENTE_API_KEY: 'k' }), null);
    assert.deepEqual(
      ligacaoDoAmbiente({ ASSISTENTE_API_URL: 'https://x/v1/', ASSISTENTE_API_KEY: ' k ', ASSISTENTE_MODELO: 'm' }),
      { url: 'https://x/v1', chave: 'k', modelo: 'm' });
  });

  it('as instruções têm todos os valores aceites e os modelos da biblioteca', () => {
    const texto = instrucoes(MODELOS);
    for (const f of FORMATOS) assert.ok(texto.includes(`"${f.valor}"`), f.valor);
    for (const a of ANIMACOES) assert.ok(texto.includes(`"${a.valor}"`), a.valor);
    assert.ok(texto.includes('"Cadeira com tecido"'));
    assert.match(texto, /JSON/);
  });
});

describe('Assistente: o pedido', () => {
  it('manda o pedido com a chave no cabeçalho e pede JSON', async () => {
    const { fetchFn, pedidos } = servicoFalso('{"formato":"9:16"}');
    await pedirConfiguracao({ pedido: '  formato TikTok  ', modelos: MODELOS, ligacao: LIGACAO, fetchFn });
    const [{ url, opcoes, corpo }] = pedidos;
    assert.equal(url, 'https://servico.exemplo/v1/chat/completions');
    assert.equal(opcoes.headers.Authorization, 'Bearer chave-de-teste');
    assert.equal(corpo.model, 'modelo-de-teste');
    assert.deepEqual(corpo.response_format, { type: 'json_object' });
    assert.equal(corpo.messages[1].content, 'formato TikTok');
    assert.ok(corpo.messages[0].content.includes('"Abacate"'));
  });

  it('devolve os campos validados e o modelo como está na biblioteca', async () => {
    const { fetchFn } = servicoFalso(JSON.stringify({
      modelo: 'cadeira COM tecido', formato: '9:16', animacao: 'rotacao', velocidade: 0.5, duracao: 8, corFundo: '#111111',
    }));
    const r = await pedirConfiguracao({ pedido: 'a cadeira a rodar devagar, TikTok, 8 segundos, fundo escuro', modelos: MODELOS, ligacao: LIGACAO, fetchFn });
    assert.deepEqual(r, {
      campos: { formato: '9:16', animacao: 'rotacao', velocidade: 0.5, duracao: 8, corFundo: '#111111' },
      modelo: 'Cadeira com tecido',
      ignorados: [],
    });
  });

  it('um pedido vazio ou enorme nem chega a sair', async () => {
    const { fetchFn, pedidos } = servicoFalso('{}');
    for (const pedido of ['', '   ', null, 'x'.repeat(MAX_PEDIDO + 1)]) {
      await assert.rejects(pedirConfiguracao({ pedido, ligacao: LIGACAO, fetchFn }), e => e instanceof ErroAssistente && e.estado === 400);
    }
    assert.equal(pedidos.length, 0);
  });

  it('sem configuração no servidor, responde que não está disponível', async () => {
    await assert.rejects(pedirConfiguracao({ pedido: 'olá', ligacao: null }), e => e.estado === 503);
  });

  it('os erros do serviço chegam em português, sem detalhes do serviço', async () => {
    await assert.rejects(pedirConfiguracao({ pedido: 'olá', ligacao: LIGACAO, fetchFn: servicoFalso('', { estado: 401 }).fetchFn }),
      e => e.estado === 502 && /não respondeu/.test(e.message) && !/chave/.test(e.message));
    await assert.rejects(pedirConfiguracao({ pedido: 'olá', ligacao: LIGACAO, fetchFn: servicoFalso('', { estado: 429 }).fetchFn }),
      e => e.estado === 503 && /muitos pedidos/.test(e.message));
    await assert.rejects(pedirConfiguracao({ pedido: 'olá', ligacao: LIGACAO, fetchFn: async () => { throw new Error('rede'); } }),
      e => e.estado === 504);
  });
});

describe('Assistente: ler a resposta', () => {
  it('aceita o JSON mesmo com texto ou ``` à volta', () => {
    assert.deepEqual(extrairJson('Aqui está:\n```json\n{"duracao": 8}\n```'), { duracao: 8 });
    assert.equal(extrairJson('não sei'), null);
    assert.equal(extrairJson('[1,2]'), null);
  });

  it('o que não serve fica de fora (e diz-se o quê); um modelo que não existe também', () => {
    const r = lerResposta('{"formato":"21:9","duracao":8,"modelo":"Dragão","apagar":"tudo"}', { modelos: MODELOS });
    assert.deepEqual(r.campos, { duracao: 8 });
    assert.equal(r.modelo, null);
    assert.deepEqual(r.ignorados.sort(), ['formato', 'modelo']);
  });

  it('uma resposta sem JSON é um erro para a pessoa ler', () => {
    assert.throws(() => lerResposta('Desculpa, não consigo.'), ErroAssistente);
    assert.throws(() => lerResposta(undefined), ErroAssistente);
  });

  it('o resumo diz o que mudou', () => {
    assert.deepEqual(resumoDasMudancas({ formato: '9:16', duracao: 8, velocidade: 0.5, animacao: 'rotacao' }, 'Abacate'),
      ['Modelo: Abacate', 'Formato 9:16', 'Animação: Rotação', 'Velocidade 0,5×', 'Duração 8 s']);
    assert.deepEqual(resumoDasMudancas({}), []);
  });

  it('os títulos dos modelos são limpos e limitados', () => {
    const { titulos } = validarPedido('olá', [' Abacate ', '', 3, null, ...Array(100).fill('x')]);
    assert.equal(titulos[0], 'Abacate');
    assert.ok(titulos.length <= 60);
    assert.ok(titulos.every(t => typeof t === 'string' && t));
  });
});

describe('Assistente: limite de pedidos por pessoa', () => {
  it('deixa passar até ao limite, depois pede para esperar, e a janela anda', () => {
    const verificar = criarLimite({ pedidos: 2, janelaMs: 1000 });
    assert.equal(verificar('ana', 0).permitido, true);
    assert.equal(verificar('ana', 100).permitido, true);
    const bloqueado = verificar('ana', 200);
    assert.equal(bloqueado.permitido, false);
    assert.equal(bloqueado.esperaSegundos, 1);
    assert.equal(verificar('rui', 200).permitido, true, 'cada pessoa conta à parte');
    assert.equal(verificar('ana', 1001).permitido, true, 'o primeiro pedido já saiu da janela');
  });

  it('o limite normal é por hora', () => {
    assert.equal(LIMITE_PEDIDOS.janelaMs, 60 * 60 * 1000);
    assert.ok(LIMITE_PEDIDOS.pedidos >= 10);
  });
});
