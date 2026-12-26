/**
 * Testes do painel único (src/lib/painel.js): de que entidades é a pessoa
 * e o que o menu lhe mostra em cada uma.
 *
 *   npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { entidadeDe, idsDasEntidades, papelNaEntidade, ondeVale, escolherEntidade, chaveDaPagina, tituloDaPagina } from '../src/lib/painel.js';
import { CHAVES_PERMISSOES } from '../src/lib/permissoes.js';

// Duas entidades: a escola (1) com o curso 10 = {módulos 100, 101}; o hospital (2) com o departamento 20 = {200}
const programas = [
  { id_programa: 10, id_entidade: 1, nome: 'ECGM' },
  { id_programa: 20, id_entidade: 2, nome: 'Saúde Comunitária' },
];
const modulos = [
  { id_modulo: 100, id_programa: 10, nome: 'Modelação 3D' },
  { id_modulo: 101, id_programa: 10, nome: 'Animação' },
  { id_modulo: 200, id_programa: 20, nome: 'Nutrição' },
];
const funcoes = [
  { id_funcao: 1, slug: 'professor', nivel: 20, permissoes: ['aprovar_trabalhos', 'gerir_projetos'] },
  { id_funcao: 2, slug: 'aluno', nivel: 10, permissoes: ['submeter_trabalhos', 'usar_criador_video'] },
  { id_funcao: 3, slug: 'profissional', nivel: 10, permissoes: ['submeter_trabalhos'] },
  { id_funcao: 4, slug: 'coordenador', nivel: 30, permissoes: ['gerir_programas', 'gerir_membros'] },
];
const contexto = { programas, modulos };

describe('Painel único', () => {
  it('uma função num módulo ou num programa conta para a entidade deles', () => {
    assert.equal(entidadeDe({ id_modulo: 101 }, contexto), 1);
    assert.equal(entidadeDe({ id_programa: 20 }, contexto), 2);
    assert.equal(entidadeDe({ id_entidade: 2 }, contexto), 2);
    assert.equal(entidadeDe({ id_modulo: 999 }, contexto), null);
  });

  it('junta as entidades das funções e as de membro, sem repetir', () => {
    const ids = idsDasEntidades({
      atribuicoes: [{ id_modulo: 100 }, { id_modulo: 101 }, { id_programa: 20 }],
      membros: [{ id_entidade: 1 }, { id_entidade: 3 }],
      ...contexto,
    });
    assert.deepEqual(ids.sort(), [1, 2, 3]);
  });

  it('as permissões numa entidade são a soma das funções lá, e só lá', () => {
    const atribuicoes = [
      { id_funcao: 1, id_modulo: 100 },  // professor na escola
      { id_funcao: 2, id_modulo: 101 },  // aluno na escola
      { id_funcao: 3, id_modulo: 200 },  // profissional no hospital
    ];
    const escola = papelNaEntidade({ idEntidade: 1, atribuicoes, funcoes, ...contexto });
    assert.deepEqual(escola.permissoes,
      CHAVES_PERMISSOES.filter(p => ['aprovar_trabalhos', 'gerir_projetos', 'submeter_trabalhos', 'usar_criador_video'].includes(p)));
    assert.deepEqual(escola.atribuicoes.map(a => a.funcao.slug), ['professor', 'aluno'], 'da mais alta para a mais baixa');

    const hospital = papelNaEntidade({ idEntidade: 2, atribuicoes, funcoes, ...contexto });
    assert.deepEqual(hospital.permissoes, ['submeter_trabalhos']);

    const outra = papelNaEntidade({ idEntidade: 3, atribuicoes, funcoes, ...contexto });
    assert.deepEqual(outra.permissoes, []);
  });

  it('o superadmin pode tudo, e "ver como" mostra só o que a função pode', () => {
    const tudo = papelNaEntidade({ idEntidade: 2, atribuicoes: [], funcoes, ...contexto, superadmin: true });
    assert.deepEqual(tudo.permissoes, CHAVES_PERMISSOES);
    const comoAluno = papelNaEntidade({ idEntidade: 1, atribuicoes: [], funcoes, ...contexto, superadmin: true, verComo: funcoes[1] });
    assert.deepEqual(comoAluno.permissoes, ['submeter_trabalhos', 'usar_criador_video']);
    // Quem não é superadmin não consegue "ver como" outra função
    const naoSuper = papelNaEntidade({ idEntidade: 1, atribuicoes: [], funcoes, ...contexto, verComo: funcoes[3] });
    assert.deepEqual(naoSuper.permissoes, []);
  });

  it('diz onde vale cada função e escolhe a entidade a abrir', () => {
    const entidade = { id_entidade: 1, nome: 'IPVC', slug: 'ipvc' };
    assert.equal(ondeVale({ id_modulo: 100 }, { ...contexto, entidade }), 'Modelação 3D');
    assert.equal(ondeVale({ id_programa: 10 }, { ...contexto, entidade }), 'ECGM');
    assert.equal(ondeVale({ id_entidade: 1 }, { ...contexto, entidade }), 'IPVC');

    const entidades = [entidade, { id_entidade: 2, nome: 'Hospital', slug: 'hospital-horizonte' }];
    assert.equal(escolherEntidade(entidades, 'hospital-horizonte').id_entidade, 2);
    assert.equal(escolherEntidade(entidades, 'nao-existe').id_entidade, 1, 'uma que não pode ver → a primeira');
    assert.equal(escolherEntidade([], 'ipvc'), null);
  });
});

describe('Painel único: o título do separador', () => {
  const itens = [
    { label: 'Painel', href: '/painel' }, { divider: true }, { label: 'Disciplinas', href: '/painel/modulos' },
    { label: 'Tipos de entidade', href: '/painel/plataforma/tipos' },
  ];
  it('é o nome da página no menu, com os termos da entidade', () => {
    assert.equal(tituloDaPagina('/painel/modulos', itens, 'Painel'), 'Disciplinas — ECGMedia3D');
    assert.equal(tituloDaPagina('/painel', itens, 'Painel'), 'Painel — ECGMedia3D');
    assert.equal(tituloDaPagina('/painel/plataforma/tipos/escola', itens, 'Painel'), 'Tipos de entidade — ECGMedia3D');
  });
  it('uma página fora do menu fica com o nome do painel', () => {
    assert.equal(tituloDaPagina('/painel/nao-existe', itens, 'Painel'), 'Painel — ECGMedia3D');
  });
});

describe('Painel único: mudar de entidade', () => {
  it('as páginas da entidade abrem do zero noutra entidade (o formulário não fica com os dados da anterior)', () => {
    for (const pagina of ['/painel/entidade', '/painel/termos', '/painel/membros', '/painel']) {
      assert.notEqual(chaveDaPagina(pagina, 1), chaveDaPagina(pagina, 2));
      assert.equal(chaveDaPagina(pagina, 1), chaveDaPagina(pagina, 1));
    }
  });

  it('as páginas da Plataforma não dependem da entidade: ficam como estão', () => {
    for (const pagina of ['/painel/plataforma/tipos/escola', '/painel/plataforma/presets/vazio', '/painel/plataforma/entidades']) {
      assert.equal(chaveDaPagina(pagina, 1), chaveDaPagina(pagina, 2));
    }
  });

  it('sem entidade escolhida também tem chave', () => {
    assert.equal(chaveDaPagina('/painel', null), 'entidade-nenhuma');
    assert.equal(chaveDaPagina(null, undefined), 'entidade-nenhuma');
  });
});
