'use client';

import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { MarcaRGB } from '@/components/SiteHeader';
import BotaoTema from '@/components/BotaoTema';
import SeletorIdioma from '@/components/SeletorIdioma';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { use, useState } from 'react';

const CAMPO =
  'h-11 w-full rounded-[10px] border border-linha-2 bg-superficie px-3.5 text-[15px] text-tinta ' +
  'placeholder:text-cinza focus:border-acao focus:outline-none focus:ring-3 focus:ring-acao/15';

const ROTULO = 'mb-1.5 block text-[13px] font-medium text-tinta-2';

// /auth/callback manda para aqui quando o link do email já não serve
const AVISOS_DO_LINK = {
  link: 'avisos.linkExpirado',
};

// Os erros do registo, pelo código que o Supabase devolve (o texto dele vem sempre em inglês)
const ERROS_DO_REGISTO = {
  user_already_exists: 'avisos.emailExiste',
  email_exists: 'avisos.emailExiste',
  email_address_invalid: 'avisos.emailInvalido',
  weak_password: 'avisos.palavraPasseFraca',
  over_email_send_rate_limit: 'avisos.muitosPedidos',
  over_request_rate_limit: 'avisos.muitosPedidos',
  signup_disabled: 'avisos.registoFechado',
};

export default function LoginPage({ searchParams }) {
  const { erro } = use(searchParams);
  const router = useRouter();
  const t = useTranslations('site.entrada');
  const [isRegister, setIsRegister] = useState(false);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  // Guardam a chave do texto, e não o texto: assim o aviso também muda de idioma
  const [error, setError] = useState(AVISOS_DO_LINK[erro] ?? '');
  const [detalheErro, setDetalheErro] = useState('');
  const [success, setSuccess] = useState('');

  function mudarModo(registo) {
    setIsRegister(registo);
    setError('');
    setSuccess('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    const supabase = createSupabaseBrowser();

    if (isRegister) {
      /* ─── FLUXO DE REGISTO ────────────────────────────────────────── */
      if (!nome.trim()) {
        setError('avisos.nomeObrigatorio');
        setLoading(false);
        return;
      }

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password: password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          // O nome vai com a conta: se o Supabase pedir confirmação por email,
          // o perfil só se cria depois, em /auth/callback, com este nome
          data: { nome: nome.trim() },
        }
      });

      if (signUpError) {
        setDetalheErro(signUpError.message);
        setError(ERROS_DO_REGISTO[signUpError.code] ?? 'avisos.registoFalhou');
        setLoading(false);
        return;
      }

      const authUser = signUpData?.user;
      if (!authUser) {
        setError('avisos.credenciais');
        setLoading(false);
        return;
      }

      // Sem sessão: o Supabase pede confirmação por email. O perfil cria-se
      // quando a pessoa abrir o link (/auth/callback).
      if (!signUpData.session) {
        setSuccess('avisos.confirmar');
        setLoading(false);
        return;
      }

      const { error: perfilError } = await supabase
        .from('utilizadores')
        .insert([{
          id_utilizadores: authUser.id,
          nome: nome.trim(),
          email: email.trim(),
          id_entidade: null
        }]);

      if (perfilError) {
        setDetalheErro(perfilError.message);
        setError('avisos.perfilFalhou');
        setLoading(false);
        return;
      }

      // As funções em cada entidade dão-se no painel (Membros); quem se regista começa sem nenhuma
      setSuccess('avisos.criada');
      router.push('/painel');
      router.refresh();

    } else {
      /* ─── FLUXO DE LOGIN ───────────────────────────────────────────── */
      const { error: authError, data: authData } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password,
      });

      if (authError) {
        if (authError.message.includes('Email not confirmed')) {
          setError('avisos.naoConfirmado');
        } else {
          setError('avisos.incorretos');
        }
        setLoading(false);
        return;
      }

      if (!authData?.user) {
        setError('avisos.semUtilizador');
        setLoading(false);
        return;
      }

      // Todos entram no painel; o menu sai das funções de cada um em cada entidade
      router.push('/painel');
      router.refresh();
    }
  }

  const titulo = isRegister ? t('criarConta') : t('entrar');

  return (
    <div className="flex min-h-dvh flex-col bg-papel text-tinta">
      <div className="contentor flex w-full items-center justify-between pt-5 md:pt-7">
        <Link href="/" className="inline-flex items-center gap-2 text-[15px] font-medium text-tinta-2 hover:text-tinta">
          <span aria-hidden="true">←</span> {t('voltar')}
        </Link>
        <div className="flex items-center gap-2.5">
          <SeletorIdioma />
          <BotaoTema />
        </div>
      </div>

      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-8 sm:items-center sm:pt-0">
        <div className="w-full max-w-[400px] rounded-2xl border border-linha bg-superficie p-6 shadow-[0_1px_2px_rgb(11_9_4/0.04),0_12px_32px_-12px_rgb(11_9_4/0.12)] sm:p-8">
          <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-tinta">
            <MarcaRGB />
            ECGMedia3D
          </Link>

          <h1 className="mt-5 text-[28px] font-semibold leading-tight tracking-tight">{titulo}</h1>
          <p className="mt-1 text-[15px] text-tinta-2">
            {isRegister
              ? t('textoCriar')
              : t('textoEntrar')}
          </p>

          <div role="group" aria-label={t('escolher')}
               className="mt-6 grid grid-cols-2 gap-1 rounded-[10px] border border-linha-2 bg-papel p-1">
            {[[false, t('entrar')], [true, t('criarConta')]].map(([registo, rotulo]) => (
              <button
                key={String(registo)}
                type="button"
                onClick={() => mudarModo(registo)}
                aria-pressed={isRegister === registo}
                className="h-9 rounded-[7px] text-[14.5px] font-medium text-tinta-2 transition-colors hover:text-tinta
                           aria-pressed:bg-tinta aria-pressed:text-papel"
              >
                {rotulo}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {isRegister && (
              <div>
                <label htmlFor="login-nome" className={ROTULO}>{t('nome')}</label>
                <input
                  id="login-nome"
                  type="text"
                  required
                  autoComplete="name"
                  value={nome}
                  onChange={e => setNome(e.target.value)}
                  placeholder={t('nomeExemplo')}
                  className={CAMPO}
                />
              </div>
            )}

            <div>
              <label htmlFor="login-email" className={ROTULO}>{t('email')}</label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={t('emailExemplo')}
                className={CAMPO}
              />
            </div>

            <div>
              <label htmlFor="login-password" className={ROTULO}>{t('palavraPasse')}</label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={isRegister ? 8 : undefined}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder={t('palavraPasse')}
                  aria-describedby={isRegister ? 'login-password-dica' : undefined}
                  className={`${CAMPO} pr-20`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-pressed={showPassword}
                  aria-controls="login-password"
                  className="absolute inset-y-1 right-1 rounded-[7px] px-3 text-[13px] font-medium text-tinta-2 hover:bg-papel hover:text-tinta"
                >
                  {showPassword ? t('ocultar') : t('ver')}
                </button>
              </div>
              {isRegister && (
                <p id="login-password-dica" className="mt-1.5 text-[13px] text-cinza">{t('minimo')}</p>
              )}
            </div>

            {error && (
              <div role="alert" className="flex gap-2.5 rounded-[10px] border border-ecgm-r/35 bg-ecgm-r/5 px-3.5 py-3 text-[14px] text-tinta">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
                     className="mt-px shrink-0 text-ecgm-r">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
                <p>{t(error, { erro: detalheErro })}</p>
              </div>
            )}

            {success && (
              <div role="status" className="flex gap-2.5 rounded-[10px] border border-ecgm-g/35 bg-ecgm-g/5 px-3.5 py-3 text-[14px] text-tinta">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
                     className="mt-px shrink-0 text-ecgm-g">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
                <p>{t(success)}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="h-11 w-full rounded-[10px] bg-acao text-[15px] font-medium text-white transition-colors
                         hover:bg-acao-escuro disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (isRegister ? t('aCriar') : t('aEntrar')) : titulo}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
