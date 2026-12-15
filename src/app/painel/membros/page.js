'use client';

/**
 * Membros da entidade e as suas funções: juntar alguém pelo email (cria a
 * conta se ainda não existir), dar e tirar funções, mudar o número de
 * membro e tirar alguém da entidade. Substitui /admin/utilizadores,
 * /admin/gestores e /gestor/utilizadores. Pede gerir_membros.
 *
 * Cada pessoa só dá (e tira) funções de nível abaixo da sua, onde a sua
 * vale (pode_atribuir). Quem gere só um programa ou um módulo vê os
 * membros que lá têm funções.
 */

import { useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { minuscula } from '@/lib/terminologia';
import {
  alvosParaFuncao, filtrarMembros, funcoesQuePodeDar, membrosDaEntidade, podeNaEntidade, podeTirar, programasOndePode,
} from '@/lib/estrutura';
import { modulosOndePode } from '@/lib/painel';
import { Campo, inputCls, Modal, useAviso } from '@/components/tipos/ui';
import { BotoesForm, Cabecalho, Confirmar, Escolha, EstadoDados, Pagina, Procura, Restrito, semErro, useDados } from '@/components/painel/Pagina';
import { usePainel } from '../PainelContexto';

async function buscar(idEntidade) {
  const sb = createSupabaseBrowser();
  const programas = semErro(await sb.from('programa').select('id_programa, nome').eq('id_entidade', idEntidade).order('nome'));
  const idsProgramas = programas.map(p => p.id_programa);
  const modulos = idsProgramas.length
    ? semErro(await sb.from('modulo').select('id_modulo, nome, id_programa').in('id_programa', idsProgramas).order('nome'))
    : [];
  const idsModulos = modulos.map(m => m.id_modulo);
  const membros = semErro(await sb.from('membros_entidade').select('id_utilizador, identificador').eq('id_entidade', idEntidade));

  const filtros = [`id_entidade.eq.${idEntidade}`];
  if (idsProgramas.length) filtros.push(`id_programa.in.(${idsProgramas.join(',')})`);
  if (idsModulos.length) filtros.push(`id_modulo.in.(${idsModulos.join(',')})`);
  const atribuicoes = semErro(await sb.from('atribuicoes')
    .select('id_atribuicao, id_utilizador, id_funcao, id_entidade, id_programa, id_modulo').or(filtros.join(',')));

  const ids = [...new Set(membros.map(m => m.id_utilizador))];
  const utilizadores = ids.length
    ? semErro(await sb.from('utilizadores').select('id_utilizadores, nome, email').in('id_utilizadores', ids))
    : [];
  return { programas, modulos, membros, atribuicoes, utilizadores };
}

export default function MembrosPage() {
  return <Restrito item="membros"><Membros /></Restrito>;
}

function Membros() {
  const p = usePainel();
  const t = p.termos;
  const nomeFuncao = f => t[`funcao.${f.slug}`]?.singular ?? f.slug;
  const idEntidade = p.entidade.id_entidade;
  const [dados, recarregar] = useDados(() => buscar(idEntidade), [idEntidade]);
  const [texto, setTexto] = useState('');
  const [idFuncao, setIdFuncao] = useState('');
  const [idModulo, setIdModulo] = useState('');
  const [juntar, setJuntar] = useState(false);
  const [darA, setDarA] = useState(null);       // membro a quem dar mais uma função
  const [numeroDe, setNumeroDe] = useState(null);
  const [tirarFuncao, setTirarFuncao] = useState(null);  // { membro, atribuicao }
  const [tirarMembro, setTirarMembro] = useState(null);
  const [aviso, avisar] = useAviso();

  const ctx = { entidade: p.entidade, programas: dados?.programas ?? [], modulos: dados?.modulos ?? [] };
  const lista = dados?.membros
    ? membrosDaEntidade({ ...dados, funcoes: p.funcoesDoTipo, entidade: p.entidade })
    : [];
  const naEntidade = podeNaEntidade('gerir_membros', p.papel, p.superadmin);
  const meusProgramas = programasOndePode('gerir_membros', p.papel, ctx.programas, p.superadmin);
  const meusModulos = modulosOndePode('gerir_membros', p.papel, ctx.modulos, p.superadmin);
  const dentroDoMeu = a => naEntidade
    || (a.id_programa != null && meusProgramas.includes(a.id_programa))
    || (a.id_modulo != null && meusModulos.includes(a.id_modulo));
  const visiveis = naEntidade ? lista : lista.filter(m => m.atribuicoes.some(dentroDoMeu));
  const filtrados = filtrarMembros(visiveis, { texto, idFuncao, idModulo, modulos: ctx.modulos });
  const podeDar = funcoesQuePodeDar(p.funcoesDoTipo, p.papel, ctx, p.superadmin);

  async function confirmarTirarFuncao({ atribuicao }) {
    const { data, error } = await createSupabaseBrowser().from('atribuicoes').delete()
      .eq('id_atribuicao', atribuicao.id_atribuicao).select('id_atribuicao');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('Não podes tirar esta função.');
    avisar('Função tirada.');
    recarregar();
  }

  async function confirmarTirarMembro(m) {
    const { data, error } = await createSupabaseBrowser().from('membros_entidade').delete()
      .eq('id_entidade', idEntidade).eq('id_utilizador', m.id).select('id_utilizador');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('Não podes tirar esta pessoa.');
    avisar(`${m.nome} saiu de ${p.entidade.nome}.`);
    recarregar();
  }

  return (
    <Pagina>
      {aviso}
      <Cabecalho titulo={p.itens.find(i => i.id === 'membros')?.rotulo ?? 'Membros'} descricao={`Quem está em ${p.entidade.nome} e o que pode fazer.`}>
        {podeDar.length > 0 && <button type="button" onClick={() => setJuntar(true)} className="botao-acao">+ Juntar membro</button>}
      </Cabecalho>

      <EstadoDados dados={dados} vazio={dados?.membros && visiveis.length === 0 && <p className="text-sm text-cinza">Ainda não há membros aqui.</p>}>
        <div className="mt-6 flex flex-wrap gap-2">
          <Procura valor={texto} onChange={setTexto} rotulo={`Procurar por nome, email ou ${minuscula(t.identificador.singular)}`} />
          <Escolha valor={idFuncao} onChange={setIdFuncao} rotulo="Função">
            <option value="">Função: todas</option>
            {p.funcoesDoTipo.map(f => <option key={f.id_funcao} value={f.id_funcao}>{nomeFuncao(f)}</option>)}
          </Escolha>
          {ctx.modulos.length > 1 && (
            <Escolha valor={idModulo} onChange={setIdModulo} rotulo={t.modulo.singular}>
              <option value="">{t.modulo.singular}: tod{t.modulo.genero === 'f' ? 'as' : 'os'}</option>
              {ctx.modulos.filter(m => naEntidade || meusModulos.includes(m.id_modulo)).map(m => <option key={m.id_modulo} value={m.id_modulo}>{m.nome}</option>)}
            </Escolha>
          )}
        </div>

        <p className="mt-4 text-xs text-cinza">{filtrados.length} de {visiveis.length} {visiveis.length === 1 ? 'pessoa' : 'pessoas'}</p>
        <div className="mt-2 overflow-x-auto rounded-xl border border-linha bg-superficie">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-linha text-left text-xs text-cinza">
                <th className="px-4 py-2.5 font-medium">Pessoa</th>
                <th className="px-4 py-2.5 font-medium">{t.identificador.singular}</th>
                <th className="px-4 py-2.5 font-medium">Funções</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {filtrados.map(m => (
                <tr key={m.id} className="border-b border-linha align-top last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium text-tinta">{m.nome}</p>
                    <p className="text-xs text-cinza">{m.email}</p>
                  </td>
                  <td className="px-4 py-3 text-tinta-2">
                    {naEntidade
                      ? <button type="button" onClick={() => setNumeroDe(m)} className="hover:underline">{m.identificador || <span className="text-cinza">Pôr</span>}</button>
                      : m.identificador || <span className="text-cinza">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <ul className="flex flex-wrap gap-1.5">
                      {m.atribuicoes.map(a => (
                        <li key={a.id_atribuicao} className="flex items-center gap-1 rounded-full border border-linha bg-papel py-0.5 pl-2.5 pr-1 text-xs text-tinta-2">
                          <span><b className="font-medium text-tinta">{nomeFuncao(a.funcao)}</b>{a.onde && a.funcao.ambito !== 'entidade' ? ` · ${a.onde}` : ''}</span>
                          {podeTirar(a, a.funcao, p.papel, ctx, p.superadmin) ? (
                            <button type="button" onClick={() => setTirarFuncao({ membro: m, atribuicao: a })} aria-label={`Tirar a função ${nomeFuncao(a.funcao)}`} className="grid size-5 place-items-center rounded-full text-cinza hover:bg-ecgm-r/10 hover:text-ecgm-r">×</button>
                          ) : <span className="w-1.5" />}
                        </li>
                      ))}
                      {m.atribuicoes.length === 0 && <li className="text-xs text-cinza">Sem funções</li>}
                    </ul>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {podeDar.length > 0 && <button type="button" onClick={() => setDarA(m)} className="botao h-8 text-[13px]">+ Função</button>}
                    {naEntidade && m.id !== p.utilizador.id && (
                      <button type="button" onClick={() => setTirarMembro(m)} className="botao ml-2 h-8 text-[13px] text-ecgm-r">Tirar</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </EstadoDados>

      {(juntar || darA) && (
        <FormFuncao
          membro={darA}
          funcoes={podeDar}
          nomeFuncao={nomeFuncao}
          ctx={ctx}
          onClose={() => { setJuntar(false); setDarA(null); }}
          onFeito={texto => { setJuntar(false); setDarA(null); avisar(texto); recarregar(); }}
        />
      )}
      {numeroDe && (
        <FormNumero membro={numeroDe} onClose={() => setNumeroDe(null)} onFeito={() => { setNumeroDe(null); avisar('Número guardado.'); recarregar(); }} />
      )}
      {tirarFuncao && (
        <Confirmar titulo="Tirar a função" botao="Tirar" onConfirmar={() => confirmarTirarFuncao(tirarFuncao)} onClose={() => setTirarFuncao(null)}>
          <p>Tirar a função <b>{nomeFuncao(tirarFuncao.atribuicao.funcao)}</b>{tirarFuncao.atribuicao.onde ? ` (${tirarFuncao.atribuicao.onde})` : ''} a <b>{tirarFuncao.membro.nome}</b>?</p>
          <p>A pessoa continua em {p.entidade.nome}; os trabalhos dela ficam.</p>
        </Confirmar>
      )}
      {tirarMembro && (
        <Confirmar titulo="Tirar da entidade" botao="Tirar" onConfirmar={() => confirmarTirarMembro(tirarMembro)} onClose={() => setTirarMembro(null)}>
          <p>Tirar <b>{tirarMembro.nome}</b> de {p.entidade.nome}?</p>
          <p>Perde todas as funções que cá tem. A conta e os trabalhos dela ficam.</p>
        </Confirmar>
      )}
    </Pagina>
  );
}

/** Juntar alguém (pelo email) ou dar mais uma função a quem já cá está */
function FormFuncao({ membro, funcoes, nomeFuncao, ctx, onClose, onFeito }) {
  const p = usePainel();
  const t = p.termos;
  const [campos, setCampos] = useState({
    email: '', nome: '', password: '', identificador: '',
    id_funcao: String(funcoes.find(f => f.e_base)?.id_funcao ?? funcoes.at(-1)?.id_funcao ?? ''), alvo: '',
  });
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);
  const mudar = k => e => { setCampos(c => ({ ...c, [k]: e.target.value, ...(k === 'id_funcao' ? { alvo: '' } : {}) })); setErro(''); };

  const funcao = funcoes.find(f => String(f.id_funcao) === campos.id_funcao) ?? null;
  const alvos = alvosParaFuncao(funcao, p.papel, ctx, p.superadmin);
  const chaveDe = a => (a.id_modulo ? `m${a.id_modulo}` : a.id_programa ? `p${a.id_programa}` : `e${a.id_entidade}`);
  const alvo = alvos.length === 1 ? alvos[0] : alvos.find(a => chaveDe(a) === campos.alvo) ?? null;
  const ondeRotulo = funcao?.ambito === 'modulo' ? t.modulo.singular : funcao?.ambito === 'programa' ? t.programa.singular : t.entidade.singular;

  async function guardar(e) {
    e.preventDefault();
    if (!funcao) { setErro('Escolhe a função.'); return; }
    if (!alvo) { setErro(`Escolhe ${funcao.ambito === 'modulo' ? 'o módulo' : 'o programa'} onde vale.`); return; }
    const onde = { id_entidade: alvo.id_entidade ?? null, id_programa: alvo.id_programa ?? null, id_modulo: alvo.id_modulo ?? null };
    setAGuardar(true);
    setErro('');
    try {
      if (membro) {
        const { data, error } = await createSupabaseBrowser().from('atribuicoes')
          .insert({ id_utilizador: membro.id, id_funcao: funcao.id_funcao, ...onde }).select('id_atribuicao');
        if (error) throw new Error(error.code === '23505' ? 'Esta pessoa já tem esta função aqui.' : error.message);
        if (!data?.length) throw new Error('Não podes dar esta função aqui.');
        onFeito(`${nomeFuncao(funcao)} dada a ${membro.nome}.`);
      } else {
        const res = await fetch('/api/membros', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...campos, id_funcao: funcao.id_funcao, ...onde }),
        });
        const r = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(r.error ?? 'Não foi possível juntar esta pessoa.');
        onFeito(r.criada
          ? `Conta criada para ${campos.email}. Dá-lhe a palavra-passe: pode mudá-la no Perfil.`
          : `${campos.email} juntou-se como ${minuscula(nomeFuncao(funcao))}.`);
      }
    } catch (err) {
      setErro(err.message);
      setAGuardar(false);
    }
  }

  return (
    <Modal titulo={membro ? `Dar uma função a ${membro.nome}` : 'Juntar membro'} onClose={aGuardar ? () => {} : onClose}>
      <form onSubmit={guardar} className="space-y-4">
        {!membro && (
          <Campo rotulo="Email" htmlFor="mb-email" ajuda="Se já tiver conta, junta-se logo. Se não, cria-se a conta com o nome e a palavra-passe abaixo.">
            <input id="mb-email" type="email" value={campos.email} onChange={mudar('email')} className={inputCls} required autoComplete="off" />
          </Campo>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Função" htmlFor="mb-funcao">
            <select id="mb-funcao" value={campos.id_funcao} onChange={mudar('id_funcao')} className={inputCls} required>
              {funcoes.map(f => <option key={f.id_funcao} value={f.id_funcao}>{nomeFuncao(f)}</option>)}
            </select>
          </Campo>
          <Campo rotulo={`Onde (${minuscula(ondeRotulo)})`} htmlFor="mb-alvo">
            {alvos.length === 1
              ? <p id="mb-alvo" className="py-2 text-sm text-tinta">{alvos[0].nome}</p>
              : (
                <select id="mb-alvo" value={campos.alvo} onChange={mudar('alvo')} className={inputCls} required>
                  <option value="">Escolhe…</option>
                  {alvos.map(a => <option key={chaveDe(a)} value={chaveDe(a)}>{a.nome}</option>)}
                </select>
              )}
          </Campo>
        </div>
        {!membro && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Nome (só para contas novas)" htmlFor="mb-nome">
                <input id="mb-nome" value={campos.nome} onChange={mudar('nome')} className={inputCls} maxLength={120} autoComplete="off" />
              </Campo>
              <Campo rotulo="Palavra-passe (só para contas novas)" htmlFor="mb-password" ajuda="Pelo menos 8 caracteres.">
                <input id="mb-password" type="password" value={campos.password} onChange={mudar('password')} className={inputCls} minLength={8} autoComplete="new-password" />
              </Campo>
            </div>
            <Campo rotulo={`${t.identificador.singular} (opcional)`} htmlFor="mb-numero">
              <input id="mb-numero" value={campos.identificador} onChange={mudar('identificador')} className={inputCls} maxLength={40} />
            </Campo>
          </>
        )}
        <BotoesForm onCancelar={onClose} aGuardar={aGuardar} erro={erro} rotulo={membro ? 'Dar a função' : 'Juntar'} />
      </form>
    </Modal>
  );
}

/** O número de membro (só quem gere os membros da entidade inteira) */
function FormNumero({ membro, onClose, onFeito }) {
  const p = usePainel();
  const [valor, setValor] = useState(membro.identificador ?? '');
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);

  async function guardar(e) {
    e.preventDefault();
    setAGuardar(true);
    const { data, error } = await createSupabaseBrowser().from('membros_entidade')
      .update({ identificador: valor.trim() || null })
      .eq('id_entidade', p.entidade.id_entidade).eq('id_utilizador', membro.id).select('id_utilizador');
    if (error || !data?.length) {
      setErro(error?.message ?? 'Não podes mudar este número.');
      setAGuardar(false);
      return;
    }
    onFeito();
  }

  return (
    <Modal titulo={`${p.termos.identificador.singular} · ${membro.nome}`} onClose={aGuardar ? () => {} : onClose}>
      <form onSubmit={guardar}>
        <Campo rotulo={p.termos.identificador.singular} htmlFor="mb-num">
          <input id="mb-num" value={valor} onChange={e => setValor(e.target.value)} className={inputCls} maxLength={40} autoFocus />
        </Campo>
        <BotoesForm onCancelar={onClose} aGuardar={aGuardar} erro={erro} />
      </form>
    </Modal>
  );
}
