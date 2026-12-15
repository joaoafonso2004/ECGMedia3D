'use client';

/**
 * Módulos da entidade (disciplinas, serviços, equipas…), arrumados por
 * programa: criar, editar e apagar, e a imagem do cartão público. O
 * modelo 3D e o vídeo de fundo do cartão têm páginas próprias.
 * Substitui /admin/disciplinas e /gestor/disciplinas.
 *
 * Criar e apagar pede gerir_modulos no programa; editar, no módulo; a
 * imagem do cartão pede gerir_conteudo_3d no programa.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { contar, minuscula, novo } from '@/lib/terminologia';
import { agrupamentos, anoSemestre } from '@/lib/rotulos';
import { modulosOndePode } from '@/lib/painel';
import { erroModulo, numeroOuNulo, programasOndePode, tipoOficial } from '@/lib/estrutura';
import { enviarFicheiro, apagarFicheiro } from '@/lib/envio';
import { aceites, erroDoFicheiro, normalizar } from '@/lib/trabalhos';
import { tipoMedia } from '@/lib/media';
import { Campo, inputCls, Modal, useAviso } from '@/components/tipos/ui';
import { BotoesForm, Cabecalho, CampoFicheiro, Confirmar, Escolha, EstadoDados, Miniatura, Pagina, Procura, Restrito, semErro, useDados } from '@/components/painel/Pagina';
import { usePainel } from '../PainelContexto';

const MEDIA = 'id_media_items, titulo, tipo, url';

async function buscar(idEntidade) {
  const sb = createSupabaseBrowser();
  const programas = semErro(await sb.from('programa').select('id_programa, nome, codigo').eq('id_entidade', idEntidade).order('nome'));
  const ids = programas.map(p => p.id_programa);
  const modulos = ids.length
    ? semErro(await sb.from('modulo')
      .select(`id_modulo, id_programa, nome, codigo, descricao, ano, semestre, projetos(count), modulo_media(media_items(${MEDIA}))`)
      .in('id_programa', ids).order('nome'))
    : [];
  return {
    programas,
    modulos: modulos.map(m => {
      const media = (m.modulo_media ?? []).map(l => l.media_items).filter(Boolean);
      return {
        ...m,
        nProjetos: m.projetos?.[0]?.count ?? 0,
        modelos: media.filter(x => tipoMedia(x) === 'modelo'),
        videos: media.filter(x => tipoMedia(x) === 'video'),
        cartao: media.find(x => tipoMedia(x) === 'imagem') ?? null,
      };
    }),
  };
}

export default function ModulosPage() {
  return <Restrito item="modulos"><Modulos /></Restrito>;
}

function Modulos() {
  const texto = useTranslations('painel.modulos');
  const geral = useTranslations('painel.geral');
  const p = usePainel();
  const t = p.termos;
  const grupos = agrupamentos(t, p.tipo?.config ?? null);
  const idEntidade = p.entidade.id_entidade;
  const [dados, recarregar] = useDados(() => buscar(idEntidade), [idEntidade]);
  const [procura, setProcura] = useState('');
  const [programa, setPrograma] = useState('');
  const [form, setForm] = useState(null);    // { modulo | null }
  const [apagar, setApagar] = useState(null);
  const [aviso, avisar] = useAviso();

  const programas = dados?.programas ?? [];
  const modulos = dados?.modulos ?? [];
  const ondeCria = programasOndePode('gerir_modulos', p.papel, programas, p.superadmin);
  const editaveis = modulosOndePode('gerir_modulos', p.papel, modulos, p.superadmin);
  const ondeCartao = programasOndePode('gerir_conteudo_3d', p.papel, programas, p.superadmin);
  // Quem só gere alguns módulos vê só esses
  const visiveis = modulos.filter(m => editaveis.includes(m.id_modulo) || ondeCria.includes(m.id_programa));
  const comVisiveis = programas.filter(pr => visiveis.some(m => m.id_programa === pr.id_programa));
  const filtrados = visiveis.filter(m =>
    (!programa || String(m.id_programa) === programa) &&
    (!procura || [m.nome, m.codigo, m.descricao].some(v => normalizar(v).includes(normalizar(procura)))));
  const porPrograma = programas
    .map(pr => ({ ...pr, modulos: filtrados.filter(m => m.id_programa === pr.id_programa) }))
    .filter(pr => pr.modulos.length);

  async function apagarModulo(m) {
    const sb = createSupabaseBrowser();
    const { data, error } = await sb.from('modulo').delete().eq('id_modulo', m.id_modulo).select('id_modulo');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error(geral('naoPodesApagar', { termo: minuscula(t.modulo.singular), genero: t.modulo.genero }));
    avisar(geral('apagado', { termo: t.modulo.singular, genero: t.modulo.genero }));
    recarregar();
  }

  return (
    <Pagina>
      {aviso}
      <Cabecalho titulo={t.modulo.plural} descricao={texto('descricao', { modulos: t.modulo.plural, programa: minuscula(t.programa.singular) })}>
        {ondeCria.length > 0 && <button type="button" onClick={() => setForm({ modulo: null })} className="botao-acao">+ {novo(t.modulo)}</button>}
      </Cabecalho>

      <EstadoDados dados={dados} vazio={dados?.modulos && visiveis.length === 0 && <p className="text-sm text-cinza">{texto('vazio', { modulos: minuscula(t.modulo.plural) })}</p>}>
        <div className="mt-6 flex flex-wrap gap-2">
          <Procura valor={procura} onChange={setProcura} rotulo={texto('procurar')} />
          {comVisiveis.length > 1 && (
            <Escolha valor={programa} onChange={setPrograma} rotulo={t.programa.singular}>
              <option value="">{geral('filtroTodos', { termo: t.programa.singular, genero: t.programa.genero })}</option>
              {comVisiveis.map(pr => <option key={pr.id_programa} value={pr.id_programa}>{pr.nome}</option>)}
            </Escolha>
          )}
        </div>

        {porPrograma.length === 0 && <p className="mt-6 text-sm text-cinza">{geral('nadaEncontrado')}</p>}
        {porPrograma.map(pr => (
          <section key={pr.id_programa} className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-cinza">{pr.nome}</h2>
            <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {pr.modulos.map(m => (
                <li key={m.id_modulo} className="flex flex-col overflow-hidden rounded-xl border border-linha bg-superficie">
                  <div className="aspect-video"><Miniatura item={m.cartao} /></div>
                  <div className="flex flex-1 flex-col p-4">
                    {m.codigo && <p className="font-mono text-xs uppercase tracking-widest text-cinza">{m.codigo}</p>}
                    <h3 className="font-semibold text-tinta">{m.nome}</h3>
                    <p className="mt-0.5 text-xs text-cinza">
                      {[anoSemestre(m.ano, m.semestre, grupos), contar(t.projeto, m.nProjetos), m.modelos.length ? texto('modelo') : null, m.videos.length ? texto('video') : null].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-auto flex flex-wrap gap-2 pt-4">
                      {editaveis.includes(m.id_modulo) && (
                        <button type="button" onClick={() => setForm({ modulo: m })} className="botao h-9 text-[13.5px]">{geral('editar')}</button>
                      )}
                      {ondeCria.includes(m.id_programa) && (
                        <button type="button" onClick={() => setApagar(m)} className="botao h-9 text-[13.5px] text-ecgm-r">{geral('apagar')}</button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="mt-8 text-sm text-cinza">
          {texto.rich('nota', {
            modelos: partes => <Link href="/painel/modelos" className="text-acao hover:underline">{partes}</Link>,
            videos: partes => <Link href="/painel/videos" className="text-acao hover:underline">{partes}</Link>,
          })}
        </p>
      </EstadoDados>

      {form && (
        <FormModulo
          modulo={form.modulo}
          programas={programas.filter(pr => ondeCria.includes(pr.id_programa) || pr.id_programa === form.modulo?.id_programa)}
          podeMudarPrograma={!form.modulo || ondeCria.includes(form.modulo.id_programa)}
          podeCartao={form.modulo ? ondeCartao.includes(form.modulo.id_programa) : false}
          grupos={grupos}
          onClose={() => setForm(null)}
          onGuardado={mensagem => { setForm(null); avisar(mensagem); recarregar(); }}
        />
      )}
      {apagar && (
        <Confirmar titulo={geral('apagarTitulo', { termo: minuscula(t.modulo.singular) })} onConfirmar={() => apagarModulo(apagar)} onClose={() => setApagar(null)}>
          <p>{geral.rich('apagarPergunta', { nome: apagar.nome, b: partes => <b>{partes}</b> })}</p>
          <p>{texto('apagarTexto', { projetos: contar(t.projeto, apagar.nProjetos) })}</p>
        </Confirmar>
      )}
    </Pagina>
  );
}

function FormModulo({ modulo, programas, podeMudarPrograma, podeCartao, grupos, onClose, onGuardado }) {
  const textoFicheiro = useTranslations('painel.ficheiro');
  const texto = useTranslations('painel.modulos');
  const geral = useTranslations('painel.geral');
  const validar = useTranslations('painel.validar');
  const p = usePainel();
  const t = p.termos;
  const [campos, setCampos] = useState({
    id_programa: String(modulo?.id_programa ?? (programas.length === 1 ? programas[0].id_programa : '')),
    nome: modulo?.nome ?? '', codigo: modulo?.codigo ?? '', descricao: modulo?.descricao ?? '',
    ano: modulo?.ano ?? '', semestre: modulo?.semestre ?? '',
  });
  const [cartao, setCartao] = useState(modulo?.cartao ?? null);
  const [ficheiro, setFicheiro] = useState(null);
  const [tirarCartao, setTirarCartao] = useState(false);
  const [progresso, setProgresso] = useState(null);
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);
  const mudar = k => e => setCampos(c => ({ ...c, [k]: e.target.value }));

  function escolher(f) {
    const problema = f && (erroDoFicheiro(f, textoFicheiro) || (tipoOficial(f.name) !== 'imagem' ? texto('soImagem') : ''));
    setErro(problema || '');
    setFicheiro(problema ? null : f);
    if (f && !problema) setTirarCartao(false);
  }

  /** Troca a imagem do cartão: a nova entra, a antiga sai */
  async function guardarCartao(sb, idModulo, idPrograma) {
    if (ficheiro) {
      const { url } = await enviarFicheiro(ficheiro, { onProgresso: setProgresso, texto: textoFicheiro });
      setProgresso(null);
      const r = await sb.from('media_items').insert({ url, tipo: 'imagem', titulo: ficheiro.name, id_programa: idPrograma }).select('id_media_items');
      if (r.error || !r.data?.length) {
        await apagarFicheiro(url).catch(() => {});
        throw new Error(r.error?.message ?? texto('semPermissaoCartao'));
      }
      semErro(await sb.from('modulo_media').insert({ id_modulo: idModulo, id_media_items: r.data[0].id_media_items }));
    }
    if ((ficheiro || tirarCartao) && cartao) {
      await apagarFicheiro(cartao.url).catch(() => {});
      semErro(await sb.from('media_items').delete().eq('id_media_items', cartao.id_media_items));
      setCartao(null);
    }
  }

  async function guardar(e) {
    e.preventDefault();
    const problema = erroModulo(campos, validar);
    if (problema) { setErro(problema); return; }
    setAGuardar(true);
    setErro('');
    const linha = {
      id_programa: Number(campos.id_programa),
      nome: campos.nome.trim(),
      codigo: campos.codigo.trim() || null,
      descricao: campos.descricao.trim() || null,
      ano: grupos.g1.ligado ? numeroOuNulo(campos.ano) : modulo?.ano ?? null,
      semestre: grupos.g2.ligado ? numeroOuNulo(campos.semestre) : modulo?.semestre ?? null,
    };
    const sb = createSupabaseBrowser();
    try {
      const r = modulo
        ? await sb.from('modulo').update(linha).eq('id_modulo', modulo.id_modulo).select('id_modulo')
        : await sb.from('modulo').insert(linha).select('id_modulo');
      if (r.error) throw new Error(r.error.message);
      if (!r.data?.length) throw new Error(geral('semPermissao'));
      if (modulo && podeCartao) await guardarCartao(sb, modulo.id_modulo, linha.id_programa);
      onGuardado(modulo ? geral('alteracoesGuardadas') : geral('criado', { termo: t.modulo.singular, genero: t.modulo.genero }));
    } catch (err) {
      setErro(err.message);
      setProgresso(null);
      setAGuardar(false);
    }
  }

  return (
    <Modal titulo={modulo ? geral('editarTitulo', { termo: minuscula(t.modulo.singular) }) : novo(t.modulo)} onClose={aGuardar ? () => {} : onClose}>
      <form onSubmit={guardar} className="space-y-4">
        <Campo rotulo={t.programa.singular} htmlFor="mod-programa">
          <select id="mod-programa" value={campos.id_programa} onChange={mudar('id_programa')} className={inputCls} disabled={!podeMudarPrograma} required>
            <option value="">{geral('escolhe')}</option>
            {programas.map(pr => <option key={pr.id_programa} value={pr.id_programa}>{pr.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo={geral('nome')} htmlFor="mod-nome">
          <input id="mod-nome" value={campos.nome} onChange={mudar('nome')} className={inputCls} required maxLength={200} />
        </Campo>
        <Campo rotulo={geral('codigo')} htmlFor="mod-codigo">
          <input id="mod-codigo" value={campos.codigo} onChange={mudar('codigo')} className={inputCls} maxLength={30} />
        </Campo>
        {(grupos.g1.ligado || grupos.g2.ligado) && (
          <div className="grid gap-4 sm:grid-cols-2">
            {grupos.g1.ligado && (
              <Campo rotulo={texto('numero', { grupo: grupos.g1.termo.singular })} htmlFor="mod-g1">
                <input id="mod-g1" type="number" min={1} max={99} value={campos.ano} onChange={mudar('ano')} className={inputCls} />
              </Campo>
            )}
            {grupos.g2.ligado && (
              <Campo rotulo={texto('numero', { grupo: grupos.g2.termo.singular })} htmlFor="mod-g2">
                <input id="mod-g2" type="number" min={1} max={99} value={campos.semestre} onChange={mudar('semestre')} className={inputCls} />
              </Campo>
            )}
          </div>
        )}
        <Campo rotulo={geral('descricao')} htmlFor="mod-descricao">
          <textarea id="mod-descricao" value={campos.descricao} onChange={mudar('descricao')} rows={3} className={inputCls} maxLength={1000} />
        </Campo>

        {modulo && podeCartao && (
          <Campo rotulo={texto('cartao')} htmlFor="mod-cartao" ajuda={texto('cartaoAjuda')}>
            {cartao && !tirarCartao && !ficheiro && (
              <p className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-linha bg-papel px-3 py-2 text-xs text-tinta-2">
                <span className="truncate">{cartao.titulo || cartao.url.split('/').pop()}</span>
                <button type="button" onClick={() => setTirarCartao(true)} className="shrink-0 text-ecgm-r hover:underline">{geral('tirar')}</button>
              </p>
            )}
            {tirarCartao && <p className="mb-2 text-xs text-cinza">{texto('semImagem')}</p>}
            <CampoFicheiro id="mod-cartao" aceita={aceites('imagem_externa')} ficheiro={ficheiro} onEscolher={escolher} progresso={progresso} />
          </Campo>
        )}
        <BotoesForm onCancelar={onClose} aGuardar={aGuardar} erro={erro} />
      </form>
    </Modal>
  );
}
