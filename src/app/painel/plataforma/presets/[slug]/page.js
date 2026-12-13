'use client';

/**
 * Editar um preset (modelo de tipo de entidade). Usa o mesmo editor dos
 * tipos. Mudar um preset não muda os tipos já criados a partir dele.
 */

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { dadosDoPreset, dadosParaGuardar, validarDados, mesmosDados } from '@/lib/tipos';
import EditorTipo from '@/components/tipos/EditorTipo';
import { Campo, inputCls, Aviso, BarraGuardar, useSuperadmin, useAviso, useAvisoSaida } from '@/components/tipos/ui';
import { Confirmar } from '@/components/painel/Pagina';

export default function EditarPresetPage() {
  const { slug } = useParams();
  const router = useRouter();
  const superadmin = useSuperadmin();
  const [aviso, avisar] = useAviso();

  const [estado, setEstado] = useState('a-carregar');
  const [erroCarga, setErroCarga] = useState('');
  const [preset, setPreset] = useState(null);
  const [original, setOriginal] = useState(null);
  const [dados, setDados] = useState(null);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');

  const [separador, setSeparador] = useState('vocabulario');
  const [mostrarErros, setMostrarErros] = useState(false);
  const [aGuardar, setAGuardar] = useState(false);
  const [erroGuardar, setErroGuardar] = useState('');
  const [aApagar, setAApagar] = useState(false);

  const buscar = useCallback(async () => {
    const sb = createSupabaseBrowser();
    const [rp, rl] = await Promise.all([
      sb.from('presets').select('slug, nome, descricao, dados, atualizado_em').eq('slug', slug).maybeSingle(),
      sb.from('terminologia').select('tipo_entidade, id_entidade, idioma, chave, singular, plural, genero')
        .is('tipo_entidade', null).is('id_entidade', null),
    ]);
    if (rp.error || rl.error) return { erro: (rp.error ?? rl.error).message };
    if (!rp.data) return { naoExiste: true };
    return { preset: rp.data, dados: dadosDoPreset(rp.data.dados, rl.data) };
  }, [slug]);

  const aplicar = useCallback(r => {
    if (r.erro) { setErroCarga(r.erro); setEstado('erro'); return; }
    if (r.naoExiste) { setEstado('nao-existe'); return; }
    setPreset(r.preset);
    setOriginal(r.dados);
    setDados(r.dados);
    setNome(r.preset.nome);
    setDescricao(r.preset.descricao ?? '');
    setEstado('pronto');
  }, []);

  useEffect(() => {
    if (superadmin) buscar().then(aplicar);
  }, [superadmin, buscar, aplicar]);

  const erros = useMemo(() => {
    if (!dados) return [];
    const lista = validarDados(dados);
    if (!nome.trim()) lista.unshift({ onde: 'nome', mensagem: 'Indica o nome do preset.' });
    return lista;
  }, [dados, nome]);

  const sujo = !!preset && !!dados && (
    !mesmosDados(dados, original) || nome.trim() !== preset.nome || descricao.trim() !== (preset.descricao ?? '')
  );
  useAvisoSaida(sujo);

  async function guardar() {
    if (erros.length) {
      setMostrarErros(true);
      setErroGuardar(`Falta corrigir ${erros.length === 1 ? '1 coisa' : `${erros.length} coisas`} antes de guardar.`);
      if (erros[0].onde !== 'nome') setSeparador(erros[0].onde);
      return;
    }
    setAGuardar(true);
    setErroGuardar('');
    const { error } = await createSupabaseBrowser().rpc('guardar_preset', {
      p_slug: preset.slug,
      p_nome: nome.trim(),
      p_descricao: descricao.trim() || null,
      p_dados: dadosParaGuardar(dados),
    });
    setAGuardar(false);
    if (error) { setErroGuardar(error.message); return; }
    setMostrarErros(false);
    avisar('Preset guardado. Os tipos novos criados a partir dele já ficam assim.');
    aplicar(await buscar());
  }

  function descartar() {
    setDados(original);
    setNome(preset.nome);
    setDescricao(preset.descricao ?? '');
    setErroGuardar('');
    setMostrarErros(false);
  }

  /** Depois da confirmação (Confirmar): um erro fica na janela */
  async function apagar() {
    const { data, error } = await createSupabaseBrowser().from('presets').delete().eq('slug', preset.slug).select('slug');
    if (error || !data?.length) throw new Error(error?.message ?? 'Não foi possível apagar o preset.');
    router.push('/painel/plataforma/tipos');
  }

  if (superadmin === null || (superadmin && estado === 'a-carregar')) {
    return <div className="p-8 text-sm text-cinza">A carregar…</div>;
  }
  if (!superadmin) {
    return <div className="mx-auto max-w-3xl p-4 sm:p-8"><Aviso>Só o administrador da plataforma edita os presets.</Aviso></div>;
  }
  if (estado === 'nao-existe' || estado === 'erro') {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-8">
        <Aviso tipo={estado === 'erro' ? 'erro' : 'info'}>
          {estado === 'erro' ? `Não foi possível carregar o preset: ${erroCarga}` : `Não existe nenhum preset «${slug}».`}
        </Aviso>
        <Link href="/painel/plataforma/tipos" className="botao">← Tipos de entidade</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      {aviso}

      <Link href="/painel/plataforma/tipos" className="text-sm text-cinza transition hover:text-tinta">← Tipos de entidade</Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-cinza">Preset</p>
          <h1 className="text-2xl font-bold text-tinta">{nome.trim() || preset.nome}</h1>
          <p className="mt-1 max-w-2xl text-sm text-cinza">
            Um modelo para criar tipos de entidade. Mudar o preset não muda os tipos já criados a partir dele:
            cada tipo é uma cópia independente.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/painel/plataforma/tipos?novo=${preset.slug}`} className="botao">Criar um tipo com este preset</Link>
          {preset.slug !== 'vazio' && (
            <button type="button" className="botao hover:!border-ecgm-r hover:text-ecgm-r" onClick={() => setAApagar(true)}>Apagar preset</button>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-4 rounded-xl border border-linha bg-superficie p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
        <Campo rotulo="Nome do preset" htmlFor="preset-nome">
          <input
            id="preset-nome"
            className={inputCls + (mostrarErros && !nome.trim() ? ' !border-ecgm-r/50' : '')}
            value={nome}
            maxLength={60}
            onChange={e => setNome(e.target.value)}
          />
        </Campo>
        <Campo rotulo="Descrição (opcional)" htmlFor="preset-descricao">
          <input id="preset-descricao" className={inputCls} value={descricao} maxLength={200} onChange={e => setDescricao(e.target.value)} />
        </Campo>
        <Campo rotulo="Identificador">
          <p className="py-2 font-mono text-sm text-tinta-2">{preset.slug}</p>
        </Campo>
      </div>

      <div className="mt-8">
        <EditorTipo
          dados={dados}
          onChange={setDados}
          nomeTipo={nome.trim() || preset.nome}
          erros={mostrarErros ? erros : []}
          separador={separador}
          onSeparador={setSeparador}
        />
      </div>

      <BarraGuardar sujo={sujo} aGuardar={aGuardar} onGuardar={guardar} onDescartar={descartar} erro={erroGuardar} />

      {aApagar && (
        <Confirmar titulo="Apagar preset" onConfirmar={apagar} onClose={() => setAApagar(false)}>
          <p>Apagar o preset <b>{preset.nome}</b>?</p>
          <p>Os tipos já criados a partir dele ficam como estão. Não se pode desfazer.</p>
        </Confirmar>
      )}
    </div>
  );
}
