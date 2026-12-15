'use client';

/*
 * O modelo 3D ou o vídeo de fundo do cartão de cada módulo (um de cada
 * por módulo). Serve às páginas Modelos 3D e Vídeos de fundo, que
 * substituem /admin/modelos, /admin/videos, /gestor/modelos e /gestor/videos.
 *
 * O conteúdo guarda o programa do módulo (id_programa) e liga-se ao
 * módulo por modulo_media; não guarda o módulo em id_modulo, porque aí
 * contaria como trabalho nas páginas públicas. Pede gerir_conteudo_3d no módulo.
 */

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { minuscula } from '@/lib/terminologia';
import { anoSemestre, agrupamentos } from '@/lib/rotulos';
import { modulosOndePode } from '@/lib/painel';
import { enviarFicheiro, apagarFicheiro } from '@/lib/envio';
import { aceites, erroDoFicheiro, normalizar } from '@/lib/trabalhos';
import { tipoMedia } from '@/lib/media';
import { tipoOficial } from '@/lib/estrutura';
import { ajustesDoItem, colunasDosAjustes } from '@/lib/modelos3d';
import { Campo, inputCls, Modal, useAviso } from '@/components/tipos/ui';
import { usePainel } from '@/app/painel/PainelContexto';
import AjustesModelo from './AjustesModelo';
import { Cabecalho, CampoFicheiro, Confirmar, Escolha, EstadoDados, Miniatura, Pagina, Procura, Restrito, semErro, useDados } from './Pagina';

const CASOS = {
  modelo: {
    item: 'modelos', tipo: 'modelo3d', titulo: 'Modelos 3D', nome: 'modelo 3D', oNome: 'o modelo 3D',
    descricao: m => `O modelo 3D que aparece no cartão de cada ${m}, com a escala, a animação e a posição.`,
    aceita: aceites('modelo3d'), formato: 'Só ficheiros GLB.',
  },
  video: {
    item: 'videos', tipo: 'video', titulo: 'Vídeos de fundo', nome: 'vídeo', oNome: 'o vídeo',
    descricao: m => `O vídeo que passa no cartão de cada ${m} quando se passa por cima.`,
    aceita: aceites('video_externo'), formato: 'Só vídeos MP4, WEBM ou MOV.',
  },
};

const COLUNAS = 'id_media_items, titulo, tipo, url, escala, offset_y, animacao_tipo, rotacao_x, rotacao_y, rotacao_z, posicao_x';

async function buscar(idEntidade, caso) {
  const sb = createSupabaseBrowser();
  const programas = semErro(await sb.from('programa').select('id_programa, nome').eq('id_entidade', idEntidade).order('nome'));
  const ids = programas.map(p => p.id_programa);
  const modulos = ids.length
    ? semErro(await sb.from('modulo')
      .select(`id_modulo, nome, codigo, ano, semestre, id_programa, modulo_media(media_items(${COLUNAS}))`)
      .in('id_programa', ids).order('nome'))
    : [];
  return {
    programas,
    modulos: modulos.map(m => ({
      ...m,
      conteudo: (m.modulo_media ?? []).map(l => l.media_items).find(x => x && tipoMedia(x) === caso) ?? null,
    })),
  };
}

export default function ConteudoDosModulos({ caso }) {
  return <Restrito item={CASOS[caso].item}><Lista caso={caso} /></Restrito>;
}

function Lista({ caso }) {
  const c = CASOS[caso];
  const p = usePainel();
  const t = p.termos;
  const grupos = agrupamentos(t, p.tipo?.config ?? null);
  const idEntidade = p.entidade.id_entidade;
  const [dados, recarregar] = useDados(() => buscar(idEntidade, caso), [idEntidade, caso]);
  const [texto, setTexto] = useState('');
  const [mostrar, setMostrar] = useState('');   // '' | 'com' | 'sem'
  const [editar, setEditar] = useState(null);
  const [tirar, setTirar] = useState(null);
  const [aviso, avisar] = useAviso();

  const modulos = dados?.modulos ?? [];
  const ondePode = modulosOndePode('gerir_conteudo_3d', p.papel, modulos, p.superadmin);
  const meus = modulos.filter(m => ondePode.includes(m.id_modulo));
  const filtrados = meus.filter(m =>
    (!mostrar || (mostrar === 'com') === Boolean(m.conteudo)) &&
    (!texto || [m.nome, m.codigo].some(v => normalizar(v).includes(normalizar(texto)))));
  const porPrograma = (dados?.programas ?? [])
    .map(pr => ({ ...pr, modulos: filtrados.filter(m => m.id_programa === pr.id_programa) }))
    .filter(pr => pr.modulos.length);

  async function tirarConteudo(m) {
    await apagarFicheiro(m.conteudo.url);
    const { data, error } = await createSupabaseBrowser().from('media_items').delete()
      .eq('id_media_items', m.conteudo.id_media_items).select('id_media_items');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error(`Não tens permissão para tirar ${c.oNome}.`);
    avisar(`${c.nome.charAt(0).toUpperCase()}${c.nome.slice(1)} tirado.`);
    recarregar();
  }

  return (
    <Pagina>
      {aviso}
      <Cabecalho titulo={c.titulo} descricao={c.descricao(minuscula(t.modulo.singular))} />

      <EstadoDados dados={dados} vazio={dados?.modulos && meus.length === 0 && <p className="text-sm text-cinza">Ainda não há {minuscula(t.modulo.plural)} onde possas pôr {c.oNome}.</p>}>
        <div className="mt-6 flex flex-wrap gap-2">
          <Procura valor={texto} onChange={setTexto} rotulo={`Procurar ${minuscula(t.modulo.singular)}`} />
          <Escolha valor={mostrar} onChange={setMostrar} rotulo="Mostrar">
            <option value="">Mostrar: tod{t.modulo.genero === 'f' ? 'as' : 'os'}</option>
            <option value="com">Com {c.nome}</option>
            <option value="sem">Sem {c.nome}</option>
          </Escolha>
        </div>

        {porPrograma.length === 0 && <p className="mt-6 text-sm text-cinza">Nada encontrado.</p>}
        {porPrograma.map(pr => (
          <section key={pr.id_programa} className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-cinza">{pr.nome}</h2>
            <ul className="mt-3 divide-y divide-linha overflow-hidden rounded-xl border border-linha bg-superficie">
              {pr.modulos.map(m => (
                <li key={m.id_modulo} className="flex flex-wrap items-center gap-4 p-3">
                  <div className="h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-linha">
                    <Miniatura item={m.conteudo} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-tinta">{m.nome}</p>
                    <p className="truncate text-xs text-cinza">
                      {[anoSemestre(m.ano, m.semestre, grupos), m.conteudo ? (m.conteudo.titulo || m.conteudo.url.split('/').pop()) : `Sem ${c.nome}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setEditar(m)} className="botao h-9 text-[13.5px]">
                      {m.conteudo ? (caso === 'modelo' ? 'Ajustar' : 'Trocar') : `Pôr ${c.nome}`}
                    </button>
                    {m.conteudo && <button type="button" onClick={() => setTirar(m)} className="botao h-9 text-[13.5px] text-ecgm-r">Tirar</button>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </EstadoDados>

      {editar && (
        <Editor
          caso={caso}
          modulo={editar}
          onClose={() => setEditar(null)}
          onGuardado={() => { setEditar(null); avisar('Guardado.'); recarregar(); }}
        />
      )}
      {tirar && (
        <Confirmar titulo={`Tirar ${c.oNome}`} botao="Tirar" onConfirmar={() => tirarConteudo(tirar)} onClose={() => setTirar(null)}>
          <p>Tirar {c.oNome} de <b>{tirar.nome}</b>? O ficheiro apaga-se e não se pode desfazer.</p>
        </Confirmar>
      )}
    </Pagina>
  );
}

function Editor({ caso, modulo, onClose, onGuardado }) {
  const textoFicheiro = useTranslations('painel.ficheiro');
  const c = CASOS[caso];
  const atual = modulo.conteudo;
  const [titulo, setTitulo] = useState(atual?.titulo ?? '');
  const [ajustes, setAjustes] = useState(() => ajustesDoItem(atual ?? {}, 'modulo'));
  const [ficheiro, setFicheiro] = useState(null);
  const [local, setLocal] = useState(null); // endereço do ficheiro escolhido, para a pré-visualização
  const [progresso, setProgresso] = useState(null);
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);

  function escolher(f) {
    const problema = f && (erroDoFicheiro(f, textoFicheiro) || (tipoOficial(f.name) !== c.tipo ? c.formato : ''));
    setErro(problema || '');
    if (local) URL.revokeObjectURL(local);
    setFicheiro(problema ? null : f);
    setLocal(f && !problema ? URL.createObjectURL(f) : null);
    if (f && !problema && !titulo) setTitulo(f.name.replace(/\.[^.]+$/, ''));
  }

  async function guardar() {
    setAGuardar(true);
    setErro('');
    const sb = createSupabaseBrowser();
    let enviado = null;
    try {
      if (ficheiro) {
        enviado = (await enviarFicheiro(ficheiro, { onProgresso: setProgresso, texto: textoFicheiro })).url;
        setProgresso(null);
      }
      const linha = {
        titulo: titulo.trim() || modulo.nome,
        url: enviado ?? atual.url,
        ...(caso === 'modelo' ? colunasDosAjustes(ajustes) : { loop: true }),
      };
      if (atual) {
        const r = await sb.from('media_items').update(linha).eq('id_media_items', atual.id_media_items).select('id_media_items');
        if (r.error) throw new Error(r.error.message);
        if (!r.data?.length) throw new Error('Não tens permissão para mudar isto.');
        if (enviado) await apagarFicheiro(atual.url).catch(() => {});
      } else {
        const r = await sb.from('media_items')
          .insert({ ...linha, tipo: c.tipo, id_programa: modulo.id_programa }).select('id_media_items');
        if (r.error) throw new Error(r.error.message);
        if (!r.data?.length) throw new Error('Não tens permissão para pôr isto aqui.');
        const id = r.data[0].id_media_items;
        const ligacao = await sb.from('modulo_media').insert({ id_modulo: modulo.id_modulo, id_media_items: id });
        if (ligacao.error) {
          await sb.from('media_items').delete().eq('id_media_items', id);
          throw new Error(ligacao.error.message);
        }
      }
      onGuardado();
    } catch (e) {
      if (enviado) await apagarFicheiro(enviado).catch(() => {});
      setErro(e.message);
      setProgresso(null);
      setAGuardar(false);
    }
  }

  const url = local ?? atual?.url ?? null;
  return (
    <Modal titulo={`${c.titulo} · ${modulo.nome}`} onClose={aGuardar ? () => {} : onClose} largura={caso === 'modelo' ? 'max-w-4xl' : 'max-w-xl'}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo={atual ? 'Trocar o ficheiro' : 'Ficheiro'} htmlFor="conteudo-ficheiro" ajuda={c.formato}>
            <CampoFicheiro id="conteudo-ficheiro" aceita={c.aceita} ficheiro={ficheiro} onEscolher={escolher} progresso={progresso} />
          </Campo>
          <Campo rotulo="Nome" htmlFor="conteudo-titulo">
            <input id="conteudo-titulo" value={titulo} onChange={e => setTitulo(e.target.value)} className={inputCls} maxLength={200} placeholder={modulo.nome} />
          </Campo>
        </div>
        {!url && <p className="rounded-xl border border-dashed border-linha p-6 text-center text-sm text-cinza">Escolhe o ficheiro para o veres aqui.</p>}
        {url && caso === 'modelo' && <AjustesModelo tipo="modulo" url={url} ajustes={ajustes} onChange={setAjustes} />}
        {url && caso === 'video' && (
          <video key={url} src={url} controls muted loop playsInline className="aspect-video w-full rounded-xl bg-mosaico object-cover" />
        )}
      </div>
      {erro && <p className="mt-4 text-sm text-ecgm-r" role="alert">{erro}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={aGuardar} className="botao">Cancelar</button>
        <button type="button" onClick={guardar} disabled={aGuardar || !url} className="botao-acao disabled:opacity-60">{aGuardar ? 'A guardar…' : 'Guardar'}</button>
      </div>
    </Modal>
  );
}
