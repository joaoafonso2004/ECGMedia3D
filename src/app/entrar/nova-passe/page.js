'use client';

/**
 * Escolher uma palavra-passe nova, depois do link de recuperação.
 *
 * O link do email passa por /auth/callback, que o troca por uma sessão e
 * manda para aqui. Sem essa sessão (o link expirou, já foi usado ou foi
 * aberto noutro browser), a página pede outro link. Depois de mudar a
 * palavra-passe, as sessões abertas noutros dispositivos terminam: se
 * alguém tinha entrado com a palavra-passe antiga, deixa de ter acesso.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { avisoDaNovaPasse, erroNovaPasse } from '@/lib/conta';
import { MIN_PALAVRA_PASSE } from '@/lib/perfil';
import { Aviso, BOTAO, CAMPO, EcraEntrada, ROTULO } from '../pecas';

export default function NovaPassePage() {
  const t = useTranslations('site.entrada.novaPasse');
  const router = useRouter();
  const [estado, setEstado] = useState('a_ver'); // a_ver · sem_sessao · pronto · mudada
  const [form, setForm] = useState({ nova: '', confirmar: '' });
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState(null);       // { chave, detalhe }

  useEffect(() => {
    let ativo = true;
    createSupabaseBrowser().auth.getUser().then(({ data: { user } }) => {
      if (ativo) setEstado(user ? 'pronto' : 'sem_sessao');
    });
    return () => { ativo = false; };
  }, []);

  const mudar = campo => e => { setForm(f => ({ ...f, [campo]: e.target.value })); setErro(null); };

  async function guardar(e) {
    e.preventDefault();
    const problema = erroNovaPasse(form);
    if (problema) { setErro({ chave: problema }); return; }
    setAGuardar(true);
    setErro(null);
    const sb = createSupabaseBrowser();
    const { error } = await sb.auth.updateUser({ password: form.nova });
    if (error) {
      const chave = avisoDaNovaPasse(error);
      if (chave === 'semSessao') setEstado('sem_sessao');
      else setErro({ chave, detalhe: error.message });
      setAGuardar(false);
      return;
    }
    // Termina as sessões dos outros dispositivos (esta continua)
    await sb.auth.signOut({ scope: 'others' }).catch(() => {});
    setEstado('mudada');
    router.push('/painel');
    router.refresh();
  }

  if (estado === 'sem_sessao') {
    return (
      <EcraEntrada titulo={t('titulo')} texto={t('texto', { n: MIN_PALAVRA_PASSE })}>
        <div className="mt-6 space-y-4">
          <Aviso tipo="erro">{t('avisos.semSessao')}</Aviso>
          <Link href="/entrar" className={`${BOTAO} inline-flex items-center justify-center`}>{t('pedirOutro')}</Link>
        </div>
      </EcraEntrada>
    );
  }

  const campo = (chave, rotulo) => (
    <div>
      <label htmlFor={`nova-passe-${chave}`} className={ROTULO}>{rotulo}</label>
      <input
        id={`nova-passe-${chave}`}
        type="password"
        required
        minLength={MIN_PALAVRA_PASSE}
        autoComplete="new-password"
        value={form[chave]}
        onChange={mudar(chave)}
        disabled={estado !== 'pronto'}
        className={CAMPO}
      />
    </div>
  );

  return (
    <EcraEntrada titulo={t('titulo')} texto={t('texto', { n: MIN_PALAVRA_PASSE })}>
      <form onSubmit={guardar} className="mt-6 space-y-4">
        {campo('nova', t('nova'))}
        {campo('confirmar', t('confirmar'))}

        {erro && <Aviso tipo="erro">{t(`avisos.${erro.chave}`, { n: MIN_PALAVRA_PASSE, erro: erro.detalhe ?? '' })}</Aviso>}
        {estado === 'mudada' && <Aviso tipo="ok">{t('avisos.mudada')}</Aviso>}

        <button type="submit" disabled={estado !== 'pronto' || aGuardar} className={BOTAO}>
          {aGuardar ? t('aGuardar') : t('guardar')}
        </button>
      </form>
    </EcraEntrada>
  );
}
