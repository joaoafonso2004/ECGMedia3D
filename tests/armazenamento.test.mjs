/**
 * Testes do armazenamento (migração 20261206_armazenamento.sql): o bucket
 * "ficheiros", as regras de quem envia, vê e apaga, a descrição dos
 * trabalhos, a capa dos modelos 3D (20261215_capas_estudio.sql), e as funções de src/lib/ficheiros.js que o browser e o
 * servidor usam.
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { tradutor } from './mensagens.mjs';
import {
  BUCKET, LIMITE_BYTES, MIME_POR_EXTENSAO, caminhoNovo, caminhoNoStorage, chaveDoUrl, donoDoCaminho, padraoDoFicheiro, mensagemDoEnvio as mensagemTraduzida,
  mimeDoFicheiro, nomeSeguro, podeApagarFicheiro,
} from '../src/lib/ficheiros.js';

const mensagemDoEnvio = (estado, corpo = '', idioma = 'pt') => mensagemTraduzida(estado, corpo, tradutor('painel.ficheiro', idioma));

const ADMIN = u(1), PROF = u(2), ALUNA = u(3), COLEGA = u(4);
const ESCOLA = 1, P1 = 1, M1 = 1;
const BASE = 'https://projeto.supabase.co';

let como, tenta, um, valor, todos;

/** Envia (só a linha de storage.objects, como o Supabase faz ao receber o ficheiro) */
const enviar = (uid, nome, bucket = BUCKET) => tenta(uid,
  `insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)`, [bucket, nome, uid]);

before(async () => {
  const db = await criarAmbiente();
  ({ como, tenta, um, valor, todos } = ajudantes(db));

  // O Supabase Storage, como no Supabase (só o que as regras usam)
  await db.exec(`
    create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean default false,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets, name text not null, owner_id text, metadata jsonb,
      unique (bucket_id, name));
    create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
      declare partes text[];
      begin
        partes := string_to_array(name, '/');
        return partes[1:array_length(partes, 1) - 1];
      end $$;
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant all on storage.objects to anon, authenticated;
    grant select on storage.buckets to anon, authenticated;
    insert into storage.buckets (id, name, public) values ('demo', 'demo', true);
  `);

  await db.exec(`
    insert into entidade (id_entidade, nome, tipo, slug) values (${ESCOLA}, 'IPVC', 'escola', 'ipvc');
    insert into programa (id_programa, nome, id_entidade) values (${P1}, 'ECGM', ${ESCOLA});
    insert into modulo (id_modulo, nome, id_programa) values (${M1}, 'Modelação 3D', ${P1});
    insert into utilizadores (id_utilizadores, nome) values
      ('${ADMIN}', 'Admin'), ('${PROF}', 'Prof'), ('${ALUNA}', 'Ana'), ('${COLEGA}', 'Rui');
    insert into tipo_utilizador (id_utilizador, role) values ('${ADMIN}', 'superadmin');
  `);
  await db.exec(sql('20261128_tipos_funcoes.sql'));
  await db.exec(sql('20261129_motivo_rejeicao.sql'));
  await db.exec(sql('20261129_trabalhos_autor.sql'));
  await db.exec(sql('20261206_armazenamento.sql'));
  await db.exec(sql('20261206_armazenamento.sql')); // pode ser corrida mais do que uma vez
  await db.exec(sql('20261215_capas_estudio.sql'));
  await db.exec(sql('20261215_capas_estudio.sql'));

  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, ${M1}), ($3, $4, ${M1}), ($5, $4, ${M1})`,
    [PROF, await funcao('professor'), ALUNA, await funcao('aluno'), COLEGA]);
});

describe('Armazenamento: o bucket', () => {
  it('é público para ler, com o limite de 50 MB e só os formatos do formulário', async () => {
    const b = await um(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = $1`, [BUCKET]);
    assert.equal(b.public, true);
    assert.equal(Number(b.file_size_limit), LIMITE_BYTES);
    assert.deepEqual([...b.allowed_mime_types].sort(), [...new Set(Object.values(MIME_POR_EXTENSAO))].sort());
  });
});

describe('Armazenamento: quem envia, vê e apaga', () => {
  it('cada pessoa envia para a sua pasta (com o nome que o browser gera)', async () => {
    assert.equal(await enviar(ALUNA, caminhoNovo(ALUNA, 'Cadeira Nova (2).GLB', 1)), true);
    assert.equal(await enviar(PROF, `${PROF}/1-logo.png`), true);
  });

  it('ninguém envia para a pasta de outra pessoa, para a raiz, para outro bucket ou sem sessão', async () => {
    assert.equal(await enviar(ALUNA, `${COLEGA}/1-robo.glb`), false);
    assert.equal(await enviar(ALUNA, '1-robo.glb'), false);
    assert.equal(await enviar(ALUNA, `${ALUNA}/1-robo.glb`, 'demo'), false);
    assert.equal(await enviar(null, `${ALUNA}/1-robo.glb`), false);
  });

  it('cada pessoa vê e apaga só o que está na sua pasta; ninguém substitui um ficheiro', async () => {
    const guardar = (uid, nome) => como(uid, `insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)`, [BUCKET, nome, uid]);
    await guardar(ALUNA, `${ALUNA}/2-cena.mp4`);
    await guardar(COLEGA, `${COLEGA}/2-robo.glb`);
    const vistos = async uid => (await como(uid, `select name from storage.objects where bucket_id = $1 order by name`, [BUCKET])).rows.map(r => r.name);
    assert.deepEqual(await vistos(ALUNA), [`${ALUNA}/2-cena.mp4`]);
    assert.deepEqual(await vistos(COLEGA), [`${COLEGA}/2-robo.glb`]);
    assert.deepEqual(await vistos(null), []);

    const apagar = (uid, nome) => tenta(uid, `delete from storage.objects where bucket_id = $1 and name = $2`, [BUCKET, nome]);
    assert.equal(await apagar(COLEGA, `${ALUNA}/2-cena.mp4`), false);
    assert.equal(await apagar(PROF, `${ALUNA}/2-cena.mp4`), false); // o professor apaga pelo servidor, com a regra de lib/ficheiros.js
    assert.equal(await tenta(ALUNA, `update storage.objects set name = $2 where name = $1`, [`${ALUNA}/2-cena.mp4`, `${ALUNA}/3-outra.mp4`]), false);
    assert.equal(await apagar(ALUNA, `${ALUNA}/2-cena.mp4`), true);
  });
});

describe('Descrição do trabalho', () => {
  const novo = async (status = 'pessoal') => (await como(ALUNA,
    `insert into media_items (titulo, url, tipo, status, descricao, id_autor, id_modulo)
     values ('Robô', 'https://exemplo/a.glb', 'modelo3d', $1, 'Primeira versão', $2, ${status === 'pessoal' ? 'null' : M1})
     returning id_media_items`, [status, ALUNA])).rows[0].id_media_items;
  const mudar = (uid, id, texto) => como(uid, `update media_items set descricao = $2 where id_media_items = $1`, [id, texto]);
  const descricao = async id => valor(`select descricao from media_items where id_media_items = $1`, [id]);

  it('num trabalho pessoal, o autor escreve e muda a descrição', async () => {
    const id = await novo();
    await mudar(ALUNA, id, 'Com textura pintada à mão');
    assert.equal(await descricao(id), 'Com textura pintada à mão');
  });

  it('num trabalho pendente, o autor não a muda (como o título), mas quem aprova corrige-a', async () => {
    const id = await novo('pendente');
    await assert.rejects(mudar(ALUNA, id, 'Outra coisa'), /retira-o primeiro/);
    await mudar(PROF, id, 'Corrigida pelo professor');
    assert.equal(await descricao(id), 'Corrigida pelo professor');
  });

  it('tem no máximo 1000 caracteres', async () => {
    const id = await novo();
    await assert.rejects(mudar(ALUNA, id, 'a'.repeat(1001)), /media_items_descricao_tamanho/);
    await mudar(ALUNA, id, 'a'.repeat(1000));
    assert.equal((await descricao(id)).length, 1000);
  });
});

describe('Capa e estúdio dos modelos 3D', () => {
  const novo = async (status = 'pessoal') => (await como(ALUNA,
    `insert into media_items (titulo, url, tipo, status, capa_url, estudio, id_autor, id_modulo)
     values ('Robô', 'https://exemplo/a.glb', 'modelo3d', $1, 'https://exemplo/capa.jpg', 'claro', $2, ${status === 'pessoal' ? 'null' : M1})
     returning id_media_items`, [status, ALUNA])).rows[0].id_media_items;
  const trocar = (uid, id, estudio) => como(uid,
    `update media_items set estudio = $2, capa_url = 'https://exemplo/capa2.jpg' where id_media_items = $1`, [id, estudio]);
  const capa = id => um(`select capa_url, estudio from media_items where id_media_items = $1`, [id]);

  it('guarda a capa e o estúdio ao submeter', async () => {
    assert.deepEqual(await capa(await novo()), { capa_url: 'https://exemplo/capa.jpg', estudio: 'claro' });
  });

  it('só aceita os estúdios que há', async () => {
    const id = await novo();
    await assert.rejects(trocar(ALUNA, id, 'praia'), /media_items_estudio_valido/);
    await trocar(ALUNA, id, 'betao');
    assert.equal((await capa(id)).estudio, 'betao');
  });

  it('num trabalho pendente, o autor não troca a capa; quem aprova pode', async () => {
    const id = await novo('pendente');
    await assert.rejects(trocar(ALUNA, id, 'betao'), /retira-o primeiro/);
    await trocar(PROF, id, 'betao');
    assert.deepEqual(await capa(id), { capa_url: 'https://exemplo/capa2.jpg', estudio: 'betao' });
  });
});

describe('Ficheiros: nomes e caminhos', () => {
  it('o nome fica sem acentos, espaços nem símbolos, e a extensão em minúsculas', () => {
    assert.equal(nomeSeguro('Cadeira Nova (2).GLB'), 'cadeira-nova-2.glb');
    assert.equal(nomeSeguro('Animação – versão final.mp4'), 'animacao-versao-final.mp4');
    assert.equal(nomeSeguro('../../segredo.png'), 'segredo.png');
    assert.equal(nomeSeguro('★★★.jpg'), 'ficheiro.jpg');
    assert.equal(nomeSeguro(`${'x'.repeat(200)}.glb`).length, 84);
  });

  it('um ficheiro novo vai para a pasta da pessoa, com a data e uma parte aleatória', () => {
    assert.equal(caminhoNovo(ALUNA, 'Robô.glb', 1700000000000, 'abc'), `${ALUNA}/1700000000000-abc-robo.glb`);
    assert.match(caminhoNovo(ALUNA, 'Robô.glb', 1700000000000), new RegExp(`^${ALUNA}/1700000000000-[0-9a-f]{16}-robo\\.glb$`));
    const nomes = new Set(Array.from({ length: 200 }, () => caminhoNovo(ALUNA, 'a.png', 1)));
    assert.equal(nomes.size, 200, 'o mesmo ficheiro à mesma hora tem sempre outro endereço');
  });

  it('um nome com a parte aleatória lê-se como os antigos', () => {
    for (const caminho of [caminhoNovo(ALUNA, 'Cadeira Nova.glb'), `${ALUNA}/1700000000000-robo.glb`]) {
      const url = `https://x.supabase.co/storage/v1/object/public/${BUCKET}/${caminho}`;
      assert.equal(caminhoNoStorage(url, 'https://x.supabase.co'), caminho);
      assert.equal(donoDoCaminho(caminho), ALUNA);
      assert.equal(chaveDoUrl(url), caminho.split('/')[1]);
      assert.equal(padraoDoFicheiro(chaveDoUrl(url)), `%/${caminho.split('/')[1]}`);
      assert.equal(mimeDoFicheiro(caminho), 'model/gltf-binary');
    }
  });

  it('o tipo de cada formato aceite; os outros não têm', () => {
    assert.equal(mimeDoFicheiro('modelo.GLB'), 'model/gltf-binary');
    assert.equal(mimeDoFicheiro('cena.mov'), 'video/quicktime');
    assert.equal(mimeDoFicheiro('pagina.html'), null);
    assert.equal(mimeDoFicheiro('sem-extensao'), null);
  });

  it('o caminho só sai de endereços nossos, do bucket certo e com a forma <pessoa>/<ficheiro>', () => {
    const url = `${BASE}/storage/v1/object/public/ficheiros/${ALUNA}/1-robo.glb`;
    assert.equal(caminhoNoStorage(url, BASE), `${ALUNA}/1-robo.glb`);
    assert.equal(caminhoNoStorage(`${url}?v=2#x`, `${BASE}/`), `${ALUNA}/1-robo.glb`);
    assert.equal(caminhoNoStorage(`${BASE}/storage/v1/object/public/demo/capas/a.png`, BASE), null);
    assert.equal(caminhoNoStorage(`https://outro.supabase.co/storage/v1/object/public/ficheiros/${ALUNA}/1-robo.glb`, BASE), null);
    assert.equal(caminhoNoStorage(`${BASE}/storage/v1/object/public/ficheiros/${ALUNA}/pasta/1-robo.glb`, BASE), null);
    assert.equal(caminhoNoStorage(`${BASE}/storage/v1/object/public/ficheiros/nao-e-uuid/1-robo.glb`, BASE), null);
    assert.equal(caminhoNoStorage(`${BASE}/storage/v1/object/public/ficheiros/${ALUNA}/..`, BASE), null);
    assert.equal(caminhoNoStorage('https://cdn.jsdelivr.net/gh/x/y.glb', BASE), null);
    assert.equal(caminhoNoStorage(null, BASE), null);
  });
});

describe('Ficheiros: quem apaga e as mensagens de erro', () => {
  const nunca = async () => { throw new Error('não devia ser preciso perguntar'); };

  it('quem enviou o ficheiro apaga-o, mesmo sem trabalho (um envio que ficou a meio)', async () => {
    assert.equal(await podeApagarFicheiro({ idUtilizador: ALUNA, dono: ALUNA, souSuperadmin: nunca, conteudos: nunca, possoGerir: nunca }), true);
  });

  it('o ficheiro de outra pessoa segue a regra do conteúdo', async () => {
    const regra = (uid, linhas, gere = false) => podeApagarFicheiro({
      idUtilizador: uid, dono: ALUNA,
      souSuperadmin: async () => false, conteudos: async () => linhas, possoGerir: async () => gere,
    });
    assert.equal(await regra(COLEGA, []), false);
    assert.equal(await regra(COLEGA, [{ id_autor: ALUNA }]), false);
    assert.equal(await regra(PROF, [{ id_autor: ALUNA }], true), true);
    assert.equal(await regra(null, [{ id_autor: ALUNA }], true), false);
  });

  it('os erros do Supabase Storage ficam em português', () => {
    assert.match(mensagemDoEnvio(400, '{"statusCode":"404","error":"Bucket not found","message":"Bucket not found"}'), /ainda não está preparado/);
    assert.match(mensagemDoEnvio(400, '{"statusCode":"413","error":"Payload too large","message":"The object exceeded the maximum allowed size"}'), /limite de 50 MB/);
    assert.match(mensagemDoEnvio(400, '{"statusCode":"415","error":"invalid_mime_type","message":"mime type text/html is not supported"}'), /formato não é aceite/);
    assert.match(mensagemDoEnvio(400, '{"statusCode":"403","error":"Unauthorized","message":"new row violates row-level security policy"}'), /Entra outra vez/);
    assert.match(mensagemDoEnvio(409, '{"statusCode":"409","error":"Duplicate","message":"The resource already exists"}'), /Já existe/);
    assert.match(mensagemDoEnvio(0), /ligação falhou/);
    assert.match(mensagemDoEnvio(500, 'isto não é JSON'), /Tenta de novo/);
  });
});
