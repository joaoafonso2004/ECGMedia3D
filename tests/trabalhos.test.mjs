/**
 * Testes de "Os meus trabalhos" no painel: o autor não muda um trabalho
 * pendente nem aprovado (migração 20261129_trabalhos_autor.sql) e as
 * funções da página (src/lib/trabalhos.js).
 *
 *   npm test
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbiente, ajudantes, sql, u } from './ambiente.mjs';
import { tradutor } from './mensagens.mjs';
import {
  trabalhosDaEntidade, contarPorEstado, ordenar, acoesDoTrabalho, estadoAoEnviar, tipoDoFicheiro, ACEITES,
  aceites, erroDoFicheiro as erroTraduzido, LIMITE_MB, textoCorrigido, MAX_TITULO, MAX_DESCRICAO,
} from '../src/lib/trabalhos.js';

const erroDoFicheiro = (ficheiro, idioma) => erroTraduzido(ficheiro, tradutor('painel.ficheiro', idioma));

const ADMIN = u(1), PROF = u(2), ALUNA = u(3), COLEGA = u(4);
const ESCOLA = 1, P1 = 1, M1 = 1;

let como, tenta, um, valor;

const novo = async (titulo, status = 'pessoal') => (await como(ALUNA,
  `insert into media_items (titulo, url, tipo, status, id_autor, id_modulo)
   values ($1, 'https://ficheiros.exemplo/a.glb', 'modelo3d', $2, $3, ${status === 'pessoal' ? 'null' : M1})
   returning id_media_items`, [titulo, status, ALUNA])).rows[0].id_media_items;
const estado = id => um(`select titulo, url, status from media_items where id_media_items = $1`, [id]);
const mudarTitulo = (uid, id, titulo) => como(uid, `update media_items set titulo = $2 where id_media_items = $1`, [id, titulo]);

before(async () => {
  const db = await criarAmbiente();
  ({ como, tenta, um, valor } = ajudantes(db));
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
  await db.exec(sql('20261129_trabalhos_autor.sql')); // pode ser corrida mais do que uma vez

  const funcao = slug => valor(
    `select f.id_funcao from funcoes f join tipos_entidade t using (id_tipo) where t.slug = 'escola' and f.slug = $1`, [slug]);
  await como(ADMIN, `insert into atribuicoes (id_utilizador, id_funcao, id_modulo) values
    ($1, $2, ${M1}), ($3, $4, ${M1}), ($5, $4, ${M1})`,
    [PROF, await funcao('professor'), ALUNA, await funcao('aluno'), COLEGA]);
});

describe('Os meus trabalhos: o que o autor pode mudar', () => {
  it('um trabalho pessoal edita-se à vontade e envia-se para aprovação', async () => {
    const id = await novo('Rascunho');
    await mudarTitulo(ALUNA, id, 'Robô');
    await como(ALUNA, `update media_items set status = 'pendente', id_modulo = ${M1} where id_media_items = $1`, [id]);
    assert.deepEqual(await estado(id), { titulo: 'Robô', url: 'https://ficheiros.exemplo/a.glb', status: 'pendente' });
  });

  it('pendente: o autor não troca o título nem o ficheiro, mas pode cancelar o envio', async () => {
    const id = await novo('Pendente', 'pendente');
    await assert.rejects(mudarTitulo(ALUNA, id, 'Outro'), /retira-o primeiro/);
    await assert.rejects(
      como(ALUNA, `update media_items set url = 'https://outro.exemplo/b.glb' where id_media_items = $1`, [id]),
      /retira-o primeiro/);
    await como(ALUNA, `update media_items set status = 'pessoal' where id_media_items = $1`, [id]);
    await mudarTitulo(ALUNA, id, 'Corrigido');
    assert.deepEqual(await estado(id), { titulo: 'Corrigido', url: 'https://ficheiros.exemplo/a.glb', status: 'pessoal' });
  });

  it('aprovado: o autor não o muda (continuava público sem ninguém ver), mas pode retirá-lo', async () => {
    const id = await novo('Aprovado', 'pendente');
    await como(PROF, `update media_items set status = 'aprovado' where id_media_items = $1`, [id]);
    await assert.rejects(
      como(ALUNA, `update media_items set url = 'https://outro.exemplo/b.glb', tipo = 'imagem_externa' where id_media_items = $1`, [id]),
      /retira-o primeiro/);
    assert.equal((await estado(id)).url, 'https://ficheiros.exemplo/a.glb');

    await como(ALUNA, `update media_items set status = 'pessoal' where id_media_items = $1`, [id]);
    assert.equal((await estado(id)).status, 'pessoal');
  });

  it('quem aprova no módulo pode corrigir o título de um trabalho aprovado', async () => {
    const id = await novo('Com gralha', 'pendente');
    await como(PROF, `update media_items set status = 'aprovado' where id_media_items = $1`, [id]);
    await mudarTitulo(PROF, id, 'Sem gralha');
    assert.equal((await estado(id)).titulo, 'Sem gralha');
  });

  it('pendente: quem aprova corrige o título antes de decidir, e o pedido continua pendente', async () => {
    const id = await novo('Robo com gralha', 'pendente');
    await mudarTitulo(PROF, id, 'Robô');
    assert.deepEqual(await um(`select titulo, status, decidido_em, decidido_por from media_items where id_media_items = $1`, [id]),
      { titulo: 'Robô', status: 'pendente', decidido_em: null, decidido_por: null });
    assert.equal(await tenta(COLEGA, `update media_items set titulo = 'Outro' where id_media_items = $1`, [id]), false,
      'quem não aprova no módulo não corrige');
  });

  it('rejeitado: o autor corrige e envia de novo', async () => {
    const id = await novo('Iluminação', 'pendente');
    await como(PROF, `update media_items set status = 'rejeitado', motivo_rejeicao = 'Falta a textura.' where id_media_items = $1`, [id]);
    await como(ALUNA, `update media_items set titulo = 'Iluminação v2', url = 'https://ficheiros.exemplo/v2.glb' where id_media_items = $1`, [id]);
    await como(ALUNA, `update media_items set status = 'pendente' where id_media_items = $1`, [id]);
    assert.deepEqual(await estado(id), { titulo: 'Iluminação v2', url: 'https://ficheiros.exemplo/v2.glb', status: 'pendente' });
  });

  it('quem aprova no módulo publica o seu trabalho logo, sem pedir aprovação a ninguém', async () => {
    const inserir = (uid, titulo, status, idModulo) => como(uid,
      `insert into media_items (titulo, url, tipo, status, id_autor, id_modulo)
       values ($1, 'https://ficheiros.exemplo/p.glb', 'modelo3d', $2, $3, ${idModulo}) returning id_media_items`,
      [titulo, status, uid]).then(r => r.rows[0].id_media_items);

    const novo = await inserir(PROF, 'Exemplo do professor', 'aprovado', M1);
    assert.equal((await estado(novo)).status, 'aprovado');

    // Um pessoal também se publica de uma vez, e fica registado quem o publicou
    const pessoal = await inserir(PROF, 'Rascunho do professor', 'pessoal', 'null');
    await como(PROF, `update media_items set status = 'aprovado', id_modulo = ${M1} where id_media_items = $1`, [pessoal]);
    assert.deepEqual(await um(`select status, decidido_por from media_items where id_media_items = $1`, [pessoal]),
      { status: 'aprovado', decidido_por: PROF });

    assert.equal(await valor(`select count(*)::int from notificacoes where id_media_items in ($1, $2)`, [novo, pessoal]), 0,
      'ninguém recebe um pedido de aprovação');
  });

  it('quem só submete não publica o seu trabalho sem aprovação', async () => {
    assert.equal(await tenta(ALUNA, `insert into media_items (titulo, url, tipo, status, id_autor, id_modulo)
      values ('Atalho', 'https://ficheiros.exemplo/x.glb', 'modelo3d', 'aprovado', $1, ${M1})`, [ALUNA]), false);
    const id = await novo('Também não por aqui');
    assert.equal(await tenta(ALUNA, `update media_items set status = 'aprovado', id_modulo = ${M1} where id_media_items = $1`, [id]), false);
    assert.equal((await estado(id)).status, 'pessoal');
  });

  it('o autor apaga o seu; um colega não mexe nem apaga', async () => {
    const id = await novo('Para apagar');
    assert.equal(await tenta(COLEGA, `update media_items set titulo = 'Meu' where id_media_items = $1`, [id]), false);
    assert.equal(await tenta(COLEGA, `delete from media_items where id_media_items = $1`, [id]), false);
    assert.equal(await tenta(ALUNA, `delete from media_items where id_media_items = $1`, [id]), true);
  });
});

describe('Os meus trabalhos: a página', () => {
  const itens = [
    { id: 1, status: 'pessoal',   id_modulo: null, titulo: 'Bravo',   created_at: '2026-11-10' },
    { id: 2, status: 'pendente',  id_modulo: 1,    titulo: 'alfa',    created_at: '2026-11-20' },
    { id: 3, status: 'aprovado',  id_modulo: 9,    titulo: 'Charlie', created_at: '2026-11-15' },
    { id: 4, status: null,        id_modulo: 1,    titulo: 'Oficial', created_at: '2026-11-01' },
    { id: 5, status: 'rejeitado', id_modulo: '2',  titulo: 'Delta',   created_at: '2026-11-05' },
  ];

  it('mostra os trabalhos dos módulos da entidade e os pessoais, sem o conteúdo oficial', () => {
    assert.deepEqual(trabalhosDaEntidade(itens, [1, 2]).map(i => i.id), [1, 2, 5]);
    assert.deepEqual(trabalhosDaEntidade(itens, []).map(i => i.id), [1]);
  });

  it('conta por estado', () => {
    assert.deepEqual(contarPorEstado(trabalhosDaEntidade(itens, [1, 2, 9])),
      { pessoal: 1, pendente: 1, aprovado: 1, rejeitado: 1, todos: 4 });
  });

  it('ordena por data ou pelo título', () => {
    assert.deepEqual(ordenar(itens).map(i => i.id), [2, 3, 1, 5, 4]);
    assert.deepEqual(ordenar(itens, 'antigos').map(i => i.id), [4, 5, 1, 3, 2]);
    assert.deepEqual(ordenar(itens, 'titulo').map(i => i.id), [2, 1, 3, 5, 4]);
    assert.equal(itens[0].id, 1, 'não mexe na lista original');
  });

  it('as ações seguem o estado (B02)', () => {
    assert.deepEqual(acoesDoTrabalho({ status: 'pessoal' }, { podeSubmeter: true }), ['enviar', 'editar', 'apagar']);
    assert.deepEqual(acoesDoTrabalho({ status: 'pessoal' }), ['editar', 'apagar'], 'sem módulo onde submeter, não envia');
    assert.deepEqual(acoesDoTrabalho({ status: 'rejeitado' }, { podeSubmeter: true }), ['enviar', 'editar', 'apagar']);
    assert.deepEqual(acoesDoTrabalho({ status: 'pendente' }, { podeSubmeter: true }), ['cancelar']);
    assert.deepEqual(acoesDoTrabalho({ status: 'aprovado' }, { podeSubmeter: true }), ['retirar']);
    assert.deepEqual(acoesDoTrabalho({ status: null }), []);
  });

  it('enviar para um módulo onde a pessoa aprova publica logo; nos outros, fica pendente', () => {
    assert.equal(estadoAoEnviar(1, [1, 2]), 'aprovado');
    assert.equal(estadoAoEnviar('2', [1, 2]), 'aprovado', 'o módulo escolhido no formulário vem em texto');
    assert.equal(estadoAoEnviar(3, [1, 2]), 'pendente');
    assert.equal(estadoAoEnviar(1), 'pendente');
  });

  it('o tipo vem da extensão do ficheiro', () => {
    assert.equal(tipoDoFicheiro('Robô Final.GLB'), 'modelo3d');
    assert.equal(tipoDoFicheiro('capa.jpeg'), 'imagem_externa');
    assert.equal(tipoDoFicheiro('demo.mov'), 'video_externo');
    assert.equal(tipoDoFicheiro('notas.pdf'), null);
    assert.equal(tipoDoFicheiro(''), null);
    assert.match(ACEITES, /\.glb,.*\.png,.*\.mp4/);
    assert.equal(aceites('modelo3d'), '.glb', 'com o tipo escolhido, o campo só aceita esse tipo');
    assert.equal(aceites('video_externo'), '.mp4,.webm,.mov');
  });

  it('o ficheiro é recusado antes de ser enviado (B03)', () => {
    const MB = 1024 * 1024;
    assert.equal(erroDoFicheiro(null), '', 'sem ficheiro não há erro');
    assert.equal(erroDoFicheiro({ name: 'personagem.glb', size: 18 * MB }), '');
    assert.equal(erroDoFicheiro({ name: 'no-limite.glb', size: LIMITE_MB * MB }), '', 'os 50 MB certos ainda passam');
    assert.equal(LIMITE_MB, 50);
    assert.equal(erroDoFicheiro({ name: 'modelo_final.glb', size: 84 * MB }),
      'Ficheiro acima do limite de 50 MB. Reduz o modelo e tenta de novo.');
    assert.match(erroDoFicheiro({ name: 'aula.mp4', size: 51 * MB }), /Reduz o vídeo/);
    assert.match(erroDoFicheiro({ name: 'capa.png', size: 60 * MB }), /Reduz a imagem/);
    assert.match(erroDoFicheiro({ name: 'notas.pdf', size: MB }), /não é aceite/, 'o formato vem antes do tamanho');
    assert.equal(erroDoFicheiro({ name: 'vazio.glb', size: 0 }), 'O ficheiro está vazio.');
    assert.equal(erroDoFicheiro({ name: 'capa.png', size: 60 * MB }, 'en'), 'The file is over the 50 MB limit. Make the image smaller and try again.');
  });
});

describe('Aprovações: corrigir o texto (textoCorrigido)', () => {
  const item = { titulo: 'Robo', descricao: 'Um robô.' };

  it('devolve só o que mudou, já aparado', () => {
    assert.deepEqual(textoCorrigido(item, { titulo: '  Robô ', descricao: 'Um robô.' }), { titulo: 'Robô' });
    assert.deepEqual(textoCorrigido(item, { titulo: 'Robo', descricao: ' Um robô animado. ' }), { descricao: 'Um robô animado.' });
  });

  it('sem mudanças, não há nada para guardar', () => {
    assert.deepEqual(textoCorrigido(item, { titulo: 'Robo ', descricao: 'Um robô.' }), {});
    assert.deepEqual(textoCorrigido({ titulo: 'A', descricao: null }, { titulo: 'A', descricao: '  ' }), {});
  });

  it('apagar a descrição guarda-a vazia (null)', () => {
    assert.deepEqual(textoCorrigido(item, { titulo: 'Robo', descricao: '' }), { descricao: null });
  });

  it('o título não pode ficar vazio', () => {
    assert.deepEqual(textoCorrigido(item, { titulo: '   ', descricao: 'x' }), { erro: 'tituloEmFalta' });
  });

  it('respeita os limites do formulário de submissão', () => {
    const r = textoCorrigido(item, { titulo: 'a'.repeat(MAX_TITULO + 10), descricao: 'b'.repeat(MAX_DESCRICAO + 10) });
    assert.equal(r.titulo.length, MAX_TITULO);
    assert.equal(r.descricao.length, MAX_DESCRICAO);
  });
});
