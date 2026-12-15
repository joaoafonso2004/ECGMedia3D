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
  const p = usePainel();
  const router = useRouter();
  const [dados, recarregar] = useDados(() => buscar(), []);
  const [texto, setTexto] = useState('');
  const [nova, setNova] = useState(false);
  const [apagar, setApagar] = useState(null);
  const [aviso, avisar] = useAviso();

  if (!p.superadmin) {
    return <Pagina largura="max-w-3xl"><Aviso>Só o administrador da plataforma gere as entidades.</Aviso></Pagina>;
  }

  const nomeTipo = slug => dados?.tipos?.find(t => t.slug === slug)?.nome ?? (slug ? slug : 'Sem tipo');
  const filtradas = (dados?.entidades ?? []).filter(e => !texto || [e.nome, e.slug].some(v => normalizar(v).includes(normalizar(texto))));

  async function abrir(e, pagina = '/painel') {
    await p.mudarEntidade(e.slug);
    router.push(pagina);
  }

  async function apagarEntidade(e) {
    const { data, error } = await createSupabaseBrowser().from('entidade').delete().eq('id_entidade', e.id_entidade).select('id_entidade');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('Não foi possível apagar a entidade.');
    avisar(`${e.nome} apagada.`);
    recarregar();
    p.recarregar();
  }

  return (
    <Pagina>
      {aviso}
      <Cabecalho titulo="Entidades" descricao="Todas as entidades da plataforma. Abre uma para a gerir no painel.">
        <button type="button" onClick={() => setNova(true)} className="botao-acao">+ Nova entidade</button>
      </Cabecalho>

      <EstadoDados dados={dados}>
        <div className="mt-6"><Procura valor={texto} onChange={setTexto} rotulo="Procurar por nome ou endereço" /></div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-linha bg-superficie">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-linha text-left text-xs text-cinza">
                <th className="px-4 py-2.5 font-medium">Entidade</th>
                <th className="px-4 py-2.5 font-medium">Tipo</th>
                <th className="px-4 py-2.5 font-medium">Programas</th>
                <th className="px-4 py-2.5 font-medium">Membros</th>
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
                    <button type="button" onClick={() => abrir(e)} className="botao h-8 text-[13px]">Abrir</button>
                    <button type="button" onClick={() => abrir(e, '/painel/entidade')} className="botao ml-2 h-8 text-[13px]">Editar</button>
                    <button type="button" onClick={() => setApagar(e)} className="botao ml-2 h-8 text-[13px] text-ecgm-r">Apagar</button>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-cinza">Nada encontrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </EstadoDados>

      {nova && (
        <FormNova
          tipos={dados?.tipos ?? []}
          onClose={() => setNova(false)}
          onCriada={async e => { setNova(false); avisar(`${e.nome} criada.`); recarregar(); await p.recarregar(); }}
        />
      )}
      {apagar && (
        <Confirmar titulo="Apagar entidade" onConfirmar={() => apagarEntidade(apagar)} onClose={() => setApagar(null)}>
          <p>Apagar <b>{apagar.nome}</b>?</p>
          <p>Apagam-se também os {apagar.nProgramas} programas (com os módulos, projetos e conteúdos oficiais), as funções e as ligações dos {apagar.nMembros} membros. As contas e os trabalhos das pessoas ficam. Não se pode desfazer.</p>
        </Confirmar>
      )}
    </Pagina>
  );
}

function FormNova({ tipos, onClose, onCriada }) {
  // Por fazer (bloco 3c): o resto dos textos desta página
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
    const linha = { nome: campos.nome.trim(), slug: paraSlug(campos.slug), tipo: campos.tipo || null };
    const { data, error } = await createSupabaseBrowser().from('entidade').insert(linha).select('id_entidade, nome, slug');
    if (error || !data?.length) {
      setErro(error?.code === '23505' ? 'Já há uma entidade com este endereço.' : error?.message ?? 'Não foi possível criar.');
      setAGuardar(false);
      return;
    }
    onCriada(data[0]);
  }

  return (
    <Modal titulo="Nova entidade" onClose={aGuardar ? () => {} : onClose}>
      <form onSubmit={guardar} className="space-y-4">
        <Campo rotulo="Nome" htmlFor="ne-nome">
          <input id="ne-nome" value={campos.nome} onChange={mudar('nome')} className={inputCls} required maxLength={200} autoFocus />
        </Campo>
        <Campo rotulo="Endereço" htmlFor="ne-slug" ajuda={`O site fica em /${paraSlug(campos.slug) || '…'}.`}>
          <input id="ne-slug" value={campos.slug} onChange={mudar('slug')} className={inputCls} required maxLength={60} />
        </Campo>
        <Campo rotulo="Tipo de entidade" htmlFor="ne-tipo" ajuda="O tipo dá os termos, as funções e as partes do painel.">
          <select id="ne-tipo" value={campos.tipo} onChange={mudar('tipo')} className={inputCls}>
            <option value="">Sem tipo</option>
            {tipos.map(t => <option key={t.slug} value={t.slug}>{t.nome}</option>)}
          </select>
        </Campo>
        <BotoesForm onCancelar={onClose} aGuardar={aGuardar} erro={erro} rotulo="Criar" />
      </form>
    </Modal>
  );
}
