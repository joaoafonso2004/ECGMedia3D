'use client';

/* Peças da página Aprovações: o detalhe de um trabalho, com as decisões */

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { minuscula } from '@/lib/terminologia';
import { anoSemestre } from '@/lib/rotulos';
import { MAX_TITULO, MAX_DESCRICAO, textoCorrigido } from '@/lib/trabalhos';
import { Estado, Previsualizacao, useData } from '@/components/painel/Trabalho';
import BotaoFalar from '@/components/mensagens/BotaoFalar';

/** A capa e o vídeo que vão no pedido, por baixo do modelo */
function Acompanhantes({ capa, video }) {
  const texto = useTranslations('painel.aprovacoes.video');
  if (!capa && !video) return null;
  return (
    <div className={`grid gap-3 ${capa && video ? 'sm:grid-cols-2' : ''}`}>
      {capa && (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem do armazenamento */}
          <img src={capa} alt="" className="aspect-video w-full rounded-lg border border-linha bg-mosaico object-cover" />
          <figcaption className="mt-1 text-xs text-cinza">{texto('capa')}</figcaption>
        </figure>
      )}
      {video && (
        <figure>
          <video key={video.url} src={`${video.url}#t=0.001`} preload="metadata" controls playsInline aria-label={texto('titulo')}
            className="aspect-video w-full rounded-lg border border-linha bg-mosaico object-contain" />
          <figcaption className="mt-1 text-xs text-cinza">{texto('titulo')}</figcaption>
        </figure>
      )}
    </div>
  );
}

/**
 * O detalhe de um pedido, com as decisões.
 *   video: o vídeo que vai neste pedido (videoDoPedido), ou null
 * Com item.soVideo, decide-se só o vídeo de um trabalho já público.
 */
export function Detalhe({
  item, video, termos: t, agrup, modulo, numero, meu = false, aTratar, semMigracao, onAprovar, onRejeitar, onRejeitarVideo, onRetirar, onGuardarTexto,
}) {
  const texto = useTranslations('painel.aprovacoes');
  const doTrabalho = useTranslations('painel.trabalho');
  const geral = useTranslations('painel.geral');
  const comum = useTranslations('comum');
  const data = useData();
  const doVideo = useTranslations('painel.aprovacoes.video');
  const dasMensagens = useTranslations('site.mensagens');
  const [rejeitar, setRejeitar] = useState(null); // 'tudo', ou 'video' (só o vídeo deste pedido)
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  // Corrigir o texto: quem aprova pode mudar o título e a descrição antes de decidir (e depois de aprovar)
  const podeCorrigir = !item.soVideo && (item.status === 'pendente' || item.status === 'aprovado');
  const [corrigir, setCorrigir] = useState(false);
  const [titulo, setTitulo] = useState(item.titulo ?? '');
  const [descricao, setDescricao] = useState(item.descricao ?? '');
  const [erroTexto, setErroTexto] = useState('');

  const meta = [
    item.autor?.nome ?? geral('autorDesconhecido'),
    numero && `${t.identificador.singular} ${numero}`,
    modulo?.nome,
    modulo && anoSemestre(modulo.ano, modulo.semestre, agrup),
    data(item.created_at),
  ].filter(Boolean).join(' · ');

  function abrirCorrecao() {
    setTitulo(item.titulo ?? '');
    setDescricao(item.descricao ?? '');
    setErroTexto('');
    setCorrigir(true);
  }

  async function guardarTexto() {
    const mudanca = textoCorrigido(item, { titulo, descricao });
    if (mudanca.erro) { setErroTexto(texto(mudanca.erro)); return; }
    if (!Object.keys(mudanca).length) { setCorrigir(false); return; }
    if (await onGuardarTexto(item, mudanca)) setCorrigir(false);
  }

  async function confirmarRejeicao() {
    if (!semMigracao && !motivo.trim()) { setErro(texto('motivoEmFalta')); return; }
    if (rejeitar !== 'video') { onRejeitar(item, motivo.trim()); return; }
    if (await onRejeitarVideo(item, motivo.trim())) fecharRejeicao();
  }
  function fecharRejeicao() {
    setRejeitar(null);
    setMotivo('');
    setErro('');
  }

  return (
    <div className="space-y-4">
      <Previsualizacao item={item.soVideo ? item.video : item} />
      {!item.soVideo && <Acompanhantes capa={item.capa_url} video={video} />}

      {corrigir ? (
        <div className="space-y-3 rounded-xl border border-dashed border-linha-2 p-4">
          <p className="text-sm text-cinza">{texto('corrigirAjuda')}</p>
          <div>
            <label htmlFor={`titulo-${item.id_media_items}`} className="block text-sm font-medium text-tinta">{texto('campoTitulo')}</label>
            <input
              id={`titulo-${item.id_media_items}`}
              autoFocus
              value={titulo}
              maxLength={MAX_TITULO}
              onChange={e => { setTitulo(e.target.value); setErroTexto(''); }}
              className="mt-1 w-full rounded-lg border border-linha bg-papel px-3 py-2 text-sm text-tinta placeholder:text-cinza/70 focus:border-acao/60 focus:outline-none focus:ring-1 focus:ring-acao/20"
            />
          </div>
          <div>
            <label htmlFor={`descricao-${item.id_media_items}`} className="block text-sm font-medium text-tinta">{texto('campoDescricao')}</label>
            <textarea
              id={`descricao-${item.id_media_items}`}
              rows={5}
              value={descricao}
              maxLength={MAX_DESCRICAO}
              onChange={e => setDescricao(e.target.value)}
              className="mt-1 w-full rounded-lg border border-linha bg-papel px-3 py-2 text-sm text-tinta placeholder:text-cinza/70 focus:border-acao/60 focus:outline-none focus:ring-1 focus:ring-acao/20"
            />
            {descricao.length > MAX_DESCRICAO - 100 && (
              <p className="mt-1 text-right text-xs text-cinza">{descricao.length} / {MAX_DESCRICAO}</p>
            )}
          </div>
          {erroTexto && <p className="text-xs text-ecgm-r">{erroTexto}</p>}
          <div className="flex items-center gap-3">
            <button type="button" onClick={guardarTexto} disabled={aTratar || !titulo.trim()} className="botao-acao disabled:opacity-50">
              {texto('guardarTexto')}
            </button>
            <button type="button" onClick={() => setCorrigir(false)} className="text-sm text-cinza hover:text-tinta">
              {geral('cancelar')}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl font-semibold text-tinta">
              {item.soVideo ? doVideo('de', { titulo: item.titulo || comum('semTitulo') }) : item.titulo || comum('semTitulo')}
            </h2>
            <Estado estado={item.status} t={item.soVideo ? { genero: 'm' } : t.trabalho} />
          </div>
          <p className="mt-1 text-sm text-cinza">{meta}</p>
          {item.soVideo && item.status === 'pendente' && (
            <p className="mt-3 text-sm text-tinta-2">
              {doVideo('soVideo', { trabalho: minuscula(t.trabalho.singular), genero: t.trabalho.genero })}
            </p>
          )}
          {!item.soVideo && item.descricao && <p className="mt-3 whitespace-pre-line text-sm text-tinta-2">{item.descricao}</p>}
          {podeCorrigir && !rejeitar && (
            <button type="button" onClick={abrirCorrecao} disabled={aTratar} className="mt-2 text-sm text-acao hover:underline disabled:opacity-50">
              ✎ {texto('corrigirTexto')}
            </button>
          )}
        </div>
      )}

      {item.status === 'rejeitado' && item.motivo_rejeicao && (
        <div className="rounded-lg border border-ecgm-r/25 bg-ecgm-r/5 px-4 py-3 text-sm text-tinta-2">
          <b className="font-medium text-tinta">{texto('motivo')}</b> {item.motivo_rejeicao}
          {item.decidido_em && <span className="text-cinza"> ({data(item.decidido_em)})</span>}
        </div>
      )}

      {item.status === 'pendente' && !rejeitar && !corrigir && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => onAprovar(item)} disabled={aTratar} className="botao-acao h-12 disabled:opacity-50">
            ✓ {texto('aprovar')}
          </button>
          <button type="button" onClick={() => setRejeitar('tudo')} disabled={aTratar} className="botao h-12 disabled:opacity-50">
            ✕ {texto('rejeitar')}
          </button>
          {video && !item.soVideo && (
            <button type="button" onClick={() => setRejeitar('video')} disabled={aTratar} className="col-span-2 text-sm text-cinza hover:text-ecgm-r disabled:opacity-50">
              {doVideo('rejeitarSo')}
            </button>
          )}
        </div>
      )}

      {item.status === 'pendente' && rejeitar && (
        <div className="rounded-xl border border-dashed border-linha-2 p-4">
          <label htmlFor={`motivo-${item.id_media_items}`} className="block text-sm font-medium text-tinta">
            {semMigracao ? texto('motivoOpcional') : texto('motivoObrigatorio')}
          </label>
          {rejeitar === 'video' && (
            <p className="mt-1 text-sm text-cinza">{doVideo('rejeitarSoTexto', { trabalho: minuscula(t.trabalho.singular), genero: t.trabalho.genero })}</p>
          )}
          <textarea
            id={`motivo-${item.id_media_items}`}
            autoFocus
            rows={3}
            maxLength={500}
            value={motivo}
            onChange={e => { setMotivo(e.target.value); setErro(''); }}
            placeholder={texto('motivoExemplo')}
            className="mt-2 w-full rounded-lg border border-linha bg-papel px-3 py-2 text-sm text-tinta placeholder:text-cinza/70 focus:border-acao/60 focus:outline-none focus:ring-1 focus:ring-acao/20"
          />
          {semMigracao && (
            <p className="mt-1 text-xs text-cinza">{texto('semMigracao', { ficheiro: '20261129_motivo_rejeicao.sql' })}</p>
          )}
          {erro && <p className="mt-1 text-xs text-ecgm-r">{erro}</p>}
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={confirmarRejeicao}
              disabled={aTratar || (!semMigracao && !motivo.trim())}
              className="botao-acao disabled:opacity-50"
            >
              {texto('confirmarRejeicao')}
            </button>
            <button type="button" onClick={fecharRejeicao} className="text-sm text-cinza hover:text-tinta">
              {geral('cancelar')}
            </button>
          </div>
        </div>
      )}

      {item.status === 'aprovado' && !corrigir && (
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => onRetirar(item)} disabled={aTratar} className="botao hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
            {doTrabalho('retirarTitulo', { biblioteca: minuscula(t.biblioteca.singular), genero: t.biblioteca.genero })}
          </button>
          {video && (
            <button type="button" onClick={() => onRetirar(item, true)} disabled={aTratar} className="botao hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
              {doVideo('retirar')}
            </button>
          )}
        </div>
      )}

      {item.id_autor && !meu && !corrigir && !rejeitar && (
        <BotaoFalar
          trabalho={{ id: item.id_media_items, titulo: item.titulo || comum('semTitulo'), estado: item.status, modulo: modulo?.nome, capa: item.capa_url }}
          className="botao w-full"
        >
          {dasMensagens('falarCom', { nome: item.autor?.nome ?? texto('oAutor') })}
        </BotaoFalar>
      )}
    </div>
  );
}
