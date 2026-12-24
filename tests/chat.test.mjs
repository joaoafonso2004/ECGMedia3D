/**
 * Mensagens entre as pessoas (migração 20261225_mensagens.sql): quem fala
 * com quem, quem lê, as conversas sobre um trabalho, quem sai da entidade
 * e os avisos no sino.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';

const ADMIN = u(1), PROF = u(2), ANA = u(3), RUI = u(4), PROF2 = u(5), COORD = u(6), GESTOR = u(7), FORA = u(8), OUTRO_ADMIN = u(9);
const NOMES = { [ADMIN]: 'Admin', [PROF]: 'Prof', [ANA]: 'Ana', [RUI]: 'Rui', [PROF2]: 'Prof2', [COORD]: 'Coord', [GESTOR]: 'Gestor', [FORA]: 'Fora', [OUTRO_ADMIN]: 'Admin2' };
const IPVC = 1, HOSPITAL = 2, M1 = 1, M2 = 2, M3 = 3; // M1 e M2 no programa 1, M3 no 2 (IPVC); o hospital não tem módulos
const MIGRACAO = '20261225_mensagens.sql';

let db, como, um, todos, valor, funcao;

const enviar = async (quem, texto, { conversa = null, para = null, entidade = null, trabalho = null } = {}) =>
  Number((await como(quem, `select id_conversa from enviar_mensagem($1, $2, $3, $4, $5)`, [texto, conversa, para, entidade, trabalho])).rows[0].id_conversa);
const conversas = async quem => (await como(quem, `select * from as_minhas_conversas()`)).rows;
const contactos = async quem => [...new Set((await como(quem, `select nome from os_meus_contactos()`)).rows.map(r => r.nome))].sort();
const avisos = quem => todos(`select tipo, titulo, mensagem, lida, dados from notificacoes where id_destinatario = $1 and tipo = 'mensagem_nova' order by id_notificacao`, [quem]);
const lerTudo = async quem => (await como(quem, `select texto from mensagens`)).rows.length;
const ver = async (quem, id, ate) => como(quem, `select marcar_conversa_lida($1, $2)`, [id, ate ?? await valor(`select max(id_mensagem) from mensagens where id_conversa = $1`, [id])]);

async function trabalho(estado, { autor = ANA, modulo = M1, titulo = 'Cadeira' } = {}) {
  const id = (await como(autor, `insert into media_items (titulo, status, id_autor, id_modulo) values ($1, 'pessoal', $2, $3) returning id_media_items`,
    [titulo, autor, modulo])).rows[0].id_media_items;
  if (estado !== 'pessoal') await como(autor, `update media_items set status = 'pendente' where id_media_items = $1`, [id]);
  if (['aprovado', 'rejeitado'].includes(estado)) {
    await como(PROF, `update media_items set status = $2, motivo_rejeicao = $3 where id_media_items = $1`, [id, estado, estado === 'rejeitado' ? 'Muito escuro' : null]);
  }
  return id;
}

before(async () => {
  db = await criarAmbiente();
  ({ como, um, todos, valor } = ajudantes(db));
  await db.exec(`
    create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    insert into entidade (id_entidade, nome, tipo, slug) values (${IPVC}, 'IPVC', 'escola', 'ipvc'), (${HOSPITAL}, 'Hospital', 'escola', 'hospital');
    insert into programa (id_programa, nome, id_entidade) values (1, 'ECGM', ${IPVC}), (2, 'Design', ${IPVC});
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', 1), (${M2}, 'Animação', 1), (${M3}, 'Desenho', 2);
    insert into utilizadores (id_utilizadores, nome) values ${Object.entries(NOMES).map(([id, nome]) => `('${id}', '${nome}')`).join(', ')};
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin'), ('${OUTRO_ADMIN}', 'superadmin');
  `);
  for (const f of ['20261128_tipos_funcoes.sql', '20261129_motivo_rejeicao.sql', '20261129_trabalhos_autor.sql', '20261206_armazenamento.sql',
    '20261213_links_do_painel.sql', '20261214_avisos_traduzidos.sql', '20261215_capas_estudio.sql', '20261216_perspetiva_generica.sql', '20261224_video_do_trabalho.sql']) await db.exec(sql(f));

  funcao = slug => valor(`select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  const aluno = await funcao('aluno'), professor = await funcao('professor');
  const { rows } = await db.query(`select f.slug, f.ambito from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and 'gerir_membros' = any (f.permissoes)`);
  const dePrograma = await funcao(rows.find(r => r.ambito === 'programa').slug);
  const deEntidade = await funcao(rows.find(r => r.ambito === 'entidade').slug);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, ${M1}), ($3, $4, ${M1}), ($5, $4, ${M1}), ($3, $4, ${M2}), ($6, $2, ${M3})`, [PROF, professor, ANA, aluno, RUI, PROF2]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_programa) values ($1, $2, 1)`, [COORD, dePrograma]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_entidade) values ($1, $2, ${IPVC})`, [GESTOR, deEntidade]);

  await db.exec(sql(MIGRACAO));
  await db.exec(sql(MIGRACAO)); // pode ser corrida mais do que uma vez
});

describe('Mensagens: quem fala com quem', () => {
  it('cada um vê quem o gere, quem ele gere e os administradores', async () => {
    assert.deepEqual(await contactos(ANA), ['Admin', 'Admin2', 'Coord', 'Gestor', 'Prof']);
    assert.deepEqual(await contactos(PROF), ['Admin', 'Admin2', 'Ana', 'Coord', 'Gestor', 'Rui']);
    assert.deepEqual(await contactos(PROF2), ['Admin', 'Admin2', 'Gestor']);
    assert.deepEqual(await contactos(COORD), ['Admin', 'Admin2', 'Ana', 'Gestor', 'Prof', 'Rui']);
    assert.deepEqual(await contactos(GESTOR), ['Admin', 'Admin2', 'Ana', 'Coord', 'Prof', 'Prof2', 'Rui']);
  });

  it('o administrador fala com todos os que têm função; quem não tem função não fala com ninguém', async () => {
    assert.deepEqual(await contactos(ADMIN), ['Ana', 'Coord', 'Gestor', 'Prof', 'Prof2', 'Rui']);
    assert.deepEqual(await contactos(FORA), []);
    await assert.rejects(enviar(FORA, 'Olá', { para: ADMIN, entidade: IPVC }), /Não podes enviar/);
  });

  it('o contacto diz a função e o módulo em comum', async () => {
    const { rows } = await como(PROF, `select nome, funcao, modulo, administrador from os_meus_contactos() where nome in ('Ana', 'Admin')`);
    assert.deepEqual(rows, [{ nome: 'Ana', funcao: 'aluno', modulo: 'Modelação 3D', administrador: false },
      { nome: 'Admin', funcao: null, modulo: null, administrador: true }]);
  });

  it('dois alunos não falam entre si, nem com quem não os gere, nem noutra entidade, nem consigo', async () => {
    await assert.rejects(enviar(ANA, 'Olá', { para: RUI, entidade: IPVC }), /Não podes enviar/);
    await assert.rejects(enviar(ANA, 'Olá', { para: PROF2, entidade: IPVC }), /Não podes enviar/);
    await assert.rejects(enviar(ANA, 'Olá', { para: PROF, entidade: HOSPITAL }), /Não podes enviar/);
    await assert.rejects(enviar(ANA, 'Olá', { para: ANA, entidade: IPVC }), /Não podes enviar/);
    await assert.rejects(enviar(ANA, 'Olá', { entidade: IPVC }), /Não podes enviar/);
    await assert.rejects(enviar(null, 'Olá', { para: PROF, entidade: IPVC }), /permission denied/);
  });
});

describe('Mensagens: enviar e ler', () => {
  let id;
  it('a conversa nasce com a primeira mensagem, e é a mesma para os dois', async () => {
    id = await enviar(ANA, '  Olá, professor.\n', { para: PROF, entidade: IPVC });
    assert.equal(await enviar(PROF, 'Olá, Ana.', { para: ANA, entidade: IPVC }), id);
    assert.equal(await enviar(ANA, 'Tenho uma dúvida.', { conversa: id }), id);
    assert.deepEqual((await todos(`select texto from mensagens where id_conversa = $1 order by id_mensagem`, [id])).map(m => m.texto),
      ['Olá, professor.', 'Olá, Ana.', 'Tenho uma dúvida.']);
    const [c] = await conversas(PROF);
    assert.deepEqual([c.nome, c.funcao, c.ultima_texto, c.ultima_minha, c.por_ler, c.aberta, c.trabalho_titulo], ['Ana', 'aluno', 'Tenho uma dúvida.', false, 1, true, null]);
  });

  it('só os dois leem: nem outro professor, nem o gestor, nem o administrador, nem quem não tem sessão', async () => {
    assert.deepEqual([await lerTudo(ANA), await lerTudo(PROF)], [3, 3]);
    for (const quem of [RUI, PROF2, GESTOR, ADMIN]) {
      assert.equal(await lerTudo(quem), 0);
      assert.deepEqual(await conversas(quem), []);
      await assert.rejects(enviar(quem, 'Posso?', { conversa: id }), /não existe/);
    }
    await assert.rejects(como(null, `select * from mensagens`), /permission denied/);
    await assert.rejects(como(null, `select * from as_minhas_conversas()`), /permission denied/);
  });

  it('ninguém escreve, muda ou apaga diretamente nas tabelas', async () => {
    await assert.rejects(como(ANA, `insert into mensagens (id_conversa, id_autor, texto) values ($1, $2, 'x')`, [id, PROF]), /permission denied/);
    await assert.rejects(como(ANA, `update mensagens set texto = 'x'`), /permission denied/);
    await assert.rejects(como(ANA, `delete from mensagens`), /permission denied/);
    await assert.rejects(como(ANA, `update conversas set visto_b = 99`), /permission denied/);
    for (const f of [`contactos_de('${PROF}', 1)`, `aprova_no_modulo('${PROF}', 1)`]) {
      await assert.rejects(como(ANA, `select * from ${f}`), /permission denied/, 'as funções internas não se chamam do site');
    }
  });

  it('uma mensagem vazia ou muito comprida não passa', async () => {
    await assert.rejects(enviar(ANA, ' \n\t ', { conversa: id }), /Escreve a mensagem/);
    await assert.rejects(enviar(ANA, 'x'.repeat(2001), { conversa: id }), /muito comprida/);
  });

  it('marcar como lida só conta para quem a viu', async () => {
    await ver(RUI, id);
    await ver(PROF, id, 0);
    assert.equal((await conversas(PROF))[0].por_ler, 1);
    await ver(PROF, id);
    assert.equal((await conversas(PROF))[0].por_ler, 0);
    const ultima = await valor(`select max(id_mensagem) from mensagens where id_conversa = $1`, [id]);
    assert.equal(Number((await conversas(ANA))[0].visto_outro), Number(ultima), 'a Ana vê que foi lida');
  });
});

describe('Mensagens: o sino', () => {
  it('há um só aviso por conversa, com a contagem, e ler a conversa lê o aviso', async () => {
    await db.exec('delete from notificacoes');
    const id = await enviar(GESTOR, 'Primeira', { para: PROF2, entidade: IPVC });
    // o aviso leva o número da conversa: é ele que a abre
    await enviar(GESTOR, 'Segunda', { conversa: id });
    assert.deepEqual(await avisos(PROF2), [{ tipo: 'mensagem_nova', titulo: '2 mensagens de Gestor', mensagem: 'Segunda', lida: false,
      dados: { conversa: id, autor: 'Gestor', n: 2, texto: 'Segunda' } }]);
    assert.deepEqual(await avisos(GESTOR), []);
    const primeira = await valor(`select min(id_mensagem) from mensagens where id_conversa = $1`, [id]);
    await ver(PROF2, id, primeira);
    assert.deepEqual([(await conversas(PROF2)).find(c => Number(c.id_conversa) === id).por_ler, (await avisos(PROF2))[0].lida], [1, false], 'só viu a primeira');
    await ver(PROF2, id);
    assert.deepEqual((await avisos(PROF2)).map(a => a.lida), [true]);
    await enviar(GESTOR, 'Terceira', { conversa: id });
    assert.deepEqual((await avisos(PROF2)).map(a => [a.titulo, a.lida]), [['2 mensagens de Gestor', true], ['Mensagem de Gestor', false]]);
    await enviar(PROF2, 'Resposta', { conversa: id });
    assert.equal((await avisos(PROF2)).filter(a => !a.lida).length, 0, 'quem responde já leu');
  });

  it('as mensagens e as conversas estão no tempo real', async () => {
    const tabelas = (await todos(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`)).map(t => t.tablename);
    assert.deepEqual(tabelas, ['conversas', 'mensagens', 'notificacoes']);
  });
});

describe('Mensagens sobre um trabalho', () => {
  const quemFala = async (quem, id) => (await como(quem, `select nome from contactos_do_trabalho($1)`, [id])).rows.map(r => r.nome);

  it('o autor fala com quem aprova no módulo, e quem aprova com o autor', async () => {
    const t = await trabalho('pendente');
    assert.deepEqual([await quemFala(ANA, t), await quemFala(PROF, t), await quemFala(RUI, t), await quemFala(PROF2, t)], [['Prof'], ['Ana'], [], []]);
    const id = await enviar(PROF, 'O tecido está escuro.', { para: ANA, trabalho: t });
    assert.equal(await enviar(ANA, 'Mudo já.', { para: PROF, trabalho: t }), id);
    const c = (await conversas(ANA)).find(x => Number(x.id_conversa) === id);
    assert.deepEqual([c.trabalho_titulo, c.trabalho_estado, c.trabalho_meu, c.trabalho_modulo, Number(c.id_trabalho)], ['Cadeira', 'pendente', true, 'Modelação 3D', Number(t)]);
  });

  it('a lista de trabalhos em comum só tem os que um fez e o outro aprova', async () => {
    const t = await trabalho('pendente', { titulo: 'Em comum' });
    const p = await trabalho('pessoal', { titulo: 'Só meu' });
    const lista = async (quem, com) => (await como(quem, `select id_trabalho, meu from trabalhos_em_comum($1, ${IPVC})`, [com])).rows;
    const [dela, dele] = [await lista(ANA, PROF), await lista(PROF, ANA)];
    assert.ok(dela.some(x => x.id_trabalho === t && x.meu) && dele.some(x => x.id_trabalho === t && !x.meu));
    assert.ok(dela.some(x => x.id_trabalho === p) && !dele.some(x => x.id_trabalho === p), 'o pessoal só aparece ao autor');
    assert.deepEqual([await lista(ANA, RUI), await lista(RUI, PROF), await lista(PROF2, ANA)], [[], [], []]);
  });

  it('é à parte da conversa geral e da de outro trabalho', async () => {
    const [t1, t2] = [await trabalho('pendente'), await trabalho('pendente')];
    const ids = [await enviar(PROF, 'a', { para: ANA, trabalho: t1 }), await enviar(PROF, 'b', { para: ANA, trabalho: t2 }), await enviar(PROF, 'c', { para: ANA, entidade: IPVC })];
    assert.equal(new Set(ids).size, 3);
  });

  it('sem ninguém que aprove no módulo, o autor fala com os administradores', async () => {
    await db.exec(`delete from atribuicoes where id_utilizador in ('${COORD}', '${GESTOR}')`);
    const t = await trabalho('pendente', { modulo: M2 });
    assert.deepEqual(await quemFala(ANA, t), ['Admin', 'Admin2']);
  });

  it('quem não é o autor nem o aprova não abre a conversa, e um trabalho pessoal é só do autor', async () => {
    const t = await trabalho('pendente');
    await assert.rejects(enviar(RUI, 'x', { para: PROF, trabalho: t }), /o autor e quem o aprova/);
    await assert.rejects(enviar(PROF, 'x', { para: RUI, trabalho: t }), /o autor e quem o aprova/);
    await assert.rejects(enviar(PROF2, 'x', { para: ANA, trabalho: t }), /o autor e quem o aprova/);
    await assert.rejects(enviar(PROF, 'x', { para: ANA, trabalho: 99999 }), /o autor e quem o aprova/);
    const pessoal = await trabalho('pessoal');
    await assert.rejects(enviar(PROF, 'x', { para: ANA, trabalho: pessoal }), /o autor e quem o aprova/);
  });

  it('mostra o motivo da rejeição; retirado, o professor deixa de ver o trabalho', async () => {
    const t = await trabalho('rejeitado');
    const id = await enviar(ANA, 'Está melhor assim?', { para: PROF, trabalho: t });
    const dele = async () => (await conversas(PROF)).find(x => Number(x.id_conversa) === id);
    assert.deepEqual([(await dele()).trabalho_estado, (await dele()).trabalho_motivo], ['rejeitado', 'Muito escuro']);
    await como(ANA, `update media_items set status = 'pessoal', titulo = 'Segredo' where id_media_items = $1`, [t]);
    assert.deepEqual([(await dele()).id_trabalho, (await dele()).trabalho_titulo, (await dele()).trabalho_estado], [null, 'Cadeira', null]);
  });

  it('apagar o trabalho não apaga a conversa', async () => {
    const t = await trabalho('pendente');
    const id = await enviar(PROF, 'Fica registado.', { para: ANA, trabalho: t });
    await como(ANA, `delete from media_items where id_media_items = $1`, [t]);
    const c = (await conversas(ANA)).find(x => Number(x.id_conversa) === id);
    assert.deepEqual([c.id_trabalho, c.trabalho_titulo, c.ultima_texto, c.aberta], [null, 'Cadeira', 'Fica registado.', true]);
  });
});

describe('Mensagens: quem sai da entidade', () => {
  it('fica só a ler, dos dois lados, e a conversa reabre se voltar', async () => {
    const id = await enviar(RUI, 'Bom dia', { para: PROF, entidade: IPVC });
    const { id_funcao } = await um(`delete from atribuicoes where id_utilizador = $1 returning id_funcao`, [RUI]);
    for (const quem of [RUI, PROF]) {
      const c = (await conversas(quem)).find(x => Number(x.id_conversa) === id);
      assert.deepEqual([c.aberta, c.ultima_texto], [false, 'Bom dia']);
      assert.equal((await como(quem, `select 1 from mensagens where id_conversa = $1`, [id])).rows.length, 1);
      await assert.rejects(enviar(quem, 'x', { conversa: id }), /Não podes enviar/);
    }
    await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values ($1, $2, ${M1})`, [RUI, id_funcao]);
    assert.equal(await enviar(RUI, 'Voltei', { conversa: id }), id);
  });
});

describe('Mensagens: o travão', () => {
  it('ao fim de 30 mensagens num minuto, pede para esperar', async () => {
    await db.exec(`delete from mensagens where id_autor = '${PROF2}'`);
    const id = await enviar(PROF2, '1', { para: ADMIN, entidade: IPVC });
    for (let i = 2; i <= 30; i++) await enviar(PROF2, String(i), { conversa: id });
    await assert.rejects(enviar(PROF2, '31', { conversa: id }), /muitas mensagens/);
  });
});
