/**
 * O que a janela das mensagens arruma no browser (src/lib/conversas.js) e o
 * aviso de mensagem nova no sino. As permissões estão em chat.test.mjs.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  agruparContactos, chaveDoErro, conversaCom, enviarMensagem, escondeMensagens, janela, juntarMensagens, linkDoTrabalho,
  listarConversas, listarMensagens, pedidoPorAbrir, porDia, procurar, seguirNotificacao, totalPorLer, ultimaLida,
} from '../src/lib/conversas.js';
import { iniciais } from '../src/lib/iniciais.js';
import { textoDaNotificacao } from '../src/lib/notificacoes.js';
import { MENSAGENS, tradutor } from './mensagens.mjs';

const m = (id, autor = 'eu', criada_em = '2026-12-24T10:00:00Z') => ({ id_mensagem: id, id_autor: autor, texto: `t${id}`, criada_em });
const c = (id_utilizador, mais) => ({ id_entidade: 1, entidade: 'IPVC', id_utilizador, nome: id_utilizador, modulo: null, programa: null, administrador: false, ...mais });

describe('Conversas: arrumar', () => {
  it('a mesma mensagem, vinda da resposta e do tempo real, só aparece uma vez', () => {
    assert.deepEqual(juntarMensagens([m(2), m(3)], [m(3), m(1)]).map(x => x.id_mensagem), [1, 2, 3]);
  });

  it('"Lida" fica na última mensagem minha que o outro viu', () => {
    const lista = [m(1), m(2), m(3, 'outro'), m(4)];
    assert.deepEqual([ultimaLida(lista, 'eu', 3), ultimaLida(lista, 'eu', 4), ultimaLida(lista, 'eu', 0)], [2, 4, null]);
  });

  it('separa por dias', () => {
    const dias = porDia([m(1, 'eu', '2026-12-23T10:00:00Z'), m(2), m(3)], d => d.slice(0, 10));
    assert.deepEqual(dias.map(d => [d.dia, d.mensagens.length]), [['2026-12-23', 1], ['2026-12-24', 2]]);
  });

  it('procura sem acentos nem maiúsculas, por partes', () => {
    const nomes = [{ nome: 'João Antão' }, { nome: 'Joana Reis' }];
    assert.deepEqual(procurar(nomes, 'ANTAO jo', x => [x.nome]), [nomes[0]]);
    assert.equal(procurar(nomes, '  ', x => [x.nome]).length, 2);
  });

  it('os contactos ficam por módulo, sem repetidos, com a administração no fim', () => {
    const grupos = agruparContactos([c('admin', { administrador: true }), c('ana', { modulo: 'Animação' }), c('ana', { modulo: 'Animação', funcao: 'x' }), c('ana', { modulo: 'Desenho' }), c('gestor')]);
    assert.deepEqual(grupos.map(g => [g.nome, g.entidade, g.pessoas.map(p => p.nome)]),
      [['Animação', null, ['ana']], ['Desenho', null, ['ana']], ['IPVC', null, ['gestor']], [null, null, ['admin']]]);
    const duas = agruparContactos([c('ana', { modulo: 'Animação' }), c('rui', { id_entidade: 2, entidade: 'Hospital', modulo: 'Animação' })]);
    assert.deepEqual(duas.map(g => g.entidade), ['IPVC', 'Hospital']);
  });

  it('encontra a conversa que já existe: a geral, ou a do trabalho', () => {
    const lista = [
      { id_conversa: 1, id_outro: 'ana', id_entidade: 1, id_trabalho: 9, trabalho_titulo: 'Cadeira' },
      { id_conversa: 2, id_outro: 'ana', id_entidade: 1, id_trabalho: null, trabalho_titulo: null },
      { id_conversa: 3, id_outro: 'rui', id_entidade: 1, id_trabalho: null, trabalho_titulo: 'Apagado' },
    ];
    assert.equal(conversaCom(lista, { id_outro: 'ana', id_entidade: 1 }).id_conversa, 2);
    assert.equal(conversaCom(lista, { id_outro: 'ana', id_trabalho: 9 }).id_conversa, 1);
    assert.equal(conversaCom(lista, { id_outro: 'rui', id_entidade: 1 }), null);
  });

  it('o autor vai para Os meus trabalhos e quem aprova para as Aprovações', () => {
    assert.equal(linkDoTrabalho({ id_trabalho: 5, trabalho_meu: true }), '/painel/trabalhos?ver=5');
    assert.equal(linkDoTrabalho({ id_trabalho: 5, trabalho_meu: false }), '/painel/aprovacoes?ver=5');
    assert.equal(linkDoTrabalho({ id_trabalho: null }), null);
  });

  it('conta o que está por ler e escreve as iniciais', () => {
    assert.deepEqual([totalPorLer([{ por_ler: 2 }, { por_ler: 1 }]), totalPorLer(null)], [3, 0]);
    assert.deepEqual([iniciais('Tiago Costa Lima'), iniciais('élia'), iniciais(null)], ['TL', 'É', '?']);
  });

  it('o botão não aparece no criador de vídeo nem na entrada', () => {
    assert.deepEqual(['/painel/criador', '/entrar', '/entrar/nova-passe', '/painel', '/', '/ipvc/criador'].map(escondeMensagens), [true, true, true, false, false, false]);
  });
});

describe('Conversas: pedidos ao Supabase', () => {
  it('sem a migração, a janela não aparece; outro erro não se esconde', async () => {
    const com = error => ({ rpc: async () => ({ data: null, error }) });
    assert.equal(await listarConversas(com({ code: 'PGRST202', message: 'x' })), null);
    await assert.rejects(listarConversas(com({ code: '500', message: 'x' })), { message: 'x' });
  });

  it('as mensagens pedem-se da mais nova para a mais velha e mostram-se ao contrário', async () => {
    const pedido = [];
    const q = new Proxy({}, { get: (_, f) => (...a) => { pedido.push([f, ...a]); return f === 'limit' ? { data: [m(3), m(2)] } : q; } });
    assert.deepEqual((await listarMensagens(q, 7, { antesDe: 4 })).map(x => x.id_mensagem), [2, 3]);
    assert.deepEqual(pedido.find(p => p[0] === 'lt'), ['lt', 'id_mensagem', 4]);
  });

  it('numa conversa que existe basta o número; numa nova vão a pessoa, a entidade e o trabalho', async () => {
    const pedidos = [];
    const sb = { rpc: async (f, v) => { pedidos.push(v); return { data: [{ id_conversa: 1, id_mensagem: 2 }] }; } };
    assert.deepEqual(await enviarMensagem(sb, { id_conversa: 1, id_outro: 'ana' }, 'olá'), { id_conversa: 1, id_mensagem: 2 });
    await enviarMensagem(sb, { id_conversa: null, id_outro: 'ana', id_entidade: 3, id_trabalho: 9 }, 'olá');
    assert.deepEqual(pedidos, [{ p_texto: 'olá', p_conversa: 1 }, { p_texto: 'olá', p_para: 'ana', p_entidade: 3, p_trabalho: 9 }]);
  });

  it('cada erro que a base de dados escreve ao enviar tem tradução', () => {
    const migracao = readFileSync(join(import.meta.dirname, '..', 'supabase', 'migrations', '20261225_mensagens.sql'), 'utf8');
    const erros = [...migracao.matchAll(/raise exception '([^']+)'/g)].map(x => x[1]).filter(e => !/^Corre primeiro|iniciar sessão|não existe/.test(e));
    assert.equal(erros.length, 5);
    for (const e of erros) assert.notEqual(chaveDoErro({ message: e }), 'geral', e);
    for (const l of ['pt', 'en']) for (const e of erros) assert.ok(MENSAGENS[l].site.mensagens.erros[chaveDoErro({ message: e })]);
    assert.equal(chaveDoErro({ message: 'Failed to fetch' }), 'geral');
  });
});

describe('Conversas: o sino', () => {
  const n = dados => ({ tipo: 'mensagem_nova', titulo: 'x', mensagem: 'y', dados });

  it('o aviso escreve-se no idioma escolhido, com a contagem', () => {
    const em = (l, d) => textoDaNotificacao(n(d), tradutor('painel.notificacoes', l), '');
    assert.deepEqual(em('pt', { autor: 'Ana', n: 1, texto: 'Olá {tu}' }), { titulo: 'Mensagem de Ana', mensagem: 'Olá {tu}' });
    assert.equal(em('pt', { autor: 'Ana', n: 3 }).titulo, '3 mensagens de Ana');
    assert.equal(em('en', { n: 2 }).titulo, '2 messages from Someone');
  });

  it('abre a conversa; sem janela na página (no criador), vai ao painel e abre-a lá', () => {
    const idas = [];
    seguirNotificacao({ tipo: 'conteudo_aprovado', link: '/painel/trabalhos' }, l => idas.push(l));
    seguirNotificacao(n({ conversa: 4 }), l => idas.push(l));
    assert.deepEqual(idas, ['/painel/trabalhos', '/painel']);
    assert.deepEqual([pedidoPorAbrir(), pedidoPorAbrir()], [{ conversa: 4 }, null]);
    assert.equal(janela.ler().disponivel, false);
  });
});
