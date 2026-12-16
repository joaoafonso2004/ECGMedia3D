/**
 * Notificações no idioma escolhido (migração 20261214_avisos_traduzidos.sql):
 * cada uma guarda os dados de que fala, e o site escreve a frase com eles.
 * Em português, a frase tem de ser igual à que a base de dados guarda.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { tradutor, formatador } from './mensagens.mjs';
import { listarNotificacoes, tempoRelativo, textoDaNotificacao } from '../src/lib/notificacoes.js';

const ADMIN = u(1), PROF = u(2), ALUNA = u(3), SEM_NOME = u(4);
const M1 = 1, M_SEM_PROF = 2;
const MIGRACAO = '20261214_avisos_traduzidos.sql';
const GENERICA = '20261216_perspetiva_generica.sql';

let db, como, todos, valor;

const textoEm = (n, idioma) => textoDaNotificacao(n, tradutor('painel.notificacoes', idioma), tradutor('comum', idioma)('semTitulo'));
const avisosDe = id => todos(`select tipo, titulo, mensagem, dados from notificacoes where id_media_items = $1 order by id_notificacao`, [id]);

async function novoTrabalho(titulo, modulo = M1, autor = ALUNA) {
  return (await como(autor,
    `insert into media_items (titulo, status, id_autor, id_modulo) values ($1, 'pessoal', $2, $3) returning id_media_items`,
    [titulo, autor, modulo])).rows[0].id_media_items;
}
const mudar = (quem, id, mais) => como(quem, `update media_items set ${mais} where id_media_items = $1`, [id]);

/** Um trabalho de cada caso: aprovado e retirado, rejeitado com motivo, sem título, sem professor e sem nome */
async function umDeCada() {
  const aprovado = await novoTrabalho('Robô "X" em aço');
  await mudar(ALUNA, aprovado, `status = 'pendente'`);
  await mudar(PROF, aprovado, `status = 'aprovado'`);
  await mudar(PROF, aprovado, `status = 'pessoal'`);
  const rejeitado = await novoTrabalho('Cadeira');
  await mudar(ALUNA, rejeitado, `status = 'pendente'`);
  await mudar(PROF, rejeitado, `status = 'rejeitado', motivo_rejeicao = 'Falta a textura. Vê a aula 3.'`);
  const semTitulo = await novoTrabalho(null);
  await mudar(ALUNA, semTitulo, `status = 'pendente'`);
  const semProfessor = await novoTrabalho('Salto', M_SEM_PROF);
  await mudar(ALUNA, semProfessor, `status = 'pendente'`);
  const semNome = await novoTrabalho('Vaso', M1, SEM_NOME);
  await mudar(SEM_NOME, semNome, `status = 'pendente'`);
  return { aprovado, rejeitado, semTitulo, semProfessor, semNome };
}
let antigos, novos;

before(async () => {
  db = await criarAmbiente();
  ({ como, todos, valor } = ajudantes(db));
  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (1, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (1, 'ECGM', 1);
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', 1), (${M_SEM_PROF}, 'Animação', 1);
    insert into utilizadores (id_utilizadores, nome) values
      ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${ALUNA}', 'Ana Martins'), ('${SEM_NOME}', null);
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));
  await db.exec(sql('20261129_motivo_rejeicao.sql'));

  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, ${M1}), ($3, $4, ${M1}), ($3, $4, ${M_SEM_PROF}), ($5, $4, ${M1})`,
    [PROF, await funcao('professor'), ALUNA, await funcao('aluno'), SEM_NOME]);
  await db.exec(sql('20261213_links_do_painel.sql'));

  antigos = await umDeCada(); // guardadas antes da migração, só com o texto em português
  await db.query(`insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items) values
    ($1, 'submissao_pendente', 'Pedido de aprovação sem gestor', 'Ana submeteu "Nave" em Animação, mas a disciplina não tem gestor atribuído.', '/painel/aprovacoes', $2),
    ($1, 'conteudo_aprovado', 'Aviso escrito à mão', 'Um texto que não segue o modelo.', '/painel/trabalhos', $2)`, [PROF, antigos.semProfessor]);
  await db.exec(sql(MIGRACAO));
  await db.exec(sql(MIGRACAO)); // pode ser corrida mais do que uma vez
  await db.exec(sql(GENERICA)); // "Um aluno" passou a "Alguém"
  await db.exec(sql(GENERICA));
  novos = await umDeCada();
});

describe('Notificações no idioma escolhido', () => {
  it('as novas guardam os dados, e só os que existem', async () => {
    const dados = async id => (await avisosDe(id)).map(n => [n.tipo, n.dados]);
    const modulo = 'Modelação 3D', autor = 'Ana Martins';
    assert.deepEqual(await dados(novos.aprovado), [
      ['submissao_pendente', { autor, trabalho: 'Robô "X" em aço', modulo }],
      ['conteudo_aprovado', { trabalho: 'Robô "X" em aço', modulo }],
      ['conteudo_removido', { trabalho: 'Robô "X" em aço', modulo }],
    ]);
    assert.deepEqual((await dados(novos.rejeitado))[1],
      ['conteudo_rejeitado', { trabalho: 'Cadeira', modulo, motivo: 'Falta a textura. Vê a aula 3' }]);
    assert.deepEqual(await dados(novos.semTitulo), [['submissao_pendente', { autor, modulo }]]);
    assert.deepEqual(await dados(novos.semProfessor), [['submissao_pendente', { autor, trabalho: 'Salto', modulo: 'Animação', sem_gestor: true }]]);
    assert.deepEqual(await dados(novos.semNome), [['submissao_pendente', { trabalho: 'Vaso', modulo }]]);
  });

  it('as que já estavam guardadas ficam com os mesmos dados que as novas', async () => {
    for (const caso of Object.keys(novos)) {
      const antes = (await avisosDe(antigos[caso])).filter(n => /^(?!.*(escrito à mão|"Nave"))/.test(n.titulo + n.mensagem));
      assert.deepEqual(antes, await avisosDe(novos[caso]), caso);
    }
  });

  it('em português, a frase do site é igual à que está guardada', async () => {
    const todas = await todos(`select tipo, titulo, mensagem, dados from notificacoes where dados is not null`);
    assert.ok(todas.length >= 16);
    for (const n of todas.filter(x => !/a disciplina não tem gestor/.test(x.mensagem))) {
      assert.deepEqual(textoEm(n, 'pt'), { titulo: n.titulo, mensagem: n.mensagem });
    }
  });

  it('em inglês, a frase leva os mesmos dados', async () => {
    const emIngles = async (id, i = 0) => textoEm((await avisosDe(id))[i], 'en');
    assert.deepEqual(await emIngles(novos.aprovado), { titulo: 'New approval request', mensagem: 'Ana Martins submitted "Robô "X" em aço" in Modelação 3D.' });
    assert.equal((await emIngles(novos.rejeitado, 1)).mensagem,
      '"Cadeira" was not approved in Modelação 3D. Reason: Falta a textura. Vê a aula 3. You can revise it and submit it again.');
    assert.equal((await emIngles(novos.semTitulo)).mensagem, 'Ana Martins submitted "Untitled" in Modelação 3D.');
    assert.equal((await emIngles(novos.semNome)).mensagem, 'Someone submitted "Vaso" in Modelação 3D.');
    assert.equal((await emIngles(novos.semProfessor)).titulo, 'Approval request with no one to review it');
  });

  it('o texto antigo de "sem gestor" também se traduz; o que não segue o modelo fica como está', async () => {
    const [velho] = await todos(`select tipo, titulo, mensagem, dados from notificacoes where mensagem like '%"Nave"%'`);
    assert.deepEqual(velho.dados, { autor: 'Ana', trabalho: 'Nave', modulo: 'Animação', sem_gestor: true });
    assert.match(textoEm(velho, 'en').mensagem, /^Ana submitted "Nave" in Animação, but no one approves/);
    const [livre] = await todos(`select tipo, titulo, mensagem, dados from notificacoes where titulo = 'Aviso escrito à mão'`);
    assert.equal(livre.dados, null);
    assert.deepEqual(textoEm(livre, 'en'), { titulo: livre.titulo, mensagem: livre.mensagem });
  });

  it('quem recebe não pode mudar os dados, nem chamar a função', async () => {
    await assert.rejects(como(ALUNA, `update notificacoes set dados = '{}'`), /permission denied/);
    assert.equal(await valor(`select has_function_privilege('authenticated', 'public.notificar_estado_media()', 'execute')`), false);
  });

  it('antes de a migração ser corrida, a lista vem sem os dados', async () => {
    const pedidos = [];
    const cliente = {
      from: () => ({
        select(campos) {
          pedidos.push(campos);
          const resposta = /\bdados\b/.test(campos)
            ? { data: null, error: { code: '42703', message: 'column notificacoes.dados does not exist' } }
            : { data: [{ tipo: 'conteudo_aprovado', titulo: 'Conteúdo aprovado', mensagem: 'Texto' }], error: null };
          const pedido = { eq: () => pedido, order: () => pedido, range: () => pedido, then: r => r(resposta) };
          return pedido;
        },
      }),
    };
    // A página e o sino pedem a lista ao mesmo tempo: os dois pedidos têm de chegar ao fim
    const [[n], [m]] = await Promise.all([
      listarNotificacoes(cliente, { userId: ALUNA }),
      listarNotificacoes(cliente, { userId: ALUNA }),
    ]);
    assert.deepEqual(textoEm(n, 'en'), { titulo: 'Conteúdo aprovado', mensagem: 'Texto' });
    assert.deepEqual(textoEm(m, 'en'), { titulo: 'Conteúdo aprovado', mensagem: 'Texto' });
    await listarNotificacoes(cliente, { userId: ALUNA });
    assert.deepEqual(pedidos.map(c => /\bdados\b/.test(c)), [true, true, false, false, false], 'depois do erro, já não pede a coluna');
  });

  it('há quanto tempo, nos dois idiomas', () => {
    const ha = (minutos, idioma) => tempoRelativo(new Date(Date.now() - minutos * 60000).toISOString(), tradutor('painel.notificacoes', idioma), formatador(idioma));
    const casos = minutos => [ha(minutos, 'pt'), ha(minutos, 'en')];
    assert.deepEqual(casos(0), ['agora', 'just now']);
    assert.deepEqual(casos(5), ['há 5 min', '5 min ago']);
    assert.deepEqual(casos(3 * 60), ['há 3 h', '3 h ago']);
    assert.deepEqual(casos(4 * 24 * 60), ['há 4 dias', '4 days ago']);
    assert.match(casos(60 * 24 * 60)[0], /^\d{1,2}/);
  });
});
