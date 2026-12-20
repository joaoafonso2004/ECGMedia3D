'use client';

/**
 * Plataforma → Entidades (só o administrador da plataforma): todas as
 * entidades, criar uma nova (nome, endereço e tipo), abrir no painel e
 * apagar. Os dados de cada uma mudam-se na página da entidade.
 * Substitui /admin/entidades.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { erroEntidade, paraSlug } from '@/lib/estrutura';
import { normalizar } from '@/lib/trabalhos';
import { Aviso, Campo, inputCls, Modal, useAviso } from '@/components/tipos/ui';
import { BotoesForm, Cabecalho, Confirmar, EstadoDados, Pagina, Procura, semErro, useDados } from '@/components/painel/Pagina';
import { usePainel } from '../../PainelContexto';

async function buscar() {
  const sb = createSupabaseBrowser();
  const [entidades, tipos, programas, membros] = await Promise.all([
    sb.from('entidade').select('id_entidade, nome, slug, tipo').order('nome'),
    sb.from('tipos_entidade').select('slug, nome').order('nome'),
    sb.from('programa').select('id_entidade'),
    sb.from('membros_entidade').select('id_entidade'),
  ]);
  const conta = (linhas, id) => linhas.filter(l => l.id_entidade === id).length;
  const p = semErro(programas), m = semErro(membros);
  return {
    tipos: semErro(tipos),
    entidades: semErro(entidades).map(e => ({ ...e, nProgramas: conta(p, e.id_entidade), nMembros: conta(m, e.id_entidade) })),
  };
}

export default function EntidadesPage() {
  const t = useTranslations('plataforma.entidades');
  const geral = useTranslations('painel.geral');
  const p = usePainel();
  const router = useRouter();
  const [dados, recarregar] = useDados(() => buscar(), []);
  const [texto, setTexto] = useState('');
  const [nova, setNova] = useState(false);
  const [apagar, setApagar] = useState(null);
  const [aviso, avisar] = useAviso();

  if (!p.superadmin) {
    return <Pagina largura="max-w-3xl"><Aviso>{t('soAdmin')}</Aviso></Pagina>;
  }

  const nomeTipo = slug => dados?.tipos?.find(t => t.slug === slug)?.nome ?? (slug ? slug : t('semTipo'));
  const filtradas = (dados?.entidades ?? []).filter(e => !texto || [e.nome, e.slug].some(v => normalizar(v).includes(normalizar(texto))));

  async function abrir(e, pagina = '/painel') {
    await p.mudarEntidade(e.slug);
    router.push(pagina);
  }

  async function apagarEntidade(e) {
    const { data, error } = await createSupabaseBrowser().from('entidade').delete().eq('id_entidade', e.id_entidade).select('id_entidade');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error(t('naoApagou'));
    avisar(t('apagada', { nome: e.nome }));
    recarregar();
    p.recarregar();
  }

  return (
    <Pagina>
      {aviso}
      <Cabecalho titulo={t('titulo')} descricao={t('descricao')}>
        <button type="button" onClick={() => setNova(true)} className="botao-acao">{t('nova')}</button>
      </Cabecalho>

      <EstadoDados dados={dados}>
        <div className="mt-6"><Procura valor={texto} onChange={setTexto} rotulo={t('procurar')} /></div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-linha bg-superficie">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-linha text-left text-xs text-cinza">
                <th className="px-4 py-2.5 font-medium">{t('colunas.entidade')}</th>
                <th className="px-4 py-2.5 font-medium">{t('colunas.tipo')}</th>
                <th className="px-4 py-2.5 font-medium">{t('colunas.programas')}</th>
                <th className="px-4 py-2.5 font-medium">{t('colunas.membros')}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {filtradas.map(e => (
                <tr key={e.id_entidade} className="border-b border-linha last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium text-tinta">{e.nome}</p>
                    <p className="text-xs text-cinza">/{e.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-tinta-2">{nomeTipo(e.tipo)}</td>
                  <td className="px-4 py-3 text-tinta-2">{e.nProgramas}</td>
                  <td className="px-4 py-3 text-tinta-2">{e.nMembros}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <button type="button" onClick={() => abrir(e)} className="botao h-8 text-[13px]">{geral('abrir')}</button>
                    <button type="button" onClick={() => abrir(e, '/painel/entidade')} className="botao ml-2 h-8 text-[13px]">{geral('editar')}</button>
                    <button type="button" onClick={() => setApagar(e)} className="botao ml-2 h-8 text-[13px] text-ecgm-r">{geral('apagar')}</button>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-cinza">{geral('nadaEncontrado')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </EstadoDados>

      {nova && (
        <FormNova
          tipos={dados?.tipos ?? []}
          onClose={() => setNova(false)}
          onCriada={async e => { setNova(false); avisar(t('criada', { nome: e.nome })); recarregar(); await p.recarregar(); }}
        />
      )}
      {apagar && (
        <Confirmar titulo={t('apagarTitulo')} onConfirmar={() => apagarEntidade(apagar)} onClose={() => setApagar(null)}>
          <p>{geral.rich('apagarPergunta', { nome: apagar.nome, b: partes => <b>{partes}</b> })}</p>
          <p>{t('apagarAviso', { programas: apagar.nProgramas, membros: apagar.nMembros })}</p>
        </Confirmar>
      )}
    </Pagina>
  );
}

function FormNova({ tipos, onClose, onCriada }) {
  const t = useTranslations('plataforma.entidades');
  const geral = useTranslations('painel.geral');
  const validar = useTranslations('painel.validar');
  const [campos, setCampos] = useState({ nome: '', slug: '', tipo: tipos[0]?.slug ?? '' });
  const [slugMexido, setSlugMexido] = useState(false);
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);

  function mudar(k) {
    return e => {
      const v = e.target.value;
      if (k === 'slug') setSlugMexido(true);
      setCampos(c => ({ ...c, [k]: v, ...(k === 'nome' && !slugMexido ? { slug: paraSlug(v) } : {}) }));
      setErro('');
    };
  }

  async function guardar(e) {
    e.preventDefault();
    const problema = erroEntidade(campos, validar);
    if (problema) { setErro(problema); return; }
    setAGuardar(true);
    const linha = { nome: campos.nome.trim(), slug: paraSlug(campos.slug), tipo: campos.tipo };
    const { data, error } = await createSupabaseBrowser().from('entidade').insert(linha).select('id_entidade, nome, slug');
    if (error || !data?.length) {
      setErro(error?.code === '23505' ? t('jaExiste') : error?.message ?? t('naoCriou'));
      setAGuardar(false);
      return;
    }
    onCriada(data[0]);
  }

  return (
    <Modal titulo={t('novaTitulo')} onClose={aGuardar ? () => {} : onClose}>
      <form onSubmit={guardar} className="space-y-4">
        <Campo rotulo={geral('nome')} htmlFor="ne-nome">
          <input id="ne-nome" value={campos.nome} onChange={mudar('nome')} className={inputCls} required maxLength={200} autoFocus />
        </Campo>
        <Campo rotulo={t('endereco')} htmlFor="ne-slug" ajuda={t('enderecoAjuda', { slug: paraSlug(campos.slug) || '…' })}>
          <input id="ne-slug" value={campos.slug} onChange={mudar('slug')} className={inputCls} required maxLength={60} />
        </Campo>
        <Campo rotulo={t('tipoEntidade')} htmlFor="ne-tipo" ajuda={t('tipoAjuda')}>
          <select id="ne-tipo" value={campos.tipo} onChange={mudar('tipo')} className={inputCls}>
            {tipos.map(t => <option key={t.slug} value={t.slug}>{t.nome}</option>)}
          </select>
        </Campo>
        <BotoesForm onCancelar={onClose} aGuardar={aGuardar} erro={erro} rotulo={geral('criar')} />
      </form>
    </Modal>
  );
}
