import { NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { clienteServico, sessaoDoPedido } from '@/lib/servidor';
import { lerPedidoDeMembro, semCuringas } from '@/lib/estrutura';

/*
 * Junta uma pessoa a uma entidade com uma função (página Membros do painel).
 * Procura a conta pelo email; se não houver, cria-a já confirmada, com a
 * palavra-passe que quem gere escolheu. Substitui /api/create-gestor.
 *
 * A função é dada com a sessão de quem pediu, por isso a base de dados
 * confirma que a pode dar (pode_atribuir) e liga a pessoa à entidade
 * (validar_atribuicao). A chave de serviço só serve para encontrar ou
 * criar a conta e para guardar o número de membro.
 */

const erro = (mensagem, estado) => NextResponse.json({ error: mensagem }, { status: estado });

/**
 * A conta deste email: { id, temPerfil } ou { erro }. Procura na conta
 * (auth.users), pelo email exato, e não na tabela utilizadores.
 * Sem a migração 20261217_emails_privados.sql, procura na tabela, também
 * pelo email exato (sem curingas).
 */
async function contaPeloEmail(servico, email) {
  const { data: id, error } = await servico.rpc('conta_pelo_email', { p_email: email });
  if (error && error.code !== 'PGRST202') return { erro: error.message };
  if (!error) {
    if (!id) return { id: null };
    const { data: perfil, error: erroPerfil } = await servico
      .from('utilizadores').select('id_utilizadores').eq('id_utilizadores', id).maybeSingle();
    if (erroPerfil) return { erro: erroPerfil.message };
    return { id, temPerfil: Boolean(perfil) };
  }

  const { data: linhas, error: erroProcura } = await servico
    .from('utilizadores').select('id_utilizadores').ilike('email', semCuringas(email)).limit(1);
  if (erroProcura) return { erro: erroProcura.message };
  const antigo = linhas?.[0]?.id_utilizadores ?? null;
  return { id: antigo, temPerfil: Boolean(antigo) };
}

/** A entidade de um alvo (a própria, a do programa ou a do programa do módulo) */
async function entidadeDoAlvo(servico, { id_entidade, id_programa, id_modulo }) {
  if (id_entidade) return id_entidade;
  let programa = id_programa;
  if (id_modulo) {
    const { data } = await servico.from('modulo').select('id_programa').eq('id_modulo', id_modulo).maybeSingle();
    programa = data?.id_programa ?? null;
  }
  if (!programa) return null;
  const { data } = await servico.from('programa').select('id_entidade').eq('id_programa', programa).maybeSingle();
  return data?.id_entidade ?? null;
}

export async function POST(request) {
  const texto = await getTranslations('painel.membros.api');
  const sessao = await sessaoDoPedido();
  if (!sessao.user) return erro(texto('semSessao'), 401);

  const pedido = lerPedidoDeMembro(await request.json().catch(() => ({})), texto);
  if (pedido.erro) return erro(pedido.erro, 400);
  const { email, nome, identificador, password, id_funcao, alvo } = pedido;

  // 1. Quem pede pode dar esta função aqui?
  const { data: pode, error: erroPode } = await sessao.supabase.rpc('pode_atribuir', {
    p_funcao: id_funcao, p_entidade: alvo.id_entidade, p_programa: alvo.id_programa, p_modulo: alvo.id_modulo,
  });
  if (erroPode) return erro(erroPode.message, 500);
  if (!pode) return erro(texto('naoPodesDar'), 403);

  const servico = clienteServico();

  // 2. A conta: a que já existe com este email, ou uma nova
  const conta = await contaPeloEmail(servico, email);
  if (conta.erro) return erro(conta.erro, 500);
  if (conta.id && !conta.temPerfil) return erro(texto('semPerfil'), 400);

  let idUtilizador = conta.id;
  let criada = false;
  if (!idUtilizador) {
    if (!nome) return erro(texto('semNome'), 400);
    if (!password) return erro(texto('semPasse'), 400);
    const { data: conta, error: erroConta } = await servico.auth.admin.createUser({ email, password, email_confirm: true });
    if (erroConta) {
      const jaExiste = /already|registered|exists/i.test(erroConta.message);
      return erro(jaExiste ? texto('semPerfil') : erroConta.message, 400);
    }
    idUtilizador = conta.user.id;
    criada = true;
    const { error: erroPerfil } = await servico.from('utilizadores').insert({ id_utilizadores: idUtilizador, nome, email });
    if (erroPerfil) {
      await servico.auth.admin.deleteUser(idUtilizador);
      return erro(erroPerfil.message, 500);
    }
  }

  // 3. A função, com a sessão de quem pediu (as regras da base de dados aplicam-se)
  const { data: atribuicao, error: erroAtrib } = await sessao.supabase.from('atribuicoes')
    .insert({ id_utilizador: idUtilizador, id_funcao, ...alvo }).select('id_atribuicao');
  if (erroAtrib || !atribuicao?.length) {
    if (criada) {
      await servico.from('utilizadores').delete().eq('id_utilizadores', idUtilizador);
      await servico.auth.admin.deleteUser(idUtilizador);
    }
    const repetida = erroAtrib?.code === '23505';
    return erro(repetida ? texto('jaTem') : erroAtrib?.message ?? texto('naoPodesDar'), repetida ? 409 : 403);
  }

  // 4. O número de membro, na entidade onde a função vale (a ligação já foi criada no passo 3)
  if (identificador) {
    const entidade = await entidadeDoAlvo(servico, alvo);
    if (entidade) {
      await servico.from('membros_entidade').update({ identificador })
        .eq('id_utilizador', idUtilizador).eq('id_entidade', entidade).is('identificador', null);
    }
  }

  return NextResponse.json({ ok: true, criada, id_utilizador: idUtilizador }, { status: criada ? 201 : 200 });
}
