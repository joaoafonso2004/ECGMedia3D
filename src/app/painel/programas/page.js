'use client';

/**
 * Programas da entidade (cursos, departamentos…): criar, editar e apagar,
 * e o logo 3D de cada um (aparece na página pública do programa).
 * Substitui /admin/programas e /admin/logo.
 *
 * Criar e apagar pede gerir_programas na entidade; editar, no programa;
 * o logo pede gerir_conteudo_3d. A base de dados confirma cada passo.
 */

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { contar, minuscula, novo } from '@/lib/terminologia';
import { erroPrograma, podeNaEntidade, programasOndePode } from '@/lib/estrutura';
import { ajustesDoItem, colunasDosAjustes } from '@/lib/modelos3d';
import { enviarFicheiro, apagarFicheiro } from '@/lib/envio';
import { erroDoFicheiro } from '@/lib/trabalhos';
import { Campo, inputCls, Modal, useAviso } from '@/components/tipos/ui';
import { BotoesForm, Cabecalho, CampoFicheiro, Confirmar, EstadoDados, Pagina, Procura, Restrito, semErro, useDados } from '@/components/painel/Pagina';
import AjustesModelo from '@/components/painel/AjustesModelo';
import { IconeCubo } from '@/components/Icones';
import { normalizar } from '@/lib/trabalhos';
import { usePainel } from '../PainelContexto';

async function buscar(idEntidade) {
  const sb = createSupabaseBrowser();
  const programas = semErro(await sb.from('programa')
    .select('id_programa, nome, codigo, descricao, tipo, modulo(count)')
    .eq('id_entidade', idEntidade).order('nome'));
  const ids = programas.map(p => p.id_programa);
  const logos = ids.length
    ? semErro(await sb.from('media_items').select('*').eq('tipo', 'logo3d').in('id_programa', ids))
    : [];
  return {
    programas: programas.map(p => ({
      ...p,
      nModulos: p.modulo?.[0]?.count ?? 0,
      logo: logos.find(l => l.id_programa === p.id_programa) ?? null,
    })),
  };
}

export default function ProgramasPage() {
  return <Restrito item="programas"><Programas /></Restrito>;
}

function Programas() {
  const texto = useTranslations('painel.programas');
  const geral = useTranslations('painel.geral');
  const p = usePainel();
  const t = p.termos;
  const idEntidade = p.entidade.id_entidade;
  const [dados, recarregar] = useDados(() => buscar(idEntidade), [idEntidade]);
  const [procura, setProcura] = useState('');
  const [form, setForm] = useState(null);      // { programa | null }
  const [logo, setLogo] = useState(null);      // programa
  const [apagar, setApagar] = useState(null);  // programa
  const [aviso, avisar] = useAviso();

  const podeCriar = podeNaEntidade('gerir_programas', p.papel, p.superadmin);
  const editaveis = dados?.programas ? programasOndePode('gerir_programas', p.papel, dados.programas, p.superadmin) : [];
  const comLogo = dados?.programas ? programasOndePode('gerir_conteudo_3d', p.papel, dados.programas, p.superadmin) : [];
  const lista = (dados?.programas ?? []).filter(x => !procura || [x.nome, x.codigo].some(v => normalizar(v).includes(normalizar(procura))));

  async function apagarPrograma(programa) {
    const sb = createSupabaseBrowser();
    if (programa.logo?.url) await apagarFicheiro(programa.logo.url);
    const { data, error } = await sb.from('programa').delete().eq('id_programa', programa.id_programa).select('id_programa');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error(geral('naoPodesApagar', { termo: minuscula(t.programa.singular), genero: t.programa.genero }));
    avisar(geral('apagado', { termo: t.programa.singular, genero: t.programa.genero }));
    recarregar();
  }

  return (
    <Pagina>
      {aviso}
      <Cabecalho titulo={t.programa.plural} descricao={texto('descricao', { programas: t.programa.plural, entidade: p.entidade.nome, modulos: minuscula(t.modulo.plural) })}>
        {podeCriar && <button type="button" onClick={() => setForm({ programa: null })} className="botao-acao">+ {novo(t.programa)}</button>}
      </Cabecalho>

      <EstadoDados
        dados={dados}
        vazio={dados?.programas?.length === 0 && <p className="text-sm text-cinza">{texto('vazio', { programas: minuscula(t.programa.plural) })}</p>}
      >
        <div className="mt-6"><Procura valor={procura} onChange={setProcura} rotulo={texto('procurar')} /></div>
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {lista.map(prog => (
            <li key={prog.id_programa} className="rounded-xl border border-linha bg-superficie p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {prog.codigo && <p className="font-mono text-xs uppercase tracking-widest text-cinza">{prog.codigo}</p>}
                  <h2 className="font-semibold text-tinta">{prog.nome}</h2>
                  <p className="mt-0.5 text-xs text-cinza">
                    {[prog.tipo, contar(t.modulo, prog.nModulos), prog.logo ? texto('comLogo') : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {prog.logo && <span className="text-acao" title={texto('temLogo')}><IconeCubo tamanho={20} /></span>}
              </div>
              {prog.descricao && <p className="mt-3 line-clamp-2 text-sm text-tinta-2">{prog.descricao}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {editaveis.includes(prog.id_programa) && (
                  <button type="button" onClick={() => setForm({ programa: prog })} className="botao h-9 text-[13.5px]">{geral('editar')}</button>
                )}
                {comLogo.includes(prog.id_programa) && (
                  <button type="button" onClick={() => setLogo(prog)} className="botao h-9 text-[13.5px]">{texto('logo')}</button>
                )}
                {podeCriar && (
                  <button type="button" onClick={() => setApagar(prog)} className="botao h-9 text-[13.5px] text-ecgm-r">{geral('apagar')}</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </EstadoDados>

      {form && (
        <FormPrograma
          programa={form.programa}
          onClose={() => setForm(null)}
          onGuardado={mensagem => { setForm(null); avisar(mensagem); recarregar(); }}
        />
      )}
      {logo && <EditorLogo programa={logo} onClose={() => setLogo(null)} onMudou={mensagem => { avisar(mensagem); recarregar(); }} />}
      {apagar && (
        <Confirmar titulo={geral('apagarTitulo', { termo: minuscula(t.programa.singular) })} onConfirmar={() => apagarPrograma(apagar)} onClose={() => setApagar(null)}>
          <p>{geral.rich('apagarPergunta', { nome: apagar.nome, b: partes => <b>{partes}</b> })}</p>
          <p>
            {texto('apagarTexto', {
              modulos: contar(t.modulo, apagar.nModulos), projetos: minuscula(t.projeto.plural), trabalhos: t.trabalho.plural,
              genero: t.trabalho.genero, generoProjeto: t.projeto.genero,
            })}
          </p>
        </Confirmar>
      )}
    </Pagina>
  );
}

function FormPrograma({ programa, onClose, onGuardado }) {
  const texto = useTranslations('painel.programas');
  const geral = useTranslations('painel.geral');
  const validar = useTranslations('painel.validar');
  const p = usePainel();
  const t = p.termos;
  const [campos, setCampos] = useState({
    nome: programa?.nome ?? '', codigo: programa?.codigo ?? '', tipo: programa?.tipo ?? '', descricao: programa?.descricao ?? '',
  });
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);
  const mudar = k => e => setCampos(c => ({ ...c, [k]: e.target.value }));

  async function guardar(e) {
    e.preventDefault();
    const problema = erroPrograma(campos, validar);
    if (problema) { setErro(problema); return; }
    setAGuardar(true);
    setErro('');
    const linha = {
      nome: campos.nome.trim(),
      codigo: campos.codigo.trim() || null,
      tipo: campos.tipo.trim() || null,
      descricao: campos.descricao.trim() || null,
    };
    const sb = createSupabaseBrowser();
    const { data, error } = programa
      ? await sb.from('programa').update(linha).eq('id_programa', programa.id_programa).select('id_programa')
      : await sb.from('programa').insert({ ...linha, id_entidade: p.entidade.id_entidade }).select('id_programa');
    setAGuardar(false);
    if (error) { setErro(error.message); return; }
    if (!data?.length) { setErro(geral('semPermissao')); return; }
    onGuardado(programa ? geral('alteracoesGuardadas') : geral('criado', { termo: t.programa.singular, genero: t.programa.genero }));
  }

  return (
    <Modal titulo={programa ? geral('editarTitulo', { termo: minuscula(t.programa.singular) }) : novo(t.programa)} onClose={onClose}>
      <form onSubmit={guardar} className="space-y-4">
        <Campo rotulo={geral('nome')} htmlFor="prog-nome">
          <input id="prog-nome" value={campos.nome} onChange={mudar('nome')} className={inputCls} required maxLength={200} />
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo={geral('codigo')} htmlFor="prog-codigo" ajuda={texto('codigoAjuda')}>
            <input id="prog-codigo" value={campos.codigo} onChange={mudar('codigo')} className={inputCls} maxLength={30} />
          </Campo>
          <Campo rotulo={texto('tipo')} htmlFor="prog-tipo" ajuda={texto('tipoAjuda')}>
            <input id="prog-tipo" value={campos.tipo} onChange={mudar('tipo')} className={inputCls} maxLength={60} />
          </Campo>
        </div>
        <Campo rotulo={geral('descricao')} htmlFor="prog-descricao">
          <textarea id="prog-descricao" value={campos.descricao} onChange={mudar('descricao')} rows={3} className={inputCls} maxLength={1000} />
        </Campo>
        <BotoesForm onCancelar={onClose} aGuardar={aGuardar} erro={erro} />
      </form>
    </Modal>
  );
}

/** O logo 3D do programa: enviar o GLB, acertar a escala e a animação, ou tirá-lo */
function EditorLogo({ programa, onClose, onMudou }) {
  const textoFicheiro = useTranslations('painel.ficheiro');
  const texto = useTranslations('painel.programas');
  const geral = useTranslations('painel.geral');
  const [logo, setLogo] = useState(programa.logo);
  const [ajustes, setAjustes] = useState(() => ajustesDoItem(programa.logo ?? {}, 'logo'));
  const [ficheiro, setFicheiro] = useState(null);
  const [local, setLocal] = useState(null); // endereço do ficheiro escolhido, para a pré-visualização
  const [progresso, setProgresso] = useState(null);
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);

  function escolher(f) {
    const problema = f && (erroDoFicheiro(f, textoFicheiro) || (!/\.glb$/i.test(f.name) ? texto('soGlb') : ''));
    setErro(problema || '');
    if (local) URL.revokeObjectURL(local);
    setFicheiro(problema ? null : f);
    setLocal(f && !problema ? URL.createObjectURL(f) : null);
  }

  async function guardar() {
    setAGuardar(true);
    setErro('');
    const sb = createSupabaseBrowser();
    try {
      let url = logo?.url ?? null;
      if (ficheiro) {
        ({ url } = await enviarFicheiro(ficheiro, { onProgresso: setProgresso, texto: textoFicheiro }));
        setProgresso(null);
      }
      const linha = { ...colunasDosAjustes(ajustes), url, tipo: 'logo3d', titulo: `Logo ${programa.nome}`, id_programa: programa.id_programa };
      const r = logo
        ? await sb.from('media_items').update(linha).eq('id_media_items', logo.id_media_items).select('*')
        : await sb.from('media_items').insert(linha).select('*');
      if (r.error || !r.data?.length) {
        if (ficheiro) await apagarFicheiro(url).catch(() => {});
        throw new Error(r.error?.message ?? texto('semPermissaoLogo'));
      }
      if (ficheiro && logo?.url && logo.url !== url) await apagarFicheiro(logo.url).catch(() => {});
      setLogo(r.data[0]);
      setFicheiro(null);
      onMudou(texto('logoGuardado'));
      onClose();
    } catch (e) {
      setErro(e.message);
      setProgresso(null);
    }
    setAGuardar(false);
  }

  async function tirar() {
    setAGuardar(true);
    setErro('');
    try {
      await apagarFicheiro(logo.url);
      const sb = createSupabaseBrowser();
      semErro(await sb.from('media_items').delete().eq('id_media_items', logo.id_media_items));
      onMudou(texto('logoTirado'));
      onClose();
    } catch (e) {
      setErro(e.message);
    }
    setAGuardar(false);
  }

  const url = local ?? logo?.url;
  return (
    <Modal titulo={texto('logoTitulo', { programa: programa.nome })} onClose={aGuardar ? () => {} : onClose} largura="max-w-4xl">
      <div className="space-y-5">
        <Campo rotulo={logo ? texto('trocarGlb') : texto('ficheiroGlb')} htmlFor="logo-ficheiro">
          <CampoFicheiro id="logo-ficheiro" aceita=".glb" ficheiro={ficheiro} onEscolher={escolher} progresso={progresso} />
        </Campo>
        {url
          ? <AjustesModelo tipo="logo" url={url} ajustes={ajustes} onChange={setAjustes} />
          : <p className="rounded-xl border border-dashed border-linha p-6 text-center text-sm text-cinza">{texto('escolheGlb')}</p>}
      </div>
      {erro && <p className="mt-4 text-sm text-ecgm-r" role="alert">{erro}</p>}
      <div className="mt-6 flex flex-wrap justify-between gap-2">
        <div>{logo && <button type="button" onClick={tirar} disabled={aGuardar} className="botao text-ecgm-r">{texto('tirarLogo')}</button>}</div>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} disabled={aGuardar} className="botao">{geral('cancelar')}</button>
          <button type="button" onClick={guardar} disabled={aGuardar || !url} className="botao-acao disabled:opacity-60">{aGuardar ? geral('aGuardar') : geral('guardar')}</button>
        </div>
      </div>
    </Modal>
  );
}
