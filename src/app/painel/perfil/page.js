'use client';

/**
 * Perfil no painel: os dados da pessoa (nome e email), o seu lugar na
 * entidade escolhida (as funções e o número de membro, com os termos do
 * tipo: "Número de aluno" numa escola, "Número mecanográfico" num hospital)
 * e a palavra-passe. Substitui /utilizador/perfil.
 *
 * O número escreve-o a própria pessoa quando ainda não o tem. Depois, só
 * quem gere os membros o muda (a base de dados garante isso).
 */

import { useEffect, useId, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { maiuscula, minuscula, nesteTermo, oTermo, resolverTermos } from '@/lib/terminologia';
import { ondeVale } from '@/lib/painel';
import {
  MAX_NOME, MAX_NUMERO, MIN_PALAVRA_PASSE,
  erroDoNumero, estadoDoNumero, membroNaEntidade, normalizarNumero,
  validarDados, validarNumero, validarPalavraPasse,
} from '@/lib/perfil';
import { Campo, inputCls } from '@/components/tipos/ui';
import { g } from '@/components/painel/Trabalho';
import { IconeAviso, IconeVisto } from '@/components/Icones';
import { usePainel } from '../PainelContexto';

/* ─── Peças ───────────────────────────────────────────────────────── */

function Cartao({ titulo, subtitulo, acao, children, id }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-linha bg-superficie">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-linha px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold text-tinta">{titulo}</h2>
          {subtitulo && <p className="mt-0.5 text-sm text-cinza">{subtitulo}</p>}
        </div>
        {acao}
      </header>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </section>
  );
}

/** Mensagem depois de guardar (ok) ou quando algo falhou (erro) */
function Aviso({ aviso }) {
  if (!aviso) return null;
  const erro = aviso.tipo === 'erro';
  return (
    <p
      role={erro ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
        erro ? 'border-ecgm-r/30 bg-ecgm-r/5 text-ecgm-r' : 'border-ecgm-g/30 bg-ecgm-g/5 text-tinta'
      }`}
    >
      <span className={`mt-0.5 shrink-0 ${erro ? '' : 'text-ecgm-g'}`}>{erro ? <IconeAviso tamanho={16} /> : <IconeVisto tamanho={16} />}</span>
      <span>{aviso.texto}</span>
    </p>
  );
}

function Iniciais({ nome }) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  const texto = ((partes[0]?.[0] ?? '?') + (partes.length > 1 ? partes.at(-1)[0] : '')).toUpperCase();
  return (
    <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-acao/10 text-lg font-semibold text-acao">
      {texto}
    </span>
  );
}

function Dado({ rotulo, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-cinza">{rotulo}</dt>
      <dd className="mt-1 break-words text-[15px] text-tinta">{children}</dd>
    </div>
  );
}

/** "quem gere os alunos", "quem gere os profissionais de saúde" */
function quemGere(t, funcaoBase) {
  const base = t[`funcao.${funcaoBase}`];
  return base ? `quem gere ${g(base, 'os', 'as')} ${minuscula(base.plural)}` : 'quem gere os membros';
}

/* ─── Dados pessoais ──────────────────────────────────────────────── */

function DadosPessoais({ p }) {
  const ids = useId();
  const [conta, setConta] = useState(null); // { nome, email, emailPendente }
  const [form, setForm] = useState(null);   // a editar: { nome, email }
  const [erros, setErros] = useState({});
  const [aGuardar, setAGuardar] = useState(false);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const sb = createSupabaseBrowser();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const { data: linha } = await sb.from('utilizadores').select('nome, email').eq('id_utilizadores', user.id).maybeSingle();
      // O email da conta só muda depois de confirmado; as listas de membros
      // leem-no da tabela utilizadores, por isso ela acompanha a conta.
      if (linha && user.email && linha.email !== user.email) {
        await sb.from('utilizadores').update({ email: user.email }).eq('id_utilizadores', user.id);
      }
      if (ativo) setConta({ nome: linha?.nome ?? '', email: user.email ?? '', emailPendente: user.new_email ?? null });
    })();
    return () => { ativo = false; };
  }, []);

  function editar() {
    setForm({ nome: conta.nome, email: conta.email });
    setErros({});
    setAviso(null);
  }

  async function guardar(e) {
    e.preventDefault();
    const novos = validarDados(form);
    setErros(novos);
    if (Object.keys(novos).length) return;

    const nome = form.nome.trim();
    const email = form.email.trim();
    setAGuardar(true);
    setAviso(null);
    const sb = createSupabaseBrowser();
    try {
      if (nome !== conta.nome) {
        const { error } = await sb.from('utilizadores').update({ nome }).eq('id_utilizadores', p.utilizador.id);
        if (error) throw new Error(`Não foi possível guardar o nome: ${error.message}`);
      }
      let emailPendente = conta.emailPendente;
      if (email.toLowerCase() !== conta.email.toLowerCase()) {
        // O link de confirmação volta por /auth/callback e abre o Perfil, que acerta o email na tabela
        const { data, error } = await sb.auth.updateUser(
          { email },
          { emailRedirectTo: `${window.location.origin}/auth/callback?next=/painel/perfil` },
        );
        if (error) throw new Error(`Não foi possível mudar o email: ${error.message}`);
        emailPendente = data?.user?.new_email ?? email;
      }
      setConta(c => ({ ...c, nome, emailPendente }));
      setForm(null);
      setAviso({
        tipo: 'ok',
        texto: emailPendente !== conta.emailPendente
          ? `Guardado. Enviámos um link de confirmação para ${emailPendente}: o email só muda depois de o abrires (pode ser pedido também no email atual).`
          : 'Guardado.',
      });
      // O nome no topo do painel e no início
      window.dispatchEvent(new Event('profileUpdated'));
      if (nome !== conta.nome) p.recarregar();
    } catch (err) {
      setAviso({ tipo: 'erro', texto: err.message });
    } finally {
      setAGuardar(false);
    }
  }

  return (
    <Cartao
      id={`${ids}-titulo`}
      titulo="Dados pessoais"
      acao={conta && !form && <button type="button" onClick={editar} className="botao">Editar</button>}
    >
      {!conta ? (
        <p className="text-sm text-cinza">A carregar…</p>
      ) : !form ? (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <Iniciais nome={conta.nome || conta.email} />
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-tinta">{conta.nome || 'Sem nome'}</p>
              <p className="truncate text-sm text-cinza">{conta.email}</p>
              {conta.emailPendente && (
                <p className="mt-0.5 text-xs text-cinza">
                  Email novo à espera de confirmação: <b className="font-medium text-tinta-2">{conta.emailPendente}</b>
                </p>
              )}
            </div>
          </div>
          <Aviso aviso={aviso} />
        </div>
      ) : (
        <form onSubmit={guardar} noValidate className="space-y-5">
          <Campo rotulo="Nome" htmlFor={`${ids}-nome`}>
            <input
              id={`${ids}-nome`}
              value={form.nome}
              onChange={e => setForm(f => ({ ...f, nome: e.target.value }))}
              maxLength={MAX_NOME}
              autoComplete="name"
              autoFocus
              aria-invalid={Boolean(erros.nome)}
              aria-describedby={erros.nome ? `${ids}-nome-erro` : undefined}
              className={`${inputCls} h-10`}
            />
            {erros.nome && <p id={`${ids}-nome-erro`} className="mt-1.5 text-xs text-ecgm-r">{erros.nome}</p>}
          </Campo>
          <Campo
            rotulo="Email"
            htmlFor={`${ids}-email`}
            ajuda="Se o mudares, o email novo só fica ativo depois de abrires o link de confirmação que te enviamos."
          >
            <input
              id={`${ids}-email`}
              type="email"
              value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              autoComplete="email"
              aria-invalid={Boolean(erros.email)}
              aria-describedby={erros.email ? `${ids}-email-erro` : undefined}
              className={`${inputCls} h-10`}
            />
            {erros.email && <p id={`${ids}-email-erro`} className="mt-1.5 text-xs text-ecgm-r">{erros.email}</p>}
          </Campo>
          <Aviso aviso={aviso} />
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-linha pt-4">
            <button type="button" onClick={() => { setForm(null); setAviso(null); }} className="mr-auto text-sm text-cinza hover:text-tinta">
              Cancelar
            </button>
            <button type="submit" disabled={aGuardar} className="botao-acao disabled:opacity-50">
              {aGuardar ? 'A guardar…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Cartao>
  );
}

/* ─── Na entidade: as funções e o número ──────────────────────────── */

function FuncoesNaEntidade({ p }) {
  const t = p.termos;
  if (p.papel.atribuicoes.length === 0) {
    return (
      <p className="text-sm text-cinza">
        {p.superadmin
          ? `Não tens funções ${nesteTermo(t.entidade)}, mas, como administrador da plataforma, vês e geres tudo.`
          : `Ainda não tens funções ${nesteTermo(t.entidade)}. Fala com quem gere ${oTermo(t.entidade)}.`}
      </p>
    );
  }
  return (
    <ul className="flex flex-wrap gap-2">
      {p.papel.atribuicoes.map((a, i) => (
        <li key={i} className="rounded-full bg-mosaico px-3 py-1 text-sm text-tinta-2">
          <b className="font-medium text-tinta">{t[`funcao.${a.funcao.slug}`]?.singular ?? a.funcao.slug}</b>
          {' · '}{ondeVale(a, { programas: p.programas, modulos: p.modulos, entidade: p.entidade })}
        </li>
      ))}
    </ul>
  );
}

function NumeroDoMembro({ p }) {
  const ids = useId();
  const t = p.termos;
  const termo = t.identificador;
  const nomeNumero = minuscula(termo.singular);
  const membro = membroNaEntidade(p.membros, p.entidade.id_entidade);
  const { estado, numero } = estadoDoNumero(membro, p.config.identificador_obrigatorio);

  const [valor, setValor] = useState('');
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);
  const [aviso, setAviso] = useState(null);

  const gere = quemGere(t, p.funcaoBase);
  const base = t[`funcao.${p.funcaoBase}`];
  const privacidade = `Não aparece no site. Só ${g(termo, 'o', 'a')} veem as pessoas que gerem ${
    base ? `${g(base, 'os', 'as')} ${minuscula(base.plural)}` : 'os membros'
  } ou aprovam ${minuscula(t.trabalho.plural)} ${nesteTermo(t.entidade)}.`;

  async function guardar(e) {
    e.preventDefault();
    const problema = validarNumero(valor);
    setErro(problema);
    if (problema) return;
    setAGuardar(true);
    setAviso(null);
    const sb = createSupabaseBrowser();
    const { data, error } = await sb.from('membros_entidade')
      .update({ identificador: normalizarNumero(valor) })
      .eq('id_utilizador', p.utilizador.id)
      .eq('id_entidade', p.entidade.id_entidade)
      .is('identificador', null)
      .select('id_entidade');
    setAGuardar(false);
    if (error) { setAviso({ tipo: 'erro', texto: erroDoNumero(error, termo) }); return; }
    if (!data?.length) {
      setAviso({ tipo: 'erro', texto: `Não foi possível guardar: ${g(termo, 'o teu', 'a tua')} ${nomeNumero} pode já estar ${g(termo, 'registado', 'registada')}. Atualiza a página.` });
      return;
    }
    setValor('');
    setAviso({ tipo: 'ok', texto: `${maiuscula(nomeNumero)} ${g(termo, 'guardado', 'guardada')}.` });
    p.recarregar();
  }

  if (estado === 'sem_ligacao') {
    return (
      <p className="text-sm text-cinza">
        Não és membro {g(t.entidade, 'deste', 'desta')} {minuscula(t.entidade.singular)}, por isso não tens {nomeNumero} aqui.
      </p>
    );
  }

  if (estado === 'registado') {
    return (
      <div className="space-y-2">
        <dl><Dado rotulo={termo.singular}><span className="font-semibold tabular-nums">{numero}</span></Dado></dl>
        <p className="text-xs text-cinza">
          Se estiver errado, pede a {gere} que {g(termo, 'o', 'a')} corrija. {privacidade}
        </p>
        <Aviso aviso={aviso} />
      </div>
    );
  }

  return (
    <form onSubmit={guardar} noValidate className="space-y-3">
      {estado === 'em_falta' && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm text-tinta">
          <span className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300"><IconeAviso tamanho={16} /></span>
          <span>{maiuscula(oTermo(t.entidade))} pede {g(termo, 'o teu', 'a tua')} {nomeNumero}. Escreve-{g(termo, 'o', 'a')} aqui.</span>
        </p>
      )}
      <Campo
        rotulo={estado === 'opcional' ? `${termo.singular} (opcional)` : termo.singular}
        htmlFor={`${ids}-numero`}
        ajuda={`Confirma antes de guardar: depois, só ${gere} ${g(termo, 'o', 'a')} pode mudar. ${privacidade}`}
      >
        <div className="flex flex-wrap gap-3">
          <input
            id={`${ids}-numero`}
            value={valor}
            onChange={e => { setValor(e.target.value); setErro(''); }}
            maxLength={MAX_NUMERO}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(erro)}
            aria-describedby={erro ? `${ids}-numero-erro` : undefined}
            placeholder="Ex.: 29899"
            className={`${inputCls} h-10 max-w-[220px] flex-1 tabular-nums`}
          />
          <button type="submit" disabled={aGuardar} className="botao-acao disabled:opacity-50">
            {aGuardar ? 'A guardar…' : 'Guardar'}
          </button>
        </div>
        {erro && <p id={`${ids}-numero-erro`} className="mt-1.5 text-xs text-ecgm-r">{erro}</p>}
      </Campo>
      <Aviso aviso={aviso} />
    </form>
  );
}

function NaEntidade({ p }) {
  const ids = useId();
  const t = p.termos;
  return (
    <Cartao id={`${ids}-titulo`} titulo={p.entidade.nome} subtitulo={p.tipo?.nome ?? maiuscula(t.entidade.singular)}>
      <div className="space-y-6">
        <div>
          <h3 className="mb-2 text-xs font-medium text-cinza">As tuas funções</h3>
          <FuncoesNaEntidade p={p} />
        </div>
        <div className="border-t border-linha pt-5">
          <h3 className="sr-only">{t.identificador.singular}</h3>
          <NumeroDoMembro p={p} />
        </div>
      </div>
    </Cartao>
  );
}

/** As outras entidades onde a pessoa é membro, com o número em cada uma */
function NoutrasEntidades({ p }) {
  const ids = useId();
  const outras = p.membros
    .filter(m => Number(m.id_entidade) !== Number(p.entidade?.id_entidade))
    .map(m => ({ membro: m, entidade: p.entidades.find(e => Number(e.id_entidade) === Number(m.id_entidade)) }))
    .filter(o => o.entidade);
  if (outras.length === 0) return null;

  return (
    <Cartao id={`${ids}-titulo`} titulo="Noutras entidades" subtitulo="Para mudares alguma coisa numa delas, abre-a.">
      <ul className="divide-y divide-linha">
        {outras.map(({ membro, entidade }) => {
          const termo = resolverTermos(p.linhas, entidade, 'pt').identificador;
          const numero = normalizarNumero(membro.identificador);
          return (
            <li key={entidade.id_entidade} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="font-medium text-tinta">{entidade.nome}</p>
                <p className="text-sm text-cinza">
                  {termo.singular}: {numero ? <span className="tabular-nums text-tinta-2">{numero}</span> : g(termo, 'ainda nenhum', 'ainda nenhuma')}
                </p>
              </div>
              <button type="button" onClick={() => p.mudarEntidade(entidade.slug)} className="botao">Abrir</button>
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

/* ─── Palavra-passe ───────────────────────────────────────────────── */

const VAZIA = { atual: '', nova: '', confirmar: '' };

function PalavraPasse({ p }) {
  const ids = useId();
  const [form, setForm] = useState(VAZIA);
  const [aGuardar, setAGuardar] = useState(false);
  const [aviso, setAviso] = useState(null);
  const mudar = campo => e => { setForm(f => ({ ...f, [campo]: e.target.value })); setAviso(null); };

  async function guardar(e) {
    e.preventDefault();
    const problema = validarPalavraPasse(form);
    if (problema) { setAviso({ tipo: 'erro', texto: problema }); return; }
    setAGuardar(true);
    setAviso(null);
    const sb = createSupabaseBrowser();
    try {
      // Confirma a palavra-passe atual antes de a trocar
      const { error: errAtual } = await sb.auth.signInWithPassword({ email: p.utilizador.email, password: form.atual });
      if (errAtual) throw new Error('A palavra-passe atual não está certa.');
      const { error } = await sb.auth.updateUser({ password: form.nova });
      if (error) throw new Error(`Não foi possível mudar a palavra-passe: ${error.message}`);
      setForm(VAZIA);
      setAviso({ tipo: 'ok', texto: 'A palavra-passe foi mudada.' });
    } catch (err) {
      setAviso({ tipo: 'erro', texto: err.message });
    } finally {
      setAGuardar(false);
    }
  }

  const campo = (chave, rotulo, autoComplete, ajuda) => (
    <Campo rotulo={rotulo} htmlFor={`${ids}-${chave}`} ajuda={ajuda}>
      <input
        id={`${ids}-${chave}`}
        type="password"
        value={form[chave]}
        onChange={mudar(chave)}
        autoComplete={autoComplete}
        className={`${inputCls} h-10`}
      />
    </Campo>
  );

  return (
    <Cartao id={`${ids}-titulo`} titulo="Palavra-passe">
      <form onSubmit={guardar} noValidate className="space-y-4">
        {/* Para o gestor de palavras-passe do browser saber de que conta é */}
        <input type="email" name="username" autoComplete="username" value={p.utilizador.email} readOnly hidden />
        {campo('atual', 'Palavra-passe atual', 'current-password')}
        <div className="grid gap-4 sm:grid-cols-2">
          {campo('nova', 'Nova palavra-passe', 'new-password', `Mínimo de ${MIN_PALAVRA_PASSE} caracteres.`)}
          {campo('confirmar', 'Confirmar a nova', 'new-password')}
        </div>
        <Aviso aviso={aviso} />
        <div className="flex justify-end border-t border-linha pt-4">
          <button type="submit" disabled={aGuardar} className="botao-acao disabled:opacity-50">
            {aGuardar ? 'A mudar…' : 'Mudar a palavra-passe'}
          </button>
        </div>
      </form>
    </Cartao>
  );
}

/* ─── Página ──────────────────────────────────────────────────────── */

export default function PainelPerfil() {
  const p = usePainel();
  const t = p.termos;

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-tinta">Perfil</h1>
      <p className="mt-1 text-sm text-cinza">
        {p.entidade
          ? `Os teus dados, o teu lugar ${nesteTermo(t.entidade)} e a tua palavra-passe.`
          : 'Os teus dados e a tua palavra-passe.'}
      </p>

      <div className="mt-6 space-y-6">
        <DadosPessoais p={p} />
        {p.entidade ? (
          <NaEntidade p={p} />
        ) : (
          <p className="rounded-xl border border-linha bg-superficie px-5 py-4 text-sm text-cinza">
            Ainda não pertences a nenhuma entidade. Quando alguém te der uma função, ela aparece aqui.
          </p>
        )}
        <NoutrasEntidades p={p} />
        <PalavraPasse p={p} />
      </div>
    </div>
  );
}
