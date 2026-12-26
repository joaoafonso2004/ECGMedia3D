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
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { maiuscula, minuscula, osTermos, resolverTermos } from '@/lib/terminologia';
import { ondeVale } from '@/lib/painel';
import {
  MAX_NOME, MAX_NUMERO, MIN_PALAVRA_PASSE,
  erroDoNumero, estadoDoNumero, membroNaEntidade, normalizarNumero, numeroEParaMim,
  validarDados, validarNumero, validarPalavraPasse,
} from '@/lib/perfil';
import { Campo, inputCls } from '@/components/tipos/ui';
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
  const iniciais = ((partes[0]?.[0] ?? '?') + (partes.length > 1 ? partes.at(-1)[0] : '')).toUpperCase();
  return (
    <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-acao/10 text-lg font-semibold text-acao">
      {iniciais}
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

/* ─── Dados pessoais ──────────────────────────────────────────────── */

function DadosPessoais({ p }) {
  const texto = useTranslations('painel.perfil.dados');
  const doPerfil = useTranslations('painel.perfil');
  const validar = useTranslations('painel.perfil.validar');
  const geral = useTranslations('painel.geral');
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
      const { data: linha } = await sb.from('utilizadores').select('nome').eq('id_utilizadores', user.id).maybeSingle();
      // O email da conta só muda depois de confirmado; as listas de membros
      // leem-no da tabela utilizadores, por isso ela acompanha a conta.
      // A base de dados copia-o da conta (20261217_emails_privados.sql) e
      // não deixa ler a coluna, por isso escreve-se sem comparar.
      if (linha && user.email) {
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
    const novos = validarDados(form, validar);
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
        if (error) throw new Error(texto('erroNome', { erro: error.message }));
      }
      let emailPendente = conta.emailPendente;
      if (email.toLowerCase() !== conta.email.toLowerCase()) {
        // O link de confirmação volta por /auth/callback e abre o Perfil, que acerta o email na tabela
        const { data, error } = await sb.auth.updateUser(
          { email },
          { emailRedirectTo: `${window.location.origin}/auth/callback?next=/painel/perfil` },
        );
        if (error) throw new Error(texto('erroEmail', { erro: error.message }));
        emailPendente = data?.user?.new_email ?? email;
      }
      setConta(c => ({ ...c, nome, emailPendente }));
      setForm(null);
      setAviso({
        tipo: 'ok',
        texto: emailPendente !== conta.emailPendente
          ? texto('guardadoComEmail', { email: emailPendente })
          : doPerfil('guardado'),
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
      titulo={texto('titulo')}
      acao={conta && !form && <button type="button" onClick={editar} className="botao">{geral('editar')}</button>}
    >
      {!conta ? (
        <p className="text-sm text-cinza">{geral('aCarregar')}</p>
      ) : !form ? (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <Iniciais nome={conta.nome || conta.email} />
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-tinta">{conta.nome || texto('semNome')}</p>
              <p className="truncate text-sm text-cinza">{conta.email}</p>
              {conta.emailPendente && (
                <p className="mt-0.5 text-xs text-cinza">
                  {texto.rich('emailPendente', {
                    email: conta.emailPendente,
                    b: partes => <b className="font-medium text-tinta-2">{partes}</b>,
                  })}
                </p>
              )}
            </div>
          </div>
          <Aviso aviso={aviso} />
        </div>
      ) : (
        <form onSubmit={guardar} noValidate className="space-y-5">
          <Campo rotulo={texto('nome')} htmlFor={`${ids}-nome`}>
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
            rotulo={texto('email')}
            htmlFor={`${ids}-email`}
            ajuda={texto('emailAjuda')}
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
              {geral('cancelar')}
            </button>
            <button type="submit" disabled={aGuardar} className="botao-acao disabled:opacity-50">
              {aGuardar ? geral('aGuardar') : geral('guardar')}
            </button>
          </div>
        </form>
      )}
    </Cartao>
  );
}

/* ─── Na entidade: as funções e o número ──────────────────────────── */

function FuncoesNaEntidade({ p }) {
  const texto = useTranslations('painel.funcoes');
  const t = p.termos;
  if (p.papel.atribuicoes.length === 0) {
    const entidade = { entidade: minuscula(t.entidade.singular), genero: t.entidade.genero };
    return (
      <p className="text-sm text-cinza">
        {p.superadmin ? texto('administrador', entidade) : texto('nenhuma', entidade)}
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
  const texto = useTranslations('painel.perfil.numero');
  const validar = useTranslations('painel.perfil.validar');
  const erros = useTranslations('painel.erros');
  const geral = useTranslations('painel.geral');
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

  // "os alunos", "os profissionais de saúde"
  const base = t[`funcao.${p.funcaoBase}`];
  const pessoas = base ? osTermos(base) : geral('osMembros');
  const quem = texto('quemGere', { pessoas });
  const entidade = minuscula(t.entidade.singular);
  const privacidade = texto('privacidade', {
    pessoas, trabalhos: minuscula(t.trabalho.plural), entidade, genero: t.entidade.genero, generoNumero: termo.genero,
  });

  async function guardar(e) {
    e.preventDefault();
    const problema = validarNumero(valor, validar);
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
    if (error) { setAviso({ tipo: 'erro', texto: erroDoNumero(error, termo, validar, erros) }); return; }
    if (!data?.length) {
      setAviso({ tipo: 'erro', texto: texto('jaRegistado', { numero: nomeNumero, genero: termo.genero }) });
      return;
    }
    setValor('');
    setAviso({ tipo: 'ok', texto: texto('guardado', { numero: maiuscula(nomeNumero), genero: termo.genero }) });
    p.recarregar();
  }

  if (estado === 'sem_ligacao') {
    return (
      <p className="text-sm text-cinza">
        {texto('semLigacao', { entidade, numero: nomeNumero, genero: t.entidade.genero })}
      </p>
    );
  }

  if (estado === 'registado') {
    return (
      <div className="space-y-2">
        <dl><Dado rotulo={termo.singular}><span className="font-semibold tabular-nums">{numero}</span></Dado></dl>
        <p className="text-xs text-cinza">
          {texto('seErrado', { quem, genero: termo.genero })} {privacidade}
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
          <span>{texto('pede', { entidade, numero: nomeNumero, genero: t.entidade.genero, generoNumero: termo.genero })}</span>
        </p>
      )}
      <Campo
        rotulo={estado === 'opcional' ? texto('opcional', { numero: termo.singular }) : termo.singular}
        htmlFor={`${ids}-numero`}
        ajuda={`${texto('ajuda', { quem, genero: termo.genero })} ${privacidade}`}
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
            placeholder={texto('exemplo')}
            className={`${inputCls} h-10 max-w-[220px] flex-1 tabular-nums`}
          />
          <button type="submit" disabled={aGuardar} className="botao-acao disabled:opacity-50">
            {aGuardar ? geral('aGuardar') : geral('guardar')}
          </button>
        </div>
        {erro && <p id={`${ids}-numero-erro`} className="mt-1.5 text-xs text-ecgm-r">{erro}</p>}
      </Campo>
      <Aviso aviso={aviso} />
    </form>
  );
}

function NaEntidade({ p }) {
  const texto = useTranslations('painel.perfil');
  const ids = useId();
  const t = p.termos;
  // Um número que já esteja registado mostra-se sempre
  const comNumero = Boolean(normalizarNumero(membroNaEntidade(p.membros, p.entidade.id_entidade)?.identificador))
    || numeroEParaMim(t.identificador, t[`funcao.${p.funcaoBase}`], p.papel.atribuicoes.some(a => a.funcao.e_base));
  return (
    <Cartao id={`${ids}-titulo`} titulo={p.entidade.nome} subtitulo={p.nomeDoTipo}>
      <div className="space-y-6">
        <div>
          <h3 className="mb-2 text-xs font-medium text-cinza">{texto('funcoes')}</h3>
          <FuncoesNaEntidade p={p} />
        </div>
        {comNumero && (
          <div className="border-t border-linha pt-5">
            <h3 className="sr-only">{t.identificador.singular}</h3>
            <NumeroDoMembro p={p} />
          </div>
        )}
      </div>
    </Cartao>
  );
}

/** As outras entidades onde a pessoa é membro, com o número em cada uma */
function NoutrasEntidades({ p }) {
  const texto = useTranslations('painel.perfil.outras');
  const geral = useTranslations('painel.geral');
  const ids = useId();
  const outras = p.membros
    .filter(m => Number(m.id_entidade) !== Number(p.entidade?.id_entidade))
    .map(m => ({ membro: m, entidade: p.entidades.find(e => Number(e.id_entidade) === Number(m.id_entidade)) }))
    .filter(o => o.entidade);
  if (outras.length === 0) return null;

  return (
    <Cartao id={`${ids}-titulo`} titulo={texto('titulo')} subtitulo={texto('descricao')}>
      <ul className="divide-y divide-linha">
        {outras.map(({ membro, entidade }) => {
          const termo = resolverTermos(p.linhas, entidade, p.idioma).identificador;
          const numero = normalizarNumero(membro.identificador);
          return (
            <li key={entidade.id_entidade} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="font-medium text-tinta">{entidade.nome}</p>
                <p className="text-sm text-cinza">
                  {termo.singular}: {numero ? <span className="tabular-nums text-tinta-2">{numero}</span> : texto('nenhum', { genero: termo.genero })}
                </p>
              </div>
              <button type="button" onClick={() => p.mudarEntidade(entidade.slug)} className="botao">{geral('abrir')}</button>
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
  const texto = useTranslations('painel.perfil.palavraPasse');
  const validar = useTranslations('painel.perfil.validar');
  const ids = useId();
  const [form, setForm] = useState(VAZIA);
  const [aGuardar, setAGuardar] = useState(false);
  const [aviso, setAviso] = useState(null);
  const mudar = campo => e => { setForm(f => ({ ...f, [campo]: e.target.value })); setAviso(null); };

  async function guardar(e) {
    e.preventDefault();
    const problema = validarPalavraPasse(form, validar);
    if (problema) { setAviso({ tipo: 'erro', texto: problema }); return; }
    setAGuardar(true);
    setAviso(null);
    const sb = createSupabaseBrowser();
    try {
      // Confirma a palavra-passe atual antes de a trocar
      const { error: errAtual } = await sb.auth.signInWithPassword({ email: p.utilizador.email, password: form.atual });
      if (errAtual) throw new Error(texto('atualErrada'));
      const { error } = await sb.auth.updateUser({ password: form.nova });
      if (error) throw new Error(texto('erro', { erro: error.message }));
      setForm(VAZIA);
      setAviso({ tipo: 'ok', texto: texto('mudada') });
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
    <Cartao id={`${ids}-titulo`} titulo={texto('titulo')}>
      <form onSubmit={guardar} noValidate className="space-y-4">
        {/* Para o gestor de palavras-passe do browser saber de que conta é */}
        <input type="email" name="username" autoComplete="username" value={p.utilizador.email} readOnly hidden />
        {campo('atual', texto('atual'), 'current-password')}
        <div className="grid gap-4 sm:grid-cols-2">
          {campo('nova', texto('nova'), 'new-password', texto('minimo', { n: MIN_PALAVRA_PASSE }))}
          {campo('confirmar', texto('confirmar'), 'new-password')}
        </div>
        <Aviso aviso={aviso} />
        <div className="flex justify-end border-t border-linha pt-4">
          <button type="submit" disabled={aGuardar} className="botao-acao disabled:opacity-50">
            {aGuardar ? texto('aMudar') : texto('mudar')}
          </button>
        </div>
      </form>
    </Cartao>
  );
}

/* ─── Página ──────────────────────────────────────────────────────── */

export default function PainelPerfil() {
  const texto = useTranslations('painel.perfil');
  const estrutura = useTranslations('painel.estrutura');
  const p = usePainel();
  const t = p.termos;

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-tinta">{texto('titulo')}</h1>
      <p className="mt-1 text-sm text-cinza">
        {p.entidade
          ? texto('descricao', { entidade: minuscula(t.entidade.singular), genero: t.entidade.genero })
          : texto('descricaoSemEntidade')}
      </p>

      <div className="mt-6 space-y-6">
        <DadosPessoais p={p} />
        {p.entidade ? (
          <NaEntidade p={p} />
        ) : (
          <p className="rounded-xl border border-linha bg-superficie px-5 py-4 text-sm text-cinza">
            {estrutura('semEntidadeTexto')}
          </p>
        )}
        <NoutrasEntidades p={p} />
        <PalavraPasse p={p} />
      </div>
    </div>
  );
}
