import { NextResponse } from 'next/server';
import { clienteServico, sessaoDoPedido } from '@/lib/servidor';
import { lerPedidoDeMembro } from '@/lib/estrutura';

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
  const sessao = await sessaoDoPedido();
  if (!sessao.user) return erro('É preciso iniciar sessão.', 401);

  const pedido = lerPedidoDeMembro(await request.json().catch(() => ({})));
  if (pedido.erro) return erro(pedido.erro, 400);
  const { email, nome, identificador, password, id_funcao, alvo } = pedido;

  // 1. Quem pede pode dar esta função aqui?
  const { data: pode, error: erroPode } = await sessao.supabase.rpc('pode_atribuir', {
    p_funcao: id_funcao, p_entidade: alvo.id_entidade, p_programa: alvo.id_programa, p_modulo: alvo.id_modulo,
  });
  if (erroPode) return erro(erroPode.message, 500);
  if (!pode) return erro('Não podes dar esta função aqui.', 403);

  const servico = clienteServico();

  // 2. A conta: a que já existe com este email, ou uma nova
  const { data: existentes, error: erroProcura } = await servico
    .from('utilizadores').select('id_utilizadores').ilike('email', email).limit(1);
  if (erroProcura) return erro(erroProcura.message, 500);

  let idUtilizador = existentes?.[0]?.id_utilizadores ?? null;
  let criada = false;
  if (!idUtilizador) {
    if (!nome) return erro('Não há ninguém com este email. Escreve o nome para criar a conta.', 400);
    if (!password) return erro('Não há ninguém com este email. Escolhe uma palavra-passe para criar a conta.', 400);
    const { data: conta, error: erroConta } = await servico.auth.admin.createUser({ email, password, email_confirm: true });
    if (erroConta) {
      const jaExiste = /already|registered|exists/i.test(erroConta.message);
      return erro(jaExiste ? 'Já há uma conta com este email, mas sem perfil. Pede à pessoa para entrar uma vez.' : erroConta.message, 400);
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
    return erro(repetida ? 'Esta pessoa já tem esta função aqui.' : erroAtrib?.message ?? 'Não podes dar esta função aqui.', repetida ? 409 : 403);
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
