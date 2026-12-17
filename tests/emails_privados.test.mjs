/**
 * Emails privados e procura exata de contas (migração 20261217_emails_privados.sql):
 * o email vem sempre da conta, só o vê quem gere membros na entidade da
 * pessoa, e a página Membros encontra a conta pelo email exato.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { juntarEmails, semCuringas } from '../src/lib/estrutura.js';

const ADMIN = u(1), PROF = u(2), ALUNA = u(3), OUTRA = u(4), FORA = u(5), SEM_CONTA = u(6);
const MIGRACAO = '20261217_emails_privados.sql';
const EMAIL = {
  [ADMIN]: 'admin@ipvc.pt', [PROF]: 'prof@ipvc.pt', [ALUNA]: 'ana.martins@ipvc.pt',
  [OUTRA]: 'rita_s@ipvc.pt', [FORA]: 'joao@esmad.pt',
};

let db, como, tenta, todos, valor;

/** O que a função emails_dos_membros devolve a esta pessoa, para todos */
const emailsQueVe = async quem => Object.fromEntries((await como(quem,
  `select id_utilizadores, email from emails_dos_membros($1::uuid[])`, [Object.keys(EMAIL)])).rows
  .map(r => [r.id_utilizadores, r.email]));

before(async () => {
  db = await criarAmbiente();
  ({ como, tenta, todos, valor } = ajudantes(db));

  // O que o Supabase já tem: as contas (auth.users) e a chave de serviço
  await db.exec(`
    create table auth.users (id uuid primary key, email text);
    create role service_role nologin;
    grant usage on schema public, auth to service_role;
  `);
  await db.query(`insert into auth.users (id, email) select (e->>'id')::uuid, e->>'email' from jsonb_array_elements($1::jsonb) e`,
    [JSON.stringify(Object.entries(EMAIL).map(([id, email]) => ({ id, email })))]);

  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (1, 'IPVC', 'escola', 'ipvc'), (2, 'ESMAD', 'escola', 'esmad');
    insert into programa (id_programa, nome, id_entidade) values (1, 'ECGM', 1), (2, 'Multimédia', 2);
    insert into modulo (id_modulo, nome, id_programa) values (1, 'Modelação 3D', 1), (2, 'Vídeo', 2);
    insert into utilizadores (id_utilizadores, nome, email) values
      ('${ADMIN}', 'Admin', '${EMAIL[ADMIN]}'), ('${PROF}', 'Prof', '${EMAIL[PROF]}'),
      ('${ALUNA}', 'Ana Martins', '${EMAIL[ALUNA]}'), ('${OUTRA}', 'Rita', '${EMAIL[OUTRA]}'),
      ('${FORA}', 'João', '${EMAIL[FORA]}');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));

  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, 1), ($3, $4, 1), ($5, $4, 1), ($6, $4, 2)`,
    [PROF, await funcao('professor'), ALUNA, await funcao('aluno'), OUTRA, FORA]);

  // Antes da migração, a Rita pôs na sua linha o email do professor (a tabela deixava)
  await como(OUTRA, `update utilizadores set email = $1 where id_utilizadores = $2`, [EMAIL[PROF], OUTRA]);
  assert.equal(await valor(`select email from utilizadores where id_utilizadores = $1`, [OUTRA]), EMAIL[PROF]);

  await db.exec(sql(MIGRACAO));
  await db.exec(sql(MIGRACAO)); // pode ser corrida mais do que uma vez
});

describe('O email vem sempre da conta', () => {
  it('a migração acerta os que estavam diferentes da conta', async () => {
    assert.equal(await valor(`select email from utilizadores where id_utilizadores = $1`, [OUTRA]), EMAIL[OUTRA]);
  });

  it('a pessoa não muda o email da sua linha para outro', async () => {
    await como(ALUNA, `update utilizadores set email = $1 where id_utilizadores = $2`, [EMAIL[PROF], ALUNA]);
    assert.equal(await valor(`select email from utilizadores where id_utilizadores = $1`, [ALUNA]), EMAIL[ALUNA]);
  });

  it('o nome continua a mudar-se, e o email fica o da conta', async () => {
    await como(ALUNA, `update utilizadores set nome = 'Ana M.', email = null where id_utilizadores = $1`, [ALUNA]);
    const linha = await todos(`select nome, email from utilizadores where id_utilizadores = $1`, [ALUNA]);
    assert.deepEqual(linha, [{ nome: 'Ana M.', email: EMAIL[ALUNA] }]);
    await db.query(`update utilizadores set nome = 'Ana Martins' where id_utilizadores = $1`, [ALUNA]);
  });

  it('quando a conta muda de email, a linha acompanha no próximo update (o Perfil)', async () => {
    await db.query(`update auth.users set email = 'ana@ipvc.pt' where id = $1`, [ALUNA]);
    await como(ALUNA, `update utilizadores set email = 'qualquer@coisa.pt' where id_utilizadores = $1`, [ALUNA]);
    assert.equal(await valor(`select email from utilizadores where id_utilizadores = $1`, [ALUNA]), 'ana@ipvc.pt');
    await db.query(`update auth.users set email = $2 where id = $1`, [ALUNA, EMAIL[ALUNA]]);
    await db.query(`update utilizadores set nome = nome where id_utilizadores = $1`, [ALUNA]);
  });

  it('um perfil novo fica com o email da conta, e não com o que vem no pedido', async () => {
    await db.query(`insert into auth.users (id, email) values ($1, 'nova@ipvc.pt')`, [SEM_CONTA]);
    await como(SEM_CONTA, `insert into utilizadores (id_utilizadores, nome, email) values ($1, 'Nova', $2)`, [SEM_CONTA, EMAIL[PROF]]);
    assert.equal(await valor(`select email from utilizadores where id_utilizadores = $1`, [SEM_CONTA]), 'nova@ipvc.pt');
    await db.query(`delete from utilizadores where id_utilizadores = $1`, [SEM_CONTA]);
    await db.query(`delete from auth.users where id = $1`, [SEM_CONTA]);
  });
});

describe('Quem lê os emails', () => {
  it('com sessão, a coluna do email não se lê na tabela (nem a da própria pessoa)', async () => {
    assert.equal(await tenta(ALUNA, `select email from utilizadores`), false);
    assert.equal(await tenta(ALUNA, `select email from utilizadores where id_utilizadores = '${ALUNA}'`), false);
    assert.equal(await tenta(ADMIN, `select * from utilizadores`), false);
  });

  it('o nome continua a ler-se, com e sem sessão (autores na galeria e na pesquisa)', async () => {
    assert.equal((await como(ALUNA, `select id_utilizadores, nome from utilizadores`)).rows.length, 5);
    assert.equal((await como(null, `select id_utilizadores, nome from utilizadores`)).rows.length, 5);
    assert.equal(await tenta(null, `select email from utilizadores`), false);
  });

  it('a aluna só vê o seu', async () => {
    assert.deepEqual(await emailsQueVe(ALUNA), { [ALUNA]: EMAIL[ALUNA] });
  });

  it('o professor (gere membros no módulo) vê os membros da sua entidade, e não os de outra', async () => {
    const ve = await emailsQueVe(PROF);
    assert.equal(ve[ALUNA], EMAIL[ALUNA]);
    assert.equal(ve[OUTRA], EMAIL[OUTRA]);
    assert.equal(ve[PROF], EMAIL[PROF]);
    assert.equal(ve[FORA], undefined);
  });

  it('o administrador da plataforma vê todos', async () => {
    assert.deepEqual(await emailsQueVe(ADMIN), EMAIL);
  });

  it('sem sessão não se pede', async () => {
    assert.equal(await tenta(null, `select * from emails_dos_membros($1::uuid[])`, [[ALUNA]]), false);
  });
});

describe('A conta de um email (página Membros)', () => {
  const pelaChaveDeServico = async email => {
    await db.exec('begin');
    try {
      await db.exec('set local role service_role');
      return await valor(`select conta_pelo_email($1)`, [email]);
    } finally {
      await db.exec('rollback');
    }
  };

  it('encontra pelo email exato, sem ligar a maiúsculas nem a espaços', async () => {
    assert.equal(await pelaChaveDeServico('prof@ipvc.pt'), PROF);
    assert.equal(await pelaChaveDeServico('  PROF@IPVC.pt '), PROF);
  });

  it('o % e o _ não são curingas', async () => {
    assert.equal(await pelaChaveDeServico('%@%.%'), null);
    assert.equal(await pelaChaveDeServico('rita_s@ipvc.pt'), OUTRA);
    assert.equal(await pelaChaveDeServico('ritaxs@ipvc.pt'), null);
  });

  it('procura na conta, e não na linha que a pessoa podia mudar', async () => {
    // Mesmo que alguém consiga pôr o email do professor numa linha, a procura dá o professor
    await db.query(`alter table utilizadores disable trigger utilizadores_email_da_conta`);
    await db.query(`update utilizadores set email = $1 where id_utilizadores = $2`, [EMAIL[PROF], OUTRA]);
    assert.equal(await pelaChaveDeServico(EMAIL[PROF]), PROF);
    await db.query(`update utilizadores set email = $1 where id_utilizadores = $2`, [EMAIL[OUTRA], OUTRA]);
    await db.query(`alter table utilizadores enable trigger utilizadores_email_da_conta`);
  });

  it('só a chave de serviço a usa (não se descobre que emails têm conta)', async () => {
    assert.equal(await tenta(ALUNA, `select conta_pelo_email('prof@ipvc.pt')`), false);
    assert.equal(await tenta(null, `select conta_pelo_email('prof@ipvc.pt')`), false);
  });
});

describe('Ajudas do site', () => {
  it('semCuringas: o ilike só encontra o próprio texto', () => {
    assert.equal(semCuringas('rita_s@ipvc.pt'), 'rita\\_s@ipvc.pt');
    assert.equal(semCuringas('%@%.%'), '\\%@\\%.\\%');
    assert.equal(semCuringas('a\\b'), 'a\\\\b');
    assert.equal(semCuringas(null), '');
  });

  it('juntarEmails: quem não se pode ver fica sem email', () => {
    const perfis = [{ id_utilizadores: 'a', nome: 'Ana' }, { id_utilizadores: 'b', nome: 'Rui' }];
    assert.deepEqual(juntarEmails(perfis, [{ id_utilizadores: 'a', email: 'ana@x.pt' }]), [
      { id_utilizadores: 'a', nome: 'Ana', email: 'ana@x.pt' },
      { id_utilizadores: 'b', nome: 'Rui', email: null },
    ]);
    assert.deepEqual(juntarEmails(perfis, null).map(p => p.email), [null, null]);
    assert.deepEqual(juntarEmails(null, []), []);
  });

  it('semCuringas funciona no ilike da base de dados', async () => {
    assert.equal(await valor(`select count(*)::int from auth.users where email ilike $1`, [semCuringas('%@%.%')]), 0);
    assert.equal(await valor(`select count(*)::int from auth.users where email ilike $1`, [semCuringas('RITA_S@ipvc.pt')]), 1);
  });
});
