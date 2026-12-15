'use client';

/**
 * Projetos de cada módulo: criar, editar e apagar, a capa (imagem, vídeo
 * ou modelo 3D, enviada ou por link) e a galeria de ficheiros que aparece
 * na página pública do projeto. Substitui /admin/projetos e /gestor/projetos.
 *
 * Tudo pede gerir_projetos no módulo do projeto.
 */

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { minuscula, novo } from '@/lib/terminologia';
import { modulosOndePode } from '@/lib/painel';
import { erroProjeto, tipoOficial } from '@/lib/estrutura';
import { enviarFicheiro, apagarFicheiro } from '@/lib/envio';
import { ACEITES, erroDoFicheiro, normalizar } from '@/lib/trabalhos';
import { Campo, inputCls, Modal, useAviso } from '@/components/tipos/ui';
import { BotoesForm, Cabecalho, CampoFicheiro, Confirmar, Escolha, EstadoDados, Miniatura, Pagina, Procura, Restrito, semErro, useDados } from '@/components/painel/Pagina';
import { usePainel } from '../PainelContexto';

async function buscar(idEntidade) {
  const sb = createSupabaseBrowser();
  const programas = semErro(await sb.from('programa').select('id_programa, nome').eq('id_entidade', idEntidade).order('nome'));
  const idsProgramas = programas.map(p => p.id_programa);
  const modulos = idsProgramas.length
    ? semErro(await sb.from('modulo').select('id_modulo, nome, id_programa').in('id_programa', idsProgramas).order('nome'))
    : [];
  const idsModulos = modulos.map(m => m.id_modulo);
  const projetos = idsModulos.length
    ? semErro(await sb.from('projetos')
      .select('id_projetos, titulo, descricao, autores, projeto_url, id_modulo, media_items(count)')
      .in('id_modulo', idsModulos).order('id_projetos', { ascending: false }))
    : [];
  return {
    programas,
    modulos,
    projetos: projetos.map(pj => ({ ...pj, nFicheiros: pj.media_items?.[0]?.count ?? 0 })),
  };
}

export default function ProjetosPage() {
  return <Restrito item="projetos"><Projetos /></Restrito>;
}

function Projetos() {
  const texto = useTranslations('painel.projetos');
  const geral = useTranslations('painel.geral');
  const p = usePainel();
  const t = p.termos;
  const idEntidade = p.entidade.id_entidade;
  const [dados, recarregar] = useDados(() => buscar(idEntidade), [idEntidade]);
  const [procura, setProcura] = useState('');
  const [modulo, setModulo] = useState('');
  const [form, setForm] = useState(null);    // { projeto | null }
  const [apagar, setApagar] = useState(null);
  const [aviso, avisar] = useAviso();

  const modulos = dados?.modulos ?? [];
  const ondePode = modulosOndePode('gerir_projetos', p.papel, modulos, p.superadmin);
  const meusModulos = modulos.filter(m => ondePode.includes(m.id_modulo));
  const nomeModulo = id => modulos.find(m => m.id_modulo === id)?.nome ?? '';
  const projetos = (dados?.projetos ?? []).filter(pj => ondePode.includes(pj.id_modulo));
  const filtrados = projetos.filter(pj =>
    (!modulo || String(pj.id_modulo) === modulo) &&
    (!procura || [pj.titulo, pj.autores, pj.descricao].some(v => normalizar(v).includes(normalizar(procura)))));

  async function apagarProjeto(pj) {
    const sb = createSupabaseBrowser();
    // Os ficheiros saem antes da linha, enquanto ainda se sabe de quem são
    const ficheiros = semErro(await sb.from('media_items').select('url').eq('id_projetos', pj.id_projetos));
    for (const f of ficheiros) await apagarFicheiro(f.url).catch(() => {});
    if (pj.projeto_url) await apagarFicheiro(pj.projeto_url).catch(() => {});
    const { data, error } = await sb.from('projetos').delete().eq('id_projetos', pj.id_projetos).select('id_projetos');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error(geral('naoPodesApagar', { termo: minuscula(t.projeto.singular), genero: t.projeto.genero }));
    avisar(geral('apagado', { termo: t.projeto.singular, genero: t.projeto.genero }));
    recarregar();
  }

  return (
    <Pagina>
      {aviso}
      <Cabecalho titulo={t.projeto.plural} descricao={texto('descricao', { projetos: t.projeto.plural, modulo: minuscula(t.modulo.singular) })}>
        {meusModulos.length > 0 && <button type="button" onClick={() => setForm({ projeto: null })} className="botao-acao">+ {novo(t.projeto)}</button>}
      </Cabecalho>

      <EstadoDados dados={dados} vazio={dados?.projetos && projetos.length === 0 && <p className="text-sm text-cinza">{texto('vazio', { projetos: minuscula(t.projeto.plural) })}</p>}>
        <div className="mt-6 flex flex-wrap gap-2">
          <Procura valor={procura} onChange={setProcura} rotulo={texto('procurar')} />
          {meusModulos.length > 1 && (
            <Escolha valor={modulo} onChange={setModulo} rotulo={t.modulo.singular}>
              <option value="">{geral('filtroTodos', { termo: t.modulo.singular, genero: t.modulo.genero })}</option>
              {meusModulos.map(m => <option key={m.id_modulo} value={m.id_modulo}>{m.nome}</option>)}
            </Escolha>
          )}
        </div>

        {filtrados.length === 0 && <p className="mt-6 text-sm text-cinza">{geral('nadaEncontrado')}</p>}
        <ul className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtrados.map(pj => (
            <li key={pj.id_projetos} className="flex flex-col overflow-hidden rounded-xl border border-linha bg-superficie">
              <div className="aspect-video"><Miniatura item={pj.projeto_url ? { url: pj.projeto_url } : null} /></div>
              <div className="flex flex-1 flex-col p-4">
                <p className="text-xs text-cinza">{nomeModulo(pj.id_modulo)}</p>
                <h3 className="font-semibold text-tinta">{pj.titulo}</h3>
                <p className="mt-0.5 text-xs text-cinza">
                  {[pj.autores, pj.nFicheiros ? texto('naGaleria', { n: pj.nFicheiros }) : null].filter(Boolean).join(' · ')}
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <button type="button" onClick={() => setForm({ projeto: pj })} className="botao h-9 text-[13.5px]">{geral('editar')}</button>
                  <button type="button" onClick={() => setApagar(pj)} className="botao h-9 text-[13.5px] text-ecgm-r">{geral('apagar')}</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </EstadoDados>

      {form && (
        <FormProjeto
          key={form.projeto?.id_projetos ?? 'novo'}
          projeto={form.projeto}
          programas={dados.programas}
          modulos={meusModulos}
          onClose={() => { setForm(null); recarregar(); }}
          onCriado={pj => { avisar(texto('criado', { projeto: t.projeto.singular, genero: t.projeto.genero })); setForm({ projeto: pj }); recarregar(); }}
          onGuardado={() => { setForm(null); avisar(geral('alteracoesGuardadas')); recarregar(); }}
        />
      )}
      {apagar && (
        <Confirmar titulo={geral('apagarTitulo', { termo: minuscula(t.projeto.singular) })} onConfirmar={() => apagarProjeto(apagar)} onClose={() => setApagar(null)}>
          <p>{geral.rich('apagarPergunta', { nome: apagar.titulo, b: partes => <b>{partes}</b> })}</p>
          <p>{texto('apagarTexto', { n: apagar.nFicheiros })}</p>
        </Confirmar>
      )}
    </Pagina>
  );
}

function FormProjeto({ projeto, programas, modulos, onClose, onCriado, onGuardado }) {
  const textoFicheiro = useTranslations('painel.ficheiro');
  const texto = useTranslations('painel.projetos');
  const geral = useTranslations('painel.geral');
  const validar = useTranslations('painel.validar');
  const p = usePainel();
  const t = p.termos;
  const [campos, setCampos] = useState({
    id_modulo: String(projeto?.id_modulo ?? (modulos.length === 1 ? modulos[0].id_modulo : '')),
    titulo: projeto?.titulo ?? '', autores: projeto?.autores ?? '', descricao: projeto?.descricao ?? '',
    projeto_url: projeto?.projeto_url ?? '',
  });
  const [ficheiro, setFicheiro] = useState(null);
  const [progresso, setProgresso] = useState(null);
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);
  const mudar = k => e => setCampos(c => ({ ...c, [k]: e.target.value }));
  const gruposDeModulos = programas
    .map(pr => ({ ...pr, modulos: modulos.filter(m => m.id_programa === pr.id_programa) }))
    .filter(pr => pr.modulos.length);

  function escolher(f) {
    const problema = erroDoFicheiro(f, textoFicheiro);
    setErro(problema);
    setFicheiro(problema ? null : f);
  }

  async function guardar(e) {
    e.preventDefault();
    const problema = erroProjeto(campos, validar);
    if (problema) { setErro(problema); return; }
    setAGuardar(true);
    setErro('');
    let enviado = null;
    try {
      if (ficheiro) {
        enviado = (await enviarFicheiro(ficheiro, { onProgresso: setProgresso, texto: textoFicheiro })).url;
        setProgresso(null);
      }
      const linha = {
        id_modulo: Number(campos.id_modulo),
        titulo: campos.titulo.trim(),
        autores: campos.autores.trim() || null,
        descricao: campos.descricao.trim() || null,
        projeto_url: enviado ?? (campos.projeto_url.trim() || null),
      };
      const sb = createSupabaseBrowser();
      const r = projeto
        ? await sb.from('projetos').update(linha).eq('id_projetos', projeto.id_projetos).select()
        : await sb.from('projetos').insert(linha).select();
      if (r.error) throw new Error(r.error.message);
      if (!r.data?.length) throw new Error(texto('semPermissao'));
      // A capa antiga, se era um ficheiro nosso e foi trocada
      if (projeto?.projeto_url && projeto.projeto_url !== linha.projeto_url) await apagarFicheiro(projeto.projeto_url).catch(() => {});
      if (projeto) onGuardado();
      else onCriado({ ...r.data[0], nFicheiros: 0 });
    } catch (err) {
      if (enviado) await apagarFicheiro(enviado).catch(() => {});
      setErro(err.message);
      setProgresso(null);
      setAGuardar(false);
    }
  }

  return (
    <Modal titulo={projeto ? geral('editarTitulo', { termo: minuscula(t.projeto.singular) }) : novo(t.projeto)} onClose={aGuardar ? () => {} : onClose} largura="max-w-2xl">
      <form onSubmit={guardar} className="space-y-4">
        <Campo rotulo={t.modulo.singular} htmlFor="pj-modulo">
          <select id="pj-modulo" value={campos.id_modulo} onChange={mudar('id_modulo')} className={inputCls} required>
            <option value="">{geral('escolhe')}</option>
            {gruposDeModulos.map(pr => (
              <optgroup key={pr.id_programa} label={pr.nome}>
                {pr.modulos.map(m => <option key={m.id_modulo} value={m.id_modulo}>{m.nome}</option>)}
              </optgroup>
            ))}
          </select>
        </Campo>
        <Campo rotulo={texto('titulo')} htmlFor="pj-titulo">
          <input id="pj-titulo" value={campos.titulo} onChange={mudar('titulo')} className={inputCls} required maxLength={200} />
        </Campo>
        <Campo rotulo={texto('autores')} htmlFor="pj-autores" ajuda={texto('autoresAjuda')}>
          <input id="pj-autores" value={campos.autores} onChange={mudar('autores')} className={inputCls} maxLength={300} />
        </Campo>
        <Campo rotulo={geral('descricao')} htmlFor="pj-descricao">
          <textarea id="pj-descricao" value={campos.descricao} onChange={mudar('descricao')} rows={4} className={inputCls} maxLength={4000} />
        </Campo>
        <Campo rotulo={texto('capa')} htmlFor="pj-capa" ajuda={texto('capaAjuda')}>
          <div className="flex gap-3">
            <div className="size-20 shrink-0 overflow-hidden rounded-lg border border-linha">
              <Miniatura item={campos.projeto_url ? { url: campos.projeto_url } : null} />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <input id="pj-capa-link" type="url" value={campos.projeto_url} onChange={mudar('projeto_url')} placeholder="https://…" aria-label={texto('linkCapa')} className={inputCls} disabled={!!ficheiro} />
              <CampoFicheiro id="pj-capa" aceita={ACEITES} ficheiro={ficheiro} onEscolher={escolher} progresso={progresso} />
            </div>
          </div>
        </Campo>
        <BotoesForm onCancelar={onClose} aGuardar={aGuardar} erro={erro} rotulo={projeto ? geral('guardar') : geral('criar')} />
      </form>

      {projeto && <Galeria projeto={projeto} />}
    </Modal>
  );
}

/** Os ficheiros da galeria do projeto: entram e saem logo, sem esperar pelo Guardar */
function Galeria({ projeto }) {
  const textoFicheiro = useTranslations('painel.ficheiro');
  const texto = useTranslations('painel.projetos');
  const geral = useTranslations('painel.geral');
  const [ficheiros, setFicheiros] = useState(null);
  const [estado, setEstado] = useState('');
  const [progresso, setProgresso] = useState(null);
  const [erro, setErro] = useState('');

  const [versao, setVersao] = useState(0);
  const carregar = () => setVersao(v => v + 1);

  useEffect(() => {
    let ativo = true;
    createSupabaseBrowser().from('media_items').select('id_media_items, titulo, tipo, url')
      .eq('id_projetos', projeto.id_projetos).order('id_media_items', { ascending: false })
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error) setErro(error.message);
        setFicheiros(data ?? []);
      });
    return () => { ativo = false; };
  }, [projeto.id_projetos, versao]);

  async function juntar(lista) {
    const sb = createSupabaseBrowser();
    setErro('');
    const problemas = [];
    for (const [i, f] of lista.entries()) {
      const problema = erroDoFicheiro(f, textoFicheiro);
      if (problema) { problemas.push(`${f.name}: ${problema}`); continue; }
      setEstado(texto('aEnviar', { i: i + 1, n: lista.length }));
      try {
        const { url } = await enviarFicheiro(f, { onProgresso: setProgresso, texto: textoFicheiro });
        const r = await sb.from('media_items')
          .insert({ id_projetos: projeto.id_projetos, url, tipo: tipoOficial(f.name), titulo: f.name }).select('id_media_items');
        if (r.error || !r.data?.length) {
          await apagarFicheiro(url).catch(() => {});
          throw new Error(r.error?.message ?? texto('semPermissaoGaleria'));
        }
      } catch (err) {
        problemas.push(`${f.name}: ${err.message}`);
      }
    }
    setEstado('');
    setProgresso(null);
    setErro(problemas.join(' '));
    carregar();
  }

  async function tirar(f) {
    setErro('');
    try {
      await apagarFicheiro(f.url);
      semErro(await createSupabaseBrowser().from('media_items').delete().eq('id_media_items', f.id_media_items));
    } catch (err) {
      setErro(err.message);
    }
    carregar();
  }

  return (
    <section className="mt-8 border-t border-linha pt-6">
      <h3 className="text-sm font-semibold text-tinta">{texto('galeria')}</h3>
      <p className="mt-0.5 text-xs text-cinza">{texto('galeriaTexto')}</p>
      <label className="mt-3 block">
        <span className="sr-only">{texto('juntarGaleria')}</span>
        <input
          type="file"
          multiple
          accept={ACEITES}
          disabled={!!estado}
          onChange={e => { const l = [...(e.target.files ?? [])]; e.target.value = ''; if (l.length) juntar(l); }}
          className="block w-full text-sm text-tinta-2 file:mr-3 file:rounded-lg file:border file:border-linha-2 file:bg-superficie file:px-3 file:py-1.5 file:text-sm file:text-tinta hover:file:border-tinta"
        />
      </label>
      {estado && <p className="mt-2 text-xs text-cinza">{estado}{progresso != null && ` ${Math.round(progresso * 100)}%`}</p>}
      {erro && <p className="mt-2 text-xs text-ecgm-r" role="alert">{erro}</p>}
      {ficheiros === null && <p className="mt-3 text-xs text-cinza">{geral('aCarregar')}</p>}
      {ficheiros?.length === 0 && <p className="mt-3 text-xs text-cinza">{texto('semFicheiros')}</p>}
      {ficheiros?.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {ficheiros.map(f => (
            <li key={f.id_media_items} className="overflow-hidden rounded-lg border border-linha">
              <div className="aspect-video"><Miniatura item={f} /></div>
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <span className="truncate text-xs text-tinta-2" title={f.titulo}>{f.titulo || f.url.split('/').pop()}</span>
                <button type="button" onClick={() => tirar(f)} className="shrink-0 text-xs text-ecgm-r hover:underline">{geral('tirar')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
