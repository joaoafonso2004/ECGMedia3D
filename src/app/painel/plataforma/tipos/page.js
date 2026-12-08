'use client';

/**
 * Tipos de entidade (Escola, Hospital, Empresa…) e presets.
 * "Novo tipo" cria uma cópia independente de um preset (aplicar_preset),
 * que depois se edita à vontade no editor do tipo.
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { resolverTermos } from '@/lib/terminologia';
import { dadosDoPreset, slugTipo, slugTipoValido } from '@/lib/tipos';
import { Campo, inputCls, Modal, Aviso, useSuperadmin } from '@/components/tipos/ui';

const COLUNAS_TERMOS = 'tipo_entidade, id_entidade, idioma, chave, singular, plural, genero';

/** "Escola › Curso › Disciplina › Projeto" */
function hierarquia(t) {
  return [t.entidade, t.programa, t.modulo, t.projeto].map(x => x?.singular).filter(Boolean).join(' › ');
}

function Funcoes({ nomes }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Funções">
      {nomes.map(({ nome, base }) => (
        <li key={nome} className={`rounded-full px-2.5 py-0.5 text-xs ${base ? 'bg-acao/10 text-acao' : 'bg-mosaico text-tinta-2'}`}>
          {nome}
        </li>
      ))}
    </ul>
  );
}

export default function TiposPage() {
  const router = useRouter();
  const superadmin = useSuperadmin();
  const [estado, setEstado] = useState('a-carregar');
  const [erro, setErro] = useState('');
  const [tipos, setTipos] = useState([]);
  const [funcoes, setFuncoes] = useState([]);
  const [linhas, setLinhas] = useState([]);
  const [entidades, setEntidades] = useState([]);
  const [presets, setPresets] = useState([]);
  const [novo, setNovo] = useState(null); // null | { preset }

  const buscar = useCallback(async () => {
    const sb = createSupabaseBrowser();
    const r = await Promise.all([
      sb.from('tipos_entidade').select('id_tipo, slug, nome, descricao').order('nome'),
      sb.from('funcoes').select('id_tipo, slug, nivel, e_base'),
      sb.from('terminologia').select(COLUNAS_TERMOS).is('id_entidade', null),
      sb.from('entidade').select('tipo'),
      sb.from('presets').select('slug, nome, descricao, dados').order('nome'),
    ]);
    const falhou = r.find(x => x.error);
    if (falhou) return { erro: falhou.error.message };
    return { tipos: r[0].data, funcoes: r[1].data, linhas: r[2].data, entidades: r[3].data, presets: r[4].data };
  }, []);

  const aplicar = useCallback(r => {
    if (r.erro) { setErro(r.erro); setEstado('erro'); return; }
    setTipos(r.tipos);
    setFuncoes(r.funcoes);
    setLinhas(r.linhas);
    setEntidades(r.entidades);
    setPresets(r.presets);
    setEstado('pronto');
  }, []);

  useEffect(() => {
    if (superadmin) buscar().then(aplicar);
  }, [superadmin, buscar, aplicar]);

  // Vindo de um preset ("Criar um tipo com este preset"): abre o "Novo tipo" com ele escolhido
  useEffect(() => {
    const pedido = new URLSearchParams(window.location.search).get('novo');
    if (!pedido || estado !== 'pronto') return;
    window.history.replaceState(null, '', '/painel/plataforma/tipos');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- abre o modal pedido no endereço, uma vez
    setNovo({ preset: presets.some(p => p.slug === pedido) ? pedido : 'vazio' });
  }, [estado, presets]);

  const resumoTipos = useMemo(() => tipos.map(t => {
    const termos = resolverTermos(linhas, { tipo: t.slug }, 'pt');
    const doTipo = funcoes.filter(f => f.id_tipo === t.id_tipo).sort((a, b) => b.nivel - a.nivel);
    return {
      ...t,
      hierarquia: hierarquia(termos),
      funcoes: doTipo.map(f => ({ nome: termos[`funcao.${f.slug}`]?.singular ?? f.slug, base: f.e_base })),
      entidades: entidades.filter(e => e.tipo === t.slug).length,
    };
  }), [tipos, funcoes, linhas, entidades]);

  const resumoPresets = useMemo(() => presets.map(p => {
    const d = dadosDoPreset(p.dados, linhas.filter(l => l.tipo_entidade == null));
    return {
      ...p,
      hierarquia: hierarquia(d.termos.pt),
      funcoes: d.funcoes.map(f => ({ nome: f.termos.pt.singular || f.slug, base: f.e_base })),
    };
  }), [presets, linhas]);

  if (superadmin === null || (superadmin && estado === 'a-carregar')) {
    return <div className="p-8 text-sm text-cinza">A carregar…</div>;
  }
  if (!superadmin) {
    return <div className="mx-auto max-w-3xl p-4 sm:p-8"><Aviso>Só o administrador da plataforma gere os tipos de entidade.</Aviso></div>;
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-tinta">Tipos de entidade</h1>
          <p className="mt-1 max-w-2xl text-sm text-cinza">
            Cada tipo tem o seu vocabulário, as suas funções (com as permissões) e as partes do painel que usa.
            Todas as entidades do mesmo tipo seguem-no.
          </p>
        </div>
        <button type="button" className="botao-acao" onClick={() => setNovo({ preset: 'vazio' })}>+ Novo tipo</button>
      </div>

      {estado === 'erro' && <div className="mt-6"><Aviso tipo="erro">Não foi possível carregar os tipos: {erro}</Aviso></div>}

      <section className="mt-8" aria-labelledby="titulo-tipos">
        <h2 id="titulo-tipos" className="sr-only">Tipos</h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {resumoTipos.map(t => (
            <li key={t.slug}>
              <Link
                href={`/painel/plataforma/tipos/${t.slug}`}
                className="flex h-full flex-col gap-3 rounded-xl border border-linha bg-superficie p-5 transition hover:border-linha-2 hover:shadow-sm"
              >
                <div>
                  <p className="text-base font-semibold text-tinta">{t.nome}</p>
                  <p className="mt-0.5 text-xs text-cinza">{t.hierarquia}</p>
                </div>
                {t.descricao && <p className="text-sm text-tinta-2">{t.descricao}</p>}
                <Funcoes nomes={t.funcoes} />
                <p className="mt-auto pt-1 text-xs text-cinza">
                  {t.entidades === 0 ? 'Nenhuma entidade' : t.entidades === 1 ? '1 entidade' : `${t.entidades} entidades`}
                  {' · '}{t.funcoes.length === 1 ? '1 função' : `${t.funcoes.length} funções`}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12" aria-labelledby="titulo-presets">
        <h2 id="titulo-presets" className="text-lg font-semibold text-tinta">Presets</h2>
        <p className="mt-1 max-w-2xl text-sm text-cinza">
          Modelos prontos para os tipos mais comuns. Ao criar um tipo, o preset é copiado: depois muda-se à vontade,
          sem mexer no preset. No editor de um tipo, «Guardar como preset» cria um preset novo.
        </p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {resumoPresets.map(p => (
            <li key={p.slug} className="flex flex-col gap-3 rounded-xl border border-dashed border-linha-2 bg-superficie/60 p-5">
              <div>
                <p className="text-base font-semibold text-tinta">{p.nome}</p>
                <p className="mt-0.5 text-xs text-cinza">{p.hierarquia}</p>
              </div>
              {p.descricao && <p className="text-sm text-tinta-2">{p.descricao}</p>}
              <Funcoes nomes={p.funcoes} />
              <div className="mt-auto flex gap-2 pt-1">
                <button type="button" className="botao h-9 text-[13.5px]" onClick={() => setNovo({ preset: p.slug })}>Usar</button>
                <Link href={`/painel/plataforma/presets/${p.slug}`} className="botao h-9 text-[13.5px]">Editar</Link>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {novo && (
        <ModalNovoTipo
          presets={resumoPresets}
          tipos={tipos}
          presetInicial={novo.preset}
          onClose={() => setNovo(null)}
          onCriado={slug => router.push(`/painel/plataforma/tipos/${slug}`)}
        />
      )}
    </div>
  );
}

/* ─── Novo tipo ─────────────────────────────────────────────────── */

function ModalNovoTipo({ presets, tipos, presetInicial, onClose, onCriado }) {
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [preset, setPreset] = useState(presetInicial);
  const [erro, setErro] = useState('');
  const [aCriar, setACriar] = useState(false);

  const slug = slugTipo(nome);
  const repetido = tipos.some(t => t.slug === slug);

  async function criar(e) {
    e.preventDefault();
    if (!nome.trim()) { setErro('Indica o nome do tipo.'); return; }
    if (!slugTipoValido(slug)) { setErro('O nome tem de ter pelo menos uma letra ou um número.'); return; }
    if (repetido) { setErro('Já existe um tipo com este nome.'); return; }
    setACriar(true);
    const { error } = await createSupabaseBrowser().rpc('aplicar_preset', {
      p_preset: preset, p_slug: slug, p_nome: nome.trim(), p_descricao: descricao.trim() || null,
    });
    if (error) { setACriar(false); setErro(error.message); return; }
    onCriado(slug);
  }

  return (
    <Modal titulo="Novo tipo de entidade" onClose={onClose} largura="max-w-2xl">
      <form onSubmit={criar} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Nome" htmlFor="novo-nome" ajuda={nome.trim() ? `Identificador: ${slug || '—'}` : 'ex.: Associação, Biblioteca municipal'}>
            <input
              id="novo-nome"
              autoFocus
              className={inputCls + (repetido ? ' !border-ecgm-r/50' : '')}
              value={nome}
              maxLength={60}
              onChange={e => { setNome(e.target.value); setErro(''); }}
            />
          </Campo>
          <Campo rotulo="Descrição (opcional)" htmlFor="novo-descricao">
            <input id="novo-descricao" className={inputCls} value={descricao} maxLength={200} onChange={e => setDescricao(e.target.value)} />
          </Campo>
        </div>

        <fieldset>
          <legend className="mb-2 text-xs font-medium text-cinza">Começar a partir de</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {presets.map(p => (
              <label
                key={p.slug}
                className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 transition
                  ${preset === p.slug ? 'border-acao bg-acao/5' : 'border-linha hover:border-linha-2'}`}
              >
                <input
                  type="radio"
                  name="preset"
                  value={p.slug}
                  checked={preset === p.slug}
                  onChange={() => setPreset(p.slug)}
                  className="mt-1 size-4 shrink-0 accent-[var(--color-acao)]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-tinta">{p.nome}</span>
                  <span className="block truncate text-xs text-cinza">{p.hierarquia}</span>
                  <span className="mt-1 block text-xs text-tinta-2">{p.funcoes.map(f => f.nome).join(' · ')}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-cinza">É feita uma cópia: depois mudas tudo no editor, sem mexer no preset.</p>
        </fieldset>

        {erro && <p className="text-sm text-ecgm-r">{erro}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" className="botao" onClick={onClose}>Cancelar</button>
          <button type="submit" className="botao-acao disabled:opacity-50" disabled={aCriar}>
            {aCriar ? 'A criar…' : 'Criar tipo'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
