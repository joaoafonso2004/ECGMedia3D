'use client';

/**
 * Editar um tipo de entidade: nome, vocabulário, funções, partes do painel
 * e pré-visualização. Grava tudo de uma vez (guardar_tipo, na base de dados).
 */

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { dadosDoTipo, dadosParaGuardar, validarDados, mesmosDados, slugTipo, slugTipoValido } from '@/lib/tipos';
import EditorTipo from '@/components/tipos/EditorTipo';
import {
  Campo, inputCls, Modal, Aviso, BarraGuardar, useSuperadmin, useAviso, useAvisoSaida,
} from '@/components/tipos/ui';
import { Confirmar } from '@/components/painel/Pagina';

const COLUNAS_TERMOS = 'tipo_entidade, id_entidade, idioma, chave, singular, plural, genero';

export default function EditarTipoPage() {
  const { slug } = useParams();
  const router = useRouter();
  const superadmin = useSuperadmin();
  const [aviso, avisar] = useAviso();

  const [estado, setEstado] = useState('a-carregar'); // a-carregar | nao-existe | erro | pronto
  const [erroCarga, setErroCarga] = useState('');
  const [tipo, setTipo] = useState(null);
  const [original, setOriginal] = useState(null);
  const [dados, setDados] = useState(null);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [entidades, setEntidades] = useState([]);
  const [pessoas, setPessoas] = useState({});
  const [presets, setPresets] = useState([]);

  const [separador, setSeparador] = useState('vocabulario');
  const [mostrarErros, setMostrarErros] = useState(false);
  const [aGuardar, setAGuardar] = useState(false);
  const [erroGuardar, setErroGuardar] = useState('');
  const [modalPreset, setModalPreset] = useState(false);
  const [aApagar, setAApagar] = useState(false);

  // Lê tudo o que a página precisa (sem mexer no estado)
  const buscar = useCallback(async () => {
    const sb = createSupabaseBrowser();
    const { data: t, error } = await sb
      .from('tipos_entidade').select('id_tipo, slug, nome, descricao, config').eq('slug', slug).maybeSingle();
    if (error) return { erro: error.message };
    if (!t) return { naoExiste: true };

    const [rf, rl, re, rp] = await Promise.all([
      sb.from('funcoes').select('id_funcao, slug, ambito, nivel, permissoes, e_base').eq('id_tipo', t.id_tipo),
      sb.from('terminologia').select(COLUNAS_TERMOS)
        .or(`tipo_entidade.eq.${t.slug},and(tipo_entidade.is.null,id_entidade.is.null)`),
      sb.from('entidade').select('id_entidade, nome').eq('tipo', t.slug).order('nome'),
      sb.from('presets').select('slug, nome').order('nome'),
    ]);
    const falhou = [rf, rl, re].find(r => r.error);
    if (falhou) return { erro: falhou.error.message };

    // Quantas pessoas têm cada função (não se apaga uma função que alguém tem)
    const ids = rf.data.map(f => f.id_funcao);
    const ra = ids.length
      ? await sb.from('atribuicoes').select('id_funcao, id_utilizador').in('id_funcao', ids)
      : { data: [] };
    const pessoas = {};
    for (const f of rf.data) {
      pessoas[f.slug] = new Set((ra.data ?? []).filter(a => a.id_funcao === f.id_funcao).map(a => a.id_utilizador)).size;
    }

    return {
      tipo: t,
      dados: dadosDoTipo({ tipo: t, funcoes: rf.data, linhas: rl.data }),
      entidades: re.data ?? [],
      pessoas,
      presets: rp.data ?? [],
    };
  }, [slug]);

  // Põe na página o que buscar() leu
  const aplicar = useCallback(r => {
    if (r.erro) { setErroCarga(r.erro); setEstado('erro'); return; }
    if (r.naoExiste) { setEstado('nao-existe'); return; }
    setTipo(r.tipo);
    setOriginal(r.dados);
    setDados(r.dados);
    setNome(r.tipo.nome);
    setDescricao(r.tipo.descricao ?? '');
    setEntidades(r.entidades);
    setPessoas(r.pessoas);
    setPresets(r.presets);
    setEstado('pronto');
  }, []);

  const carregar = useCallback(async () => aplicar(await buscar()), [buscar, aplicar]);

  useEffect(() => {
    if (superadmin) buscar().then(aplicar);
  }, [superadmin, buscar, aplicar]);

  const erros = useMemo(() => {
    if (!dados) return [];
    const lista = validarDados(dados);
    if (!nome.trim()) lista.unshift({ onde: 'nome', mensagem: 'Indica o nome do tipo.' });
    return lista;
  }, [dados, nome]);

  const sujo = !!tipo && !!dados && (
    !mesmosDados(dados, original) || nome.trim() !== tipo.nome || descricao.trim() !== (tipo.descricao ?? '')
  );
  useAvisoSaida(sujo);

  async function guardar() {
    if (erros.length) {
      setMostrarErros(true);
      setErroGuardar(`Falta corrigir ${erros.length === 1 ? '1 coisa' : `${erros.length} coisas`} antes de guardar.`);
      const primeiro = erros[0].onde;
      if (primeiro !== 'nome') setSeparador(primeiro);
      return;
    }
    setAGuardar(true);
    setErroGuardar('');
    const { error } = await createSupabaseBrowser().rpc('guardar_tipo', {
      p_id_tipo: tipo.id_tipo,
      p_nome: nome.trim(),
      p_descricao: descricao.trim() || null,
      p_dados: dadosParaGuardar(dados),
    });
    setAGuardar(false);
    if (error) { setErroGuardar(error.message); return; }
    setMostrarErros(false);
    avisar('Tipo guardado. As entidades deste tipo já usam as alterações.');
    await carregar();
  }

  function descartar() {
    setDados(original);
    setNome(tipo.nome);
    setDescricao(tipo.descricao ?? '');
    setErroGuardar('');
    setMostrarErros(false);
  }

  /** Depois da confirmação (Confirmar): um erro fica na janela */
  async function apagarTipo() {
    const { data, error } = await createSupabaseBrowser()
      .from('tipos_entidade').delete().eq('id_tipo', tipo.id_tipo).select('id_tipo');
    if (error || !data?.length) throw new Error(error?.message ?? 'Não foi possível apagar o tipo.');
    router.push('/painel/plataforma/tipos');
  }

  /* ─── Estados da página ─────────────────────────────────────── */

  if (superadmin === null || (superadmin && estado === 'a-carregar')) {
    return <div className="p-8 text-sm text-cinza">A carregar…</div>;
  }
  if (!superadmin) {
    return <div className="mx-auto max-w-3xl p-4 sm:p-8"><Aviso>Só o administrador da plataforma edita os tipos de entidade.</Aviso></div>;
  }
  if (estado === 'nao-existe' || estado === 'erro') {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-8">
        <Aviso tipo={estado === 'erro' ? 'erro' : 'info'}>
          {estado === 'erro' ? `Não foi possível carregar o tipo: ${erroCarga}` : `Não existe nenhum tipo de entidade «${slug}».`}
        </Aviso>
        <Link href="/painel/plataforma/tipos" className="botao">← Tipos de entidade</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      {aviso}

      <Link href="/painel/plataforma/tipos" className="text-sm text-cinza transition hover:text-tinta">← Tipos de entidade</Link>

      {/* Cabeçalho */}
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-tinta">{nome.trim() || tipo.nome}</h1>
          <p className="mt-1 text-sm text-cinza">
            {entidades.length === 0
              ? 'Ainda nenhuma entidade usa este tipo.'
              : <>Usado por {entidades.length === 1 ? '1 entidade' : `${entidades.length} entidades`}: {entidades.map(e => e.nome).join(', ')}.</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="botao" onClick={() => setModalPreset(true)}>Guardar como preset</button>
          <button
            type="button"
            className="botao hover:!border-ecgm-r hover:text-ecgm-r disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => setAApagar(true)}
            disabled={entidades.length > 0}
            title={entidades.length > 0 ? 'Há entidades com este tipo: muda-lhes o tipo antes de o apagar.' : undefined}
          >
            Apagar tipo
          </button>
        </div>
      </div>

      {/* Nome e descrição */}
      <div className="mt-6 grid gap-4 rounded-xl border border-linha bg-superficie p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
        <Campo rotulo="Nome do tipo" htmlFor="tipo-nome">
          <input
            id="tipo-nome"
            className={inputCls + (mostrarErros && !nome.trim() ? ' !border-ecgm-r/50' : '')}
            value={nome}
            maxLength={60}
            onChange={e => setNome(e.target.value)}
          />
        </Campo>
        <Campo rotulo="Descrição (opcional)" htmlFor="tipo-descricao">
          <input
            id="tipo-descricao"
            className={inputCls}
            value={descricao}
            maxLength={200}
            placeholder="ex.: Escolas, institutos e universidades."
            onChange={e => setDescricao(e.target.value)}
          />
        </Campo>
        <Campo rotulo="Identificador">
          <p className="py-2 font-mono text-sm text-tinta-2">{tipo.slug}</p>
        </Campo>
      </div>

      <div className="mt-8">
        <EditorTipo
          dados={dados}
          onChange={setDados}
          nomeTipo={nome.trim() || tipo.nome}
          pessoas={pessoas}
          erros={mostrarErros ? erros : []}
          separador={separador}
          onSeparador={setSeparador}
        />
      </div>

      <BarraGuardar sujo={sujo} aGuardar={aGuardar} onGuardar={guardar} onDescartar={descartar} erro={erroGuardar} />

      {modalPreset && (
        <ModalGuardarPreset
          nomeInicial={nome.trim() || tipo.nome}
          descricaoInicial={descricao.trim()}
          presets={presets}
          dados={dados}
          sujo={sujo}
          onClose={() => setModalPreset(false)}
          onGuardado={nomePreset => { setModalPreset(false); avisar(`Preset «${nomePreset}» guardado.`); carregar(); }}
        />
      )}
      {aApagar && (
        <Confirmar titulo="Apagar tipo" onConfirmar={apagarTipo} onClose={() => setAApagar(false)}>
          <p>Apagar o tipo <b>{tipo.nome}</b>?</p>
          <p>Os termos e as funções deste tipo também são apagados. Não se pode desfazer.</p>
        </Confirmar>
      )}
    </div>
  );
}

/* ─── Guardar como preset ─────────────────────────────────────── */

function ModalGuardarPreset({ nomeInicial, descricaoInicial, presets, dados, sujo, onClose, onGuardado }) {
  const [nome, setNome] = useState(nomeInicial);
  const [slug, setSlug] = useState(slugTipo(nomeInicial));
  const [slugMexido, setSlugMexido] = useState(false);
  const [descricao, setDescricao] = useState(descricaoInicial);
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);

  const existente = presets.find(p => p.slug === slug);
  const errosDados = validarDados(dados);

  async function guardar() {
    if (!nome.trim()) { setErro('Indica o nome do preset.'); return; }
    if (!slugTipoValido(slug)) { setErro('O identificador só pode ter minúsculas, números e hífenes.'); return; }
    if (errosDados.length) { setErro(`Os dados do tipo têm erros: ${errosDados[0].mensagem}`); return; }
    // Se o preset já existe, o aviso por baixo do identificador e o botão «Substituir preset» já o dizem
    setAGuardar(true);
    const { error } = await createSupabaseBrowser().rpc('guardar_preset', {
      p_slug: slug, p_nome: nome.trim(), p_descricao: descricao.trim() || null, p_dados: dadosParaGuardar(dados),
    });
    setAGuardar(false);
    if (error) { setErro(error.message); return; }
    onGuardado(nome.trim());
  }

  return (
    <Modal titulo="Guardar como preset" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-cinza">
          Um preset é um modelo para criar tipos novos. Fica com o vocabulário, as funções e o painel
          tal como estão agora no editor{sujo ? ', incluindo as alterações ainda por guardar neste tipo' : ''}.
        </p>
        <Campo rotulo="Nome do preset" htmlFor="preset-nome">
          <input
            id="preset-nome"
            className={inputCls}
            value={nome}
            maxLength={60}
            onChange={e => { setNome(e.target.value); if (!slugMexido) setSlug(slugTipo(e.target.value)); setErro(''); }}
          />
        </Campo>
        <Campo
          rotulo="Identificador"
          htmlFor="preset-slug"
          ajuda={existente ? `Já existe um preset com este identificador («${existente.nome}»): vai ser substituído. Os tipos já criados a partir dele não mudam.` : 'Só minúsculas, números e hífenes.'}
        >
          <input
            id="preset-slug"
            className={inputCls + ' font-mono'}
            value={slug}
            maxLength={60}
            onChange={e => { setSlug(e.target.value); setSlugMexido(true); setErro(''); }}
          />
        </Campo>
        <Campo rotulo="Descrição (opcional)" htmlFor="preset-descricao">
          <input id="preset-descricao" className={inputCls} value={descricao} maxLength={200} onChange={e => setDescricao(e.target.value)} />
        </Campo>
        {erro && <p className="text-sm text-ecgm-r">{erro}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="botao" onClick={onClose}>Cancelar</button>
          <button type="button" className="botao-acao disabled:opacity-50" onClick={guardar} disabled={aGuardar}>
            {aGuardar ? 'A guardar…' : existente ? 'Substituir preset' : 'Guardar preset'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
