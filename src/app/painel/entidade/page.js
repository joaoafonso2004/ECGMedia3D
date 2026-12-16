'use client';

/**
 * Dados da entidade: o nome (quem tem gerir_entidade) e, só para o
 * administrador da plataforma, o endereço (slug) e o tipo. Mostra também
 * quanto tem. Criar e apagar entidades fica em Plataforma → Entidades.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { contar } from '@/lib/terminologia';
import { erroEntidade, paraSlug } from '@/lib/estrutura';
import { Campo, inputCls, useAviso } from '@/components/tipos/ui';
import { BotoesForm, Cabecalho, EstadoDados, Pagina, Restrito, semErro, useDados } from '@/components/painel/Pagina';
import { usePainel } from '../PainelContexto';

async function buscar(idEntidade, superadmin) {
  const sb = createSupabaseBrowser();
  const programas = semErro(await sb.from('programa').select('id_programa').eq('id_entidade', idEntidade));
  const ids = programas.map(p => p.id_programa);
  const contarModulos = ids.length
    ? await sb.from('modulo').select('id_modulo', { count: 'exact', head: true }).in('id_programa', ids)
    : { count: 0 };
  const contarMembros = await sb.from('membros_entidade').select('id_membro', { count: 'exact', head: true }).eq('id_entidade', idEntidade);
  const tipos = superadmin ? semErro(await sb.from('tipos_entidade').select('slug, nome').order('nome')) : [];
  return { nProgramas: ids.length, nModulos: contarModulos.count ?? 0, nMembros: contarMembros.count ?? 0, tipos };
}

export default function EntidadePage() {
  return <Restrito item="entidade"><Entidade /></Restrito>;
}

function Entidade() {
  const texto = useTranslations('painel.entidade');
  const geral = useTranslations('painel.geral');
  const validar = useTranslations('painel.validar');
  const p = usePainel();
  const t = p.termos;
  const e = p.entidade;
  const [dados] = useDados(() => buscar(e.id_entidade, p.superadmin), [e.id_entidade, p.superadmin]);
  const [campos, setCampos] = useState({ nome: e.nome, slug: e.slug, tipo: e.tipo ?? '' });
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);
  const [aviso, avisar] = useAviso();
  const mudar = k => ev => { setCampos(c => ({ ...c, [k]: ev.target.value })); setErro(''); };
  const sujo = campos.nome !== e.nome || campos.slug !== e.slug || campos.tipo !== (e.tipo ?? '');

  async function guardar(ev) {
    ev.preventDefault();
    const problema = erroEntidade(campos, validar);
    if (problema) { setErro(problema); return; }
    setAGuardar(true);
    const linha = p.superadmin
      ? { nome: campos.nome.trim(), slug: paraSlug(campos.slug), tipo: campos.tipo }
      : { nome: campos.nome.trim() };
    const { data, error } = await createSupabaseBrowser().from('entidade').update(linha).eq('id_entidade', e.id_entidade).select('slug');
    setAGuardar(false);
    if (error) { setErro(error.code === '23505' ? texto('jaHaEndereco') : error.message); return; }
    if (!data?.length) { setErro(texto('semPermissao')); return; }
    avisar(texto('guardados'));
    await p.mudarEntidade(data[0].slug);
  }

  return (
    <Pagina largura="max-w-3xl">
      {aviso}
      <Cabecalho titulo={t.entidade.singular} descricao={texto('descricao', { entidade: e.nome })}>
        <Link href={`/${e.slug}`} className="botao" target="_blank">{geral('verNoSite')} ↗</Link>
      </Cabecalho>

      <EstadoDados dados={dados}>
        <p className="mt-6 text-sm text-cinza">
          {[contar(t.programa, dados?.nProgramas ?? 0), contar(t.modulo, dados?.nModulos ?? 0), texto('membros', { n: dados?.nMembros ?? 0 })].join(' · ')}
        </p>
      </EstadoDados>

      <form onSubmit={guardar} className="mt-6 space-y-4 rounded-xl border border-linha bg-superficie p-5">
        <Campo rotulo={geral('nome')} htmlFor="ent-nome">
          <input id="ent-nome" value={campos.nome} onChange={mudar('nome')} className={inputCls} required maxLength={200} />
        </Campo>
        {p.superadmin ? (
          <>
            <Campo rotulo={texto('endereco')} htmlFor="ent-slug" ajuda={texto('enderecoAjuda', { endereco: paraSlug(campos.slug) || '…' })}>
              <input id="ent-slug" value={campos.slug} onChange={mudar('slug')} className={inputCls} required maxLength={60} />
            </Campo>
            <Campo rotulo={texto('tipo')} htmlFor="ent-tipo" ajuda={texto('tipoAjuda')}>
              <select id="ent-tipo" value={campos.tipo} onChange={mudar('tipo')} className={inputCls}>
                {!campos.tipo && <option value="" disabled>{texto('semTipo')}</option>}
                {(dados?.tipos ?? []).map(tp => <option key={tp.slug} value={tp.slug}>{tp.nome}</option>)}
              </select>
            </Campo>
          </>
        ) : (
          <p className="text-xs text-cinza">{texto('soAdmin', { endereco: e.slug, tipo: p.tipo ? p.nomeDoTipo : '', comTipo: p.tipo ? 'sim' : 'nao' })}</p>
        )}
        {sujo || erro ? <BotoesForm onCancelar={() => { setCampos({ nome: e.nome, slug: e.slug, tipo: e.tipo ?? '' }); setErro(''); }} aGuardar={aGuardar} erro={erro} /> : null}
      </form>
    </Pagina>
  );
}
