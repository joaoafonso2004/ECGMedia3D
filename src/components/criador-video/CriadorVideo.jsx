'use client';

/**
 * Criador de vídeo do painel (/painel/criador): escolher um modelo 3D, a
 * animação, o fundo e o formato, ver como fica e gravar um MP4, WebM ou GIF.
 * O vídeo é gravado no browser e descarregado logo; guardá-lo nos trabalhos
 * da pessoa é um passo à parte. O assistente (opcional) preenche os campos
 * a partir de uma frase.
 *
 * As regras (formatos, limites, movimento) estão em lib/criadorVideo.js; a
 * cena em Cena.jsx; a gravação em exportar.js. Só de cliente: a página
 * carrega-o com next/dynamic e ssr: false.
 */

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePainel } from '@/app/painel/PainelContexto';
import { Cabecalho, Pagina } from '@/components/painel/Pagina';
import { Campo, inputCls } from '@/components/tipos/ui';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { apagarFicheiro, enviarFicheiro } from '@/lib/envio';
import { ajustesDoItem } from '@/lib/modelos3d';
import { osMeus } from '@/lib/terminologia';
import { resumoDasMudancas } from '@/lib/assistente';
import {
  ANIMACOES, CONFIG_INICIAL, FICHEIROS, FORMATOS, LIMITES,
  arrastar, nomeDoFicheiro, normalizarConfiguracao, tamanhoDaPrevia, tamanhoDeSaida,
} from '@/lib/criadorVideo';
import Cena from './Cena';
import Assistente from './Assistente';
import { GravacaoCancelada, descarregar, gravar } from './exportar';

const ALTURA_MAXIMA = 620; // da pré-visualização, em píxeis

/* ─── Peças da página ──────────────────────────────────────────── */
function Seccao({ titulo, children }) {
  return (
    <section className="space-y-3 rounded-xl border border-linha bg-superficie p-4">
      <h2 className="text-[11px] font-semibold uppercase tracking-widest text-cinza">{titulo}</h2>
      {children}
    </section>
  );
}

/** Botões lado a lado, um escolhido (MP4/WebM/GIF, Cor/Imagem/Vídeo) */
function Opcoes({ valor, opcoes, onChange, rotulo, desativado }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="flex overflow-hidden rounded-lg border border-linha">
      {opcoes.map(o => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={valor === o.valor}
          disabled={desativado}
          onClick={() => onChange(o.valor)}
          className={`flex-1 py-2 text-xs font-medium transition disabled:opacity-50
            ${valor === o.valor ? 'bg-acao/15 text-acao' : 'text-cinza hover:bg-papel hover:text-tinta-2'}`}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

function Deslizador({ id, rotulo, valor, limites, passo, unidade, onChange, desativado }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <label htmlFor={id} className="font-medium text-cinza">{rotulo}</label>
        <span className="tabular-nums text-tinta-2">{valor.toLocaleString('pt-PT', { maximumFractionDigits: 2 })}{unidade}</span>
      </div>
      <input
        id={id}
        type="range"
        min={limites.min}
        max={limites.max}
        step={passo}
        value={valor}
        disabled={desativado}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full accent-acao"
      />
    </div>
  );
}

const ficheiroLocal = f => /\.glb$/i.test(f?.name ?? '');

/* ─── O criador ───────────────────────────────────────────────── */
export default function CriadorVideo() {
  const p = usePainel();

  const [config, setConfig] = useState(CONFIG_INICIAL);
  const mudar = (campo, valor) => setConfig(c => normalizarConfiguracao({ [campo]: valor }, c).configuracao);

  /* Modelos: os da biblioteca que a pessoa pode ver, ou um GLB do computador */
  const [modelos, setModelos] = useState(null);
  const [escolha, setEscolha] = useState(null); // { origem: 'biblioteca', id } | { origem: 'local' }
  const [local, setLocal] = useState(null);     // { url, nome } do GLB do computador
  const [posicao, setPosicao] = useState({ x: 0, y: 0 });

  useEffect(() => {
    let ativo = true;
    createSupabaseBrowser().from('media_items')
      .select('id_media_items, titulo, url, rotacao_x, rotacao_y, rotacao_z')
      .eq('tipo', 'modelo3d').order('titulo')
      .then(({ data }) => {
        if (!ativo) return;
        const lista = (data ?? []).filter(m => m.url);
        setModelos(lista);
        setEscolha(e => e ?? (lista[0] ? { origem: 'biblioteca', id: lista[0].id_media_items } : null));
      });
    return () => { ativo = false; };
  }, []);

  const doLocal = escolha?.origem === 'local';
  const item = !doLocal && escolha ? modelos?.find(m => m.id_media_items === escolha.id) ?? null : null;
  const url = doLocal ? local?.url ?? null : item?.url ?? null;
  const nomeDoModelo = doLocal ? local?.nome?.replace(/\.glb$/i, '') : item?.titulo;

  function escolherDaBiblioteca(id) {
    setEscolha({ origem: 'biblioteca', id: Number(id) });
    setPosicao({ x: 0, y: 0 });
  }

  function escolherDoComputador(ficheiro) {
    if (!ficheiro) return;
    if (!ficheiroLocal(ficheiro)) {
      setErroModelo('Escolhe um ficheiro .glb.');
      return;
    }
    if (local) URL.revokeObjectURL(local.url);
    setLocal({ url: URL.createObjectURL(ficheiro), nome: ficheiro.name });
    setEscolha({ origem: 'local' });
    setPosicao({ x: 0, y: 0 });
    setErroModelo(null);
  }

  /* Estado do modelo na cena */
  const [carregado, setCarregado] = useState(null);
  const [falhou, setFalhou] = useState(null);
  const [erroModelo, setErroModelo] = useState(null);
  const onPronto = useCallback(u => setCarregado(u), []);
  const onErro = useCallback(u => setFalhou(u), []);

  /* Fundo: a cor, ou uma imagem ou um vídeo do computador */
  const [tipoFundo, setTipoFundo] = useState('cor');
  const [media, setMedia] = useState(null); // { tipo: 'imagem'|'video', elemento, url, nome }

  function largarMedia(m) {
    if (!m) return;
    if (m.tipo === 'video') { m.elemento.pause(); m.elemento.removeAttribute('src'); m.elemento.load(); }
    URL.revokeObjectURL(m.url);
  }

  function escolherFundo(ficheiro) {
    if (!ficheiro) return;
    const tipo = ficheiro.type.startsWith('video/') ? 'video' : ficheiro.type.startsWith('image/') ? 'imagem' : null;
    if (!tipo) return;
    const urlMedia = URL.createObjectURL(ficheiro);
    const pronto = elemento => setMedia(antigo => {
      largarMedia(antigo);
      return { tipo, elemento, url: urlMedia, nome: ficheiro.name };
    });
    if (tipo === 'imagem') {
      const img = new Image();
      img.onload = () => pronto(img);
      img.src = urlMedia;
    } else {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, loop: true, playsInline: true });
      v.onloadeddata = () => { v.play().catch(() => {}); pronto(v); };
      v.src = urlMedia;
    }
    setTipoFundo(tipo);
  }

  // Ao sair da página: o vídeo de fundo para e os ficheiros do computador saem da memória
  const paraLargar = useRef({});
  useEffect(() => { paraLargar.current = { media, local }; }, [media, local]);
  useEffect(() => () => {
    const { media: m, local: l } = paraLargar.current;
    if (m?.tipo === 'video') m.elemento.pause();
    if (m) URL.revokeObjectURL(m.url);
    if (l) URL.revokeObjectURL(l.url);
  }, []);

  const mediaAtiva = media && media.tipo === tipoFundo ? media : null;
  const fundo = {
    cor: config.corFundo,
    imagem: mediaAtiva?.tipo === 'imagem' ? mediaAtiva.elemento : null,
    video: mediaAtiva?.tipo === 'video' ? mediaAtiva.elemento : null,
  };

  /* Pré-visualização: do tamanho que cabe, com a forma do vídeo */
  const caixa = useRef(null);
  const [espaco, setEspaco] = useState({ largura: 0, altura: ALTURA_MAXIMA });
  useEffect(() => {
    const el = caixa.current;
    if (!el) return undefined;
    const obs = new ResizeObserver(([e]) => setEspaco({
      largura: e.contentRect.width,
      altura: Math.max(300, Math.min(ALTURA_MAXIMA, window.innerHeight - 260)),
    }));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const previa = tamanhoDaPrevia(config.formato, espaco.largura, espaco.altura);

  const ajustes = useMemo(() => {
    const doItem = ajustesDoItem(item ?? {});
    return {
      animacao: config.animacao, velocidade: config.velocidade, escala: config.escala,
      rotacaoX: doItem.rotacaoX, rotacaoY: doItem.rotacaoY, rotacaoZ: doItem.rotacaoZ,
      posicaoX: posicao.x, posicaoY: posicao.y,
    };
  }, [config.animacao, config.velocidade, config.escala, item, posicao]);

  /* Arrastar o modelo na pré-visualização */
  const arrasto = useRef(null);
  function onPointerDown(e) {
    if (aGravar || !url) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arrasto.current = { x: e.clientX, y: e.clientY, inicio: posicao };
  }
  function onPointerMove(e) {
    const a = arrasto.current;
    if (a) setPosicao(arrastar(a.inicio, e.clientX - a.x, e.clientY - a.y, previa.altura));
  }
  const onPointerUp = () => { arrasto.current = null; };

  /* Gravar e descarregar; guardar nos trabalhos é à parte */
  const relogio = useRef({ fixo: null });
  const cena = useRef(null);
  const onCriada = useCallback(get => { cena.current = get; }, []);
  const controlo = useRef(null);
  const [gravacao, setGravacao] = useState({ estado: 'parado' });
  const aGravar = gravacao.estado === 'a-gravar';

  async function onGravar() {
    if (!cena.current || !url || aGravar) return;
    const cfg = normalizarConfiguracao(config).configuracao;
    const c = new AbortController();
    controlo.current = c;
    setGravacao({ estado: 'a-gravar', progresso: 0 });
    try {
      const blob = await gravar({
        get: cena.current, relogio, video: fundo.video, config: cfg, sinal: c.signal,
        onProgresso: progresso => setGravacao({ estado: 'a-gravar', progresso }),
      });
      const titulo = cfg.titulo || (nomeDoModelo ? `Vídeo de ${nomeDoModelo}` : 'Vídeo');
      const nome = nomeDoFicheiro(titulo, cfg.ficheiro);
      descarregar(blob, nome);
      setGravacao({ estado: 'feito', blob, nome, titulo, ficheiro: cfg.ficheiro });
    } catch (e) {
      setGravacao(e instanceof GravacaoCancelada
        ? { estado: 'parado' }
        : { estado: 'erro', mensagem: e?.message || 'Não foi possível gravar o vídeo.' });
    } finally {
      controlo.current = null;
    }
  }

  async function onGuardar() {
    const g = gravacao;
    setGravacao({ ...g, aGuardar: 0, erroGuardar: null });
    let enviado = null;
    try {
      const ficheiro = new File([g.blob], g.nome, { type: g.blob.type });
      enviado = await enviarFicheiro(ficheiro, { onProgresso: v => setGravacao(x => ({ ...x, aGuardar: v })) });
      const { error } = await createSupabaseBrowser().from('media_items').insert({
        titulo: g.titulo,
        tipo: g.ficheiro === 'gif' ? 'gif_gerado' : 'video_gerado',
        url: enviado.url,
        id_autor: p.utilizador.id,
        status: 'pessoal',
      });
      if (error) throw new Error(error.message);
      setGravacao(x => ({ ...x, aGuardar: null, guardado: true }));
    } catch (e) {
      if (enviado) apagarFicheiro(enviado.url).catch(() => {});
      setGravacao(x => ({ ...x, aGuardar: null, erroGuardar: e?.message || 'Não foi possível guardar.' }));
    }
  }

  /* Assistente: aplica a resposta e guarda o que estava, para desfazer */
  const [anterior, setAnterior] = useState(null);
  function aplicarAssistente({ campos = {}, modelo = null }) {
    const { validos } = normalizarConfiguracao(campos, config);
    const doModelo = modelo ? modelos?.find(m => m.titulo === modelo) ?? null : null;
    const mudou = resumoDasMudancas(validos, doModelo?.titulo ?? null);
    if (!mudou.length) return mudou;
    setAnterior({ config, escolha, posicao });
    setConfig(c => ({ ...c, ...validos }));
    if (doModelo) {
      setEscolha({ origem: 'biblioteca', id: doModelo.id_media_items });
      setPosicao({ x: 0, y: 0 });
    }
    return mudou;
  }
  function desfazer() {
    if (!anterior) return;
    setConfig(anterior.config);
    setEscolha(anterior.escolha);
    setPosicao(anterior.posicao);
    setAnterior(null);
  }

  const saida = tamanhoDeSaida(config.formato, config.ficheiro);
  const temTrabalhos = p.itens.some(i => i.id === 'meus_trabalhos');
  const aCarregar = url && carregado !== url && falhou !== url;

  return (
    <Pagina largura="max-w-7xl">
      <Cabecalho
        titulo="Criador de vídeo"
        descricao="Escolhe um modelo 3D, a animação, o fundo e o formato, vê como fica e grava o vídeo."
      />

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Pré-visualização e gravação */}
        <div ref={caixa} className="min-w-0">
          <div className="lg:sticky lg:top-6">
            <div
              className={`relative mx-auto overflow-hidden rounded-xl border border-linha bg-mosaico ${url && !aGravar ? 'cursor-grab active:cursor-grabbing' : ''}`}
              style={{ width: previa.largura, height: previa.altura, touchAction: 'none' }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {previa.largura > 0 && (
                <Cena url={url} fundo={fundo} ajustes={ajustes} relogio={relogio}
                  onCriada={onCriada} onPronto={onPronto} onErro={onErro} />
              )}
              {(!url || aCarregar || falhou === url) && (
                <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center">
                  <p className="rounded-lg bg-black/55 px-3 py-2 text-sm text-white">
                    {!url
                      ? (modelos && !modelos.length ? 'Ainda não há modelos 3D na biblioteca. Escolhe um GLB do teu computador.' : 'Escolhe um modelo 3D.')
                      : falhou === url ? 'Não foi possível abrir este modelo 3D.' : 'A carregar o modelo 3D…'}
                  </p>
                </div>
              )}
              {aGravar && (
                <div className="absolute inset-0 grid place-items-center bg-black/30">
                  <p className="rounded-lg bg-black/70 px-3 py-2 text-sm font-medium text-white" aria-live="polite">
                    A gravar… {Math.round(gravacao.progresso * 100)}%
                  </p>
                </div>
              )}
            </div>

            <div className="mx-auto mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-cinza" style={{ maxWidth: Math.max(previa.largura, 320) }}>
              <span>Arrasta o modelo para o mudar de sítio.</span>
              {(posicao.x !== 0 || posicao.y !== 0) && (
                <button type="button" className="underline hover:text-tinta" onClick={() => setPosicao({ x: 0, y: 0 })} disabled={aGravar}>
                  Pôr ao centro
                </button>
              )}
            </div>

            {/* Gravar */}
            <div className="mx-auto mt-4 rounded-xl border border-linha bg-superficie p-4" style={{ maxWidth: Math.max(previa.largura, 320) }}>
              <p className="text-sm text-tinta-2">
                {config.ficheiro.toUpperCase()} · {saida.largura} × {saida.altura} · {config.duracao} s
              </p>
              {aGravar ? (
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-mosaico" role="progressbar"
                    aria-label="Progresso da gravação" aria-valuenow={Math.round(gravacao.progresso * 100)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full bg-acao transition-[width]" style={{ width: `${Math.round(gravacao.progresso * 100)}%` }} />
                  </div>
                  <button type="button" className="botao h-9 text-[13.5px]" onClick={() => controlo.current?.abort()}>Cancelar</button>
                </div>
              ) : (
                <button type="button" className="botao-acao mt-3 w-full justify-center disabled:opacity-50"
                  onClick={onGravar} disabled={!url || falhou === url || aCarregar}>
                  Gravar e descarregar
                </button>
              )}

              <div aria-live="polite">
                {gravacao.estado === 'erro' && <p className="mt-3 text-sm text-ecgm-r">{gravacao.mensagem}</p>}
                {gravacao.estado === 'feito' && (
                  <div className="mt-3 border-t border-linha pt-3 text-sm">
                    <p className="text-tinta-2">Descarregado: <span className="font-medium text-tinta">{gravacao.nome}</span></p>
                    {gravacao.guardado ? (
                      <p className="mt-2 text-tinta-2">
                        Guardado como pessoal{temTrabalhos && <> em <Link href="/painel/trabalhos" className="font-medium text-acao underline">{osMeus(p.termos.trabalho)}</Link></>}.
                      </p>
                    ) : (
                      <button type="button" className="botao mt-2 h-9 text-[13.5px] disabled:opacity-50" onClick={onGuardar} disabled={gravacao.aGuardar != null}>
                        {gravacao.aGuardar != null ? `A guardar… ${Math.round(gravacao.aGuardar * 100)}%` : `Guardar também em ${osMeus(p.termos.trabalho)}`}
                      </button>
                    )}
                    {gravacao.erroGuardar && <p className="mt-2 text-ecgm-r">{gravacao.erroGuardar}</p>}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Campos */}
        <div className="space-y-4">
          <Assistente
            titulosModelos={(modelos ?? []).map(m => m.titulo).filter(Boolean)}
            onResposta={aplicarAssistente}
            podeDesfazer={Boolean(anterior)}
            onDesfazer={desfazer}
            desativado={aGravar}
          />

          <Seccao titulo="Modelo 3D">
            <Campo rotulo="Da biblioteca" htmlFor="criador-modelo">
              <select id="criador-modelo" className={inputCls} disabled={aGravar || !modelos?.length}
                value={!doLocal && escolha ? escolha.id : ''}
                onChange={e => escolherDaBiblioteca(e.target.value)}>
                {doLocal && <option value="">{local?.nome}</option>}
                {!modelos && <option value="">A carregar…</option>}
                {modelos?.map(m => <option key={m.id_media_items} value={m.id_media_items}>{m.titulo || `Modelo ${m.id_media_items}`}</option>)}
              </select>
            </Campo>
            <Campo rotulo="Ou do teu computador (.glb)" htmlFor="criador-glb">
              <input id="criador-glb" type="file" accept=".glb,model/gltf-binary" disabled={aGravar}
                onChange={e => { escolherDoComputador(e.target.files?.[0]); e.target.value = ''; }}
                className="block w-full text-sm text-tinta-2 file:mr-3 file:rounded-lg file:border file:border-linha-2 file:bg-superficie file:px-3 file:py-1.5 file:text-sm file:text-tinta hover:file:border-tinta" />
            </Campo>
            {erroModelo && <p className="text-xs text-ecgm-r">{erroModelo}</p>}
          </Seccao>

          <Seccao titulo="Animação">
            <select aria-label="Animação" className={inputCls} value={config.animacao} disabled={aGravar}
              onChange={e => mudar('animacao', e.target.value)}>
              {ANIMACOES.map(a => <option key={a.valor} value={a.valor}>{a.rotulo}</option>)}
            </select>
            {config.animacao === 'modelo' && <p className="text-xs text-cinza">Só mexe se o ficheiro trouxer uma animação.</p>}
            <Deslizador id="criador-velocidade" rotulo="Velocidade" valor={config.velocidade} limites={LIMITES.velocidade} passo={0.05}
              unidade="×" onChange={v => mudar('velocidade', v)} desativado={aGravar || config.animacao === 'nenhuma'} />
            <Deslizador id="criador-escala" rotulo="Tamanho do modelo" valor={config.escala} limites={LIMITES.escala} passo={0.1}
              unidade="×" onChange={v => mudar('escala', v)} desativado={aGravar} />
          </Seccao>

          <Seccao titulo="Fundo">
            <Opcoes rotulo="Tipo de fundo" valor={tipoFundo} desativado={aGravar} onChange={setTipoFundo}
              opcoes={[{ valor: 'cor', rotulo: 'Cor' }, { valor: 'imagem', rotulo: 'Imagem' }, { valor: 'video', rotulo: 'Vídeo' }]} />
            {tipoFundo === 'cor' ? (
              <div className="flex items-center gap-3">
                <input type="color" aria-label="Cor do fundo" value={config.corFundo} disabled={aGravar}
                  onChange={e => mudar('corFundo', e.target.value)} className="h-9 w-14 cursor-pointer rounded border border-linha bg-papel" />
                <span className="font-mono text-xs text-cinza">{config.corFundo}</span>
              </div>
            ) : (
              <Campo rotulo={tipoFundo === 'imagem' ? 'Imagem (JPG, PNG)' : 'Vídeo (MP4, WebM)'} htmlFor="criador-fundo"
                ajuda={mediaAtiva ? `${mediaAtiva.nome} · preenche o vídeo todo; o que sobra é cortado.` : 'Enquanto não escolheres, fica a cor.'}>
                <input id="criador-fundo" type="file" disabled={aGravar}
                  accept={tipoFundo === 'imagem' ? 'image/png,image/jpeg,image/webp' : 'video/mp4,video/webm'}
                  onChange={e => { escolherFundo(e.target.files?.[0]); e.target.value = ''; }}
                  className="block w-full text-sm text-tinta-2 file:mr-3 file:rounded-lg file:border file:border-linha-2 file:bg-superficie file:px-3 file:py-1.5 file:text-sm file:text-tinta hover:file:border-tinta" />
              </Campo>
            )}
          </Seccao>

          <Seccao titulo="Vídeo">
            <Campo rotulo="Formato" htmlFor="criador-formato">
              <select id="criador-formato" className={inputCls} value={config.formato} disabled={aGravar}
                onChange={e => mudar('formato', e.target.value)}>
                {FORMATOS.map(f => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
              </select>
            </Campo>
            <Deslizador id="criador-duracao" rotulo="Duração" valor={config.duracao} limites={LIMITES.duracao} passo={1}
              unidade=" s" onChange={v => mudar('duracao', v)} desativado={aGravar} />
            <div>
              <p className="mb-1.5 text-xs font-medium text-cinza">Ficheiro</p>
              <Opcoes rotulo="Tipo de ficheiro" valor={config.ficheiro} desativado={aGravar} onChange={v => mudar('ficheiro', v)}
                opcoes={FICHEIROS.map(f => ({ valor: f.valor, rotulo: f.rotulo }))} />
              {config.ficheiro === 'gif' && <p className="mt-1.5 text-xs text-cinza">O GIF sai mais pequeno ({saida.largura} píxeis de largura) e sem tantas cores.</p>}
            </div>
            <Campo rotulo="Título (opcional)" htmlFor="criador-titulo" ajuda="Dá o nome ao ficheiro e ao trabalho guardado.">
              <input id="criador-titulo" className={inputCls} value={config.titulo} maxLength={LIMITES.titulo} disabled={aGravar}
                onChange={e => setConfig(c => ({ ...c, titulo: e.target.value.slice(0, LIMITES.titulo) }))}
                placeholder={nomeDoModelo ? `Vídeo de ${nomeDoModelo}` : 'Vídeo'} />
            </Campo>
          </Seccao>
        </div>
      </div>
    </Pagina>
  );
}
