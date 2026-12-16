/**
 * Testes de src/lib/estrutura.js: onde cada pessoa gere programas, módulos
 * e membros (as mesmas regras de tem_permissao e pode_atribuir), a lista de
 * membros e as validações dos formulários.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  podeNaEntidade, programasOndePode, alvosParaFuncao, funcoesQuePodeDar, podeTirar,
  membrosDaEntidade, filtrarMembros, erroPrograma, erroModulo, erroProjeto, numeroOuNulo,
  paraSlug, erroEntidade, tipoOficial, lerPedidoDeMembro,
} from '../src/lib/estrutura.js';
import { tradutor } from './mensagens.mjs';

// As mensagens em português, como nas páginas
const validar = tradutor('painel.validar');
const api = tradutor('painel.membros.api');

// A escola: o curso 10 (módulos 100 e 101) e o curso 20 (módulo 200)
const entidade = { id_entidade: 1, nome: 'IPVC' };
const programas = [{ id_programa: 10, nome: 'ECGM' }, { id_programa: 20, nome: 'EI' }];
const modulos = [
  { id_modulo: 100, id_programa: 10, nome: 'Modelação 3D' },
  { id_modulo: 101, id_programa: 10, nome: 'Animação' },
  { id_modulo: 200, id_programa: 20, nome: 'Redes' },
];
const ctx = { entidade, programas, modulos };

const diretor = { id_funcao: 1, slug: 'diretor', ambito: 'entidade', nivel: 40, permissoes: ['gerir_programas', 'gerir_modulos', 'gerir_membros', 'gerir_entidade'] };
const coordenador = { id_funcao: 2, slug: 'coordenador', ambito: 'programa', nivel: 30, permissoes: ['gerir_modulos', 'gerir_membros'] };
const professor = { id_funcao: 3, slug: 'professor', ambito: 'modulo', nivel: 20, permissoes: ['gerir_modulos', 'gerir_membros', 'aprovar_trabalhos'] };
const aluno = { id_funcao: 4, slug: 'aluno', ambito: 'modulo', nivel: 10, permissoes: ['submeter_trabalhos'] };
const funcoes = [diretor, coordenador, professor, aluno];

const papelDe = (...atribuicoes) => ({ atribuicoes: atribuicoes.map(([funcao, alvo]) => ({ ...alvo, id_funcao: funcao.id_funcao, funcao })) });
const papelDiretor = papelDe([diretor, { id_entidade: 1 }]);
const papelCoordenador = papelDe([coordenador, { id_programa: 10 }]);
const papelProfessor = papelDe([professor, { id_modulo: 100 }]);

describe('Onde gere a estrutura', () => {
  it('uma função da entidade vale para todos os programas', () => {
    assert.ok(podeNaEntidade('gerir_programas', papelDiretor));
    assert.deepEqual(programasOndePode('gerir_modulos', papelDiretor, programas), [10, 20]);
  });

  it('uma função de programa só vale para esse programa', () => {
    assert.ok(!podeNaEntidade('gerir_modulos', papelCoordenador));
    assert.deepEqual(programasOndePode('gerir_modulos', papelCoordenador, programas), [10]);
  });

  it('uma função de módulo não cria módulos no programa', () => {
    assert.deepEqual(programasOndePode('gerir_modulos', papelProfessor, programas), []);
  });

  it('o superadmin pode em todo o lado', () => {
    assert.ok(podeNaEntidade('gerir_entidade', { atribuicoes: [] }, true));
    assert.deepEqual(programasOndePode('gerir_modulos', { atribuicoes: [] }, programas, true), [10, 20]);
  });
});

describe('Dar e tirar funções (pode_atribuir)', () => {
  it('só se dão funções de nível mais baixo do que a nossa', () => {
    assert.deepEqual(funcoesQuePodeDar(funcoes, papelDiretor, ctx).map(f => f.slug), ['coordenador', 'professor', 'aluno']);
    assert.deepEqual(funcoesQuePodeDar(funcoes, papelCoordenador, ctx).map(f => f.slug), ['professor', 'aluno']);
    assert.deepEqual(funcoesQuePodeDar(funcoes, papelProfessor, ctx).map(f => f.slug), ['aluno']);
  });

  it('e só dentro do nosso âmbito', () => {
    assert.deepEqual(alvosParaFuncao(aluno, papelProfessor, ctx).map(a => a.id_modulo), [100]);
    assert.deepEqual(alvosParaFuncao(aluno, papelCoordenador, ctx).map(a => a.id_modulo), [100, 101]);
    assert.deepEqual(alvosParaFuncao(aluno, papelDiretor, ctx).map(a => a.id_modulo), [100, 101, 200]);
    assert.deepEqual(alvosParaFuncao(coordenador, papelDiretor, ctx).map(a => a.id_programa), [10, 20]);
  });

  it('sem gerir_membros não se dá nada', () => {
    const papel = papelDe([{ ...professor, permissoes: ['aprovar_trabalhos'] }, { id_modulo: 100 }]);
    assert.deepEqual(funcoesQuePodeDar(funcoes, papel, ctx), []);
  });

  it('tirar segue a mesma regra', () => {
    assert.ok(podeTirar({ id_modulo: 100 }, aluno, papelProfessor, ctx));
    assert.ok(!podeTirar({ id_modulo: 101 }, aluno, papelProfessor, ctx));
    assert.ok(!podeTirar({ id_modulo: 100 }, professor, papelProfessor, ctx));
    assert.ok(podeTirar({ id_programa: 20 }, coordenador, { atribuicoes: [] }, ctx, true));
  });
});

describe('A lista de membros', () => {
  const lista = membrosDaEntidade({
    membros: [
      { id_utilizador: 'a', identificador: '29899' },
      { id_utilizador: 'b', identificador: null },
    ],
    utilizadores: [
      { id_utilizadores: 'a', nome: 'João Afonso', email: 'joao@exemplo.pt' },
      { id_utilizadores: 'b', nome: 'Ana Ávila', email: 'ana@exemplo.pt' },
    ],
    atribuicoes: [
      { id_atribuicao: 1, id_utilizador: 'a', id_funcao: 4, id_modulo: 100 },
      { id_atribuicao: 2, id_utilizador: 'b', id_funcao: 3, id_modulo: 101 },
      { id_atribuicao: 3, id_utilizador: 'b', id_funcao: 4, id_modulo: 200 },
    ],
    funcoes, entidade, programas, modulos,
  });

  it('por ordem do nome, com as funções e onde valem', () => {
    assert.deepEqual(lista.map(m => m.nome), ['Ana Ávila', 'João Afonso']);
    assert.deepEqual(lista[0].atribuicoes.map(a => [a.funcao.slug, a.onde]), [['professor', 'Animação'], ['aluno', 'Redes']]);
    assert.equal(lista[1].identificador, '29899');
  });

  it('procura por nome, email ou número, sem acentos', () => {
    assert.deepEqual(filtrarMembros(lista, { texto: 'avila' }).map(m => m.id), ['b']);
    assert.deepEqual(filtrarMembros(lista, { texto: '2989' }).map(m => m.id), ['a']);
    assert.deepEqual(filtrarMembros(lista, { texto: 'JOAO@' }).map(m => m.id), ['a']);
  });

  it('filtra por função e por módulo', () => {
    assert.deepEqual(filtrarMembros(lista, { idFuncao: 3 }).map(m => m.id), ['b']);
    assert.deepEqual(filtrarMembros(lista, { idModulo: 100, modulos }).map(m => m.id), ['a']);
  });
});

describe('Formulários', () => {
  it('programa', () => {
    assert.equal(erroPrograma({ nome: '  ' }, validar), 'Escreve o nome.');
    assert.equal(erroPrograma({ nome: 'ECGM' }, validar), null);
  });

  it('módulo', () => {
    assert.equal(erroModulo({ nome: 'Animação', id_programa: '' }, validar), 'Escolhe onde fica.');
    assert.match(erroModulo({ nome: 'Animação', id_programa: 10, ano: '0' }, validar), /1 a 99/);
    assert.match(erroModulo({ nome: 'Animação', id_programa: 10, semestre: '1.5' }, validar), /1 a 99/);
    assert.equal(erroModulo({ nome: 'Animação', id_programa: 10, ano: '2', semestre: '' }, validar), null);
  });

  it('projeto', () => {
    assert.equal(erroProjeto({ titulo: 'Robô', id_modulo: 100, projeto_url: 'site.pt' }, validar), 'O link tem de começar por http:// ou https://.');
    assert.equal(erroProjeto({ titulo: 'Robô', id_modulo: 100, projeto_url: 'https://site.pt' }, validar), null);
  });

  it('agrupamento vazio fica null', () => {
    assert.equal(numeroOuNulo(''), null);
    assert.equal(numeroOuNulo('3'), 3);
  });
});

describe('Entidade', () => {
  it('o endereço sai do nome, sem acentos nem espaços', () => {
    assert.equal(paraSlug('Escola Superior de Ciências'), 'escola-superior-de-ciencias');
    assert.equal(paraSlug('  --IPVC 2026--  '), 'ipvc-2026');
  });

  it('nome, endereço e tipo obrigatórios', () => {
    assert.equal(erroEntidade({ nome: ' ', slug: 'x', tipo: 'escola' }, validar), 'Escreve o nome.');
    assert.match(erroEntidade({ nome: 'IPVC', slug: '!!!', tipo: 'escola' }, validar), /endereço/);
    assert.equal(erroEntidade({ nome: 'IPVC', slug: 'ipvc', tipo: '' }, validar), 'Escolhe o tipo de entidade.');
    assert.equal(erroEntidade({ nome: 'IPVC', slug: 'ipvc', tipo: 'escola' }, validar), null);
  });

  it('não pode ficar com o endereço de uma página do site', () => {
    for (const s of ['painel', 'admin', 'Pesquisa', 'api', 'entrar']) {
      assert.match(erroEntidade({ nome: 'X', slug: s, tipo: 'escola' }, validar), /já é uma página do site/, s);
    }
  });
});

describe('Ficheiros oficiais', () => {
  it('o tipo vem da extensão', () => {
    assert.equal(tipoOficial('robo.GLB'), 'modelo3d');
    assert.equal(tipoOficial('capa.jpg'), 'imagem');
    assert.equal(tipoOficial('fundo.webm'), 'video');
    assert.equal(tipoOficial('notas.pdf'), null);
  });
});

describe('Pedido de juntar um membro', () => {
  const base = { email: ' Ana@IPVC.pt ', id_funcao: '4', id_modulo: '100' };

  it('arruma o email e os números', () => {
    const r = lerPedidoDeMembro({ ...base, nome: ' Ana ', identificador: ' 123 ' }, api);
    assert.equal(r.erro, undefined);
    assert.equal(r.email, 'ana@ipvc.pt');
    assert.equal(r.nome, 'Ana');
    assert.equal(r.identificador, '123');
    assert.deepEqual(r.alvo, { id_entidade: null, id_programa: null, id_modulo: 100 });
    assert.equal(r.id_funcao, 4);
  });

  it('recusa email inválido e função em falta', () => {
    assert.match(lerPedidoDeMembro({ ...base, email: 'ana' }, api).erro, /email/);
    assert.match(lerPedidoDeMembro({ ...base, id_funcao: '' }, api).erro, /função/);
  });

  it('a função vale num sítio só', () => {
    assert.match(lerPedidoDeMembro({ ...base, id_modulo: '' }, api).erro, /onde vale/);
    assert.match(lerPedidoDeMembro({ ...base, id_programa: '10' }, api).erro, /onde vale/);
  });

  it('a palavra-passe, se vier, tem pelo menos 8 caracteres', () => {
    assert.match(lerPedidoDeMembro({ ...base, password: '1234' }, api).erro, /8 caracteres/);
    assert.equal(lerPedidoDeMembro({ ...base, password: '12345678' }, api).password, '12345678');
  });
});
