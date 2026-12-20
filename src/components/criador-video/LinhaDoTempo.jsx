'use client';

/**
 * A linha do tempo do criador de vídeo: uma linha para a câmara e uma para
 * cada objeto. A barra mostra quando o objeto se vê; os losangos são os
 * pontos (onde ele está nesse instante). Carregar na régua leva o vídeo para
 * esse instante; os losangos e as pontas da barra arrastam-se.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  LIMITES, ajustarFaixaDoItem, intervaloDoMovimento, itemDaCena, marcarPontoNaCena, moverPonto,
  mudarItem, mudarPontosDoEstudio, pontoEm, pontosDoEstudio, redimensionarFaixaDoEstudio, redimensionarMovimento, tirarPonto,
} from '@/lib/cenaVideo';
import { intervaloDosPontos } from '@/lib/intervaloAnimacao';
import { campoIntervaloDoEstudio, indiceNoInstante, moverInstante } from '@/lib/estudios/movimento';
import { BotaoSinal } from './controlos';
import { useOpcoes } from './textos';

const PASSO = 0.05; // segundos: ao arrastar, os instantes ficam certos
const acertar = t => Math.round(t / PASSO) * PASSO;
const GRELHA = 'grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2';
const esticar = e => e.ctrlKey || e.metaKey;

/** Um instante escrito no idioma do site: 1,5 s ou 1.5 s */
function useSegundos() {
  const locale = useLocale(); // pt-PT ou en-GB
  return useMemo(() => {
    const formato = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    return t => `${formato.format(t)} s`;
  }, [locale]);
}

function Faixa({ nome, inicio, fim, duracao, arrastar, onMudar, desativado, segueMusica = false }) {
  const texto = useTranslations('criador.linha');
  const segundos = useSegundos();
  const inicioPercentagem = 100 * inicio / duracao;
  const fimPercentagem = 100 * fim / duracao;
  return (
    <div className={GRELHA}>
      <span className="truncate pl-1.5 text-[11px] leading-6 text-cinza" title={nome}>{nome}</span>
      <div data-regua className="relative my-px h-6 rounded bg-papel">
        <div className="absolute inset-y-1.5 rounded-sm border border-acao/45 bg-acao/20"
          style={{ left: `${inicioPercentagem}%`, right: `${100 - fimPercentagem}%` }} />
        {['inicio', 'fim'].map(lado => {
          const t = lado === 'inicio' ? inicio : fim;
          const rotulo = texto(lado === 'inicio' ? 'inicioDe' : 'fimDe', { nome });
          const esquerda = lado === 'inicio'
            ? `clamp(0px, calc(${inicioPercentagem}% - 0.625rem), calc(100% - 2.5rem))`
            : `clamp(1.25rem, max(calc(${fimPercentagem}% - 0.625rem), calc(${inicioPercentagem}% + 0.625rem)), calc(100% - 1.25rem))`;
          return (
            <button key={lado} type="button" aria-label={`${rotulo}, ${segundos(t)}`}
              title={`${rotulo} · ${segundos(t)}${segueMusica ? '' : ` · ${texto('ctrlPoses')}`}`}
              disabled={desativado}
              className="absolute inset-y-0 z-10 grid w-5 cursor-ew-resize touch-none place-items-center rounded focus-visible:outline-2 focus-visible:outline-acao disabled:cursor-default"
              style={{ left: esquerda }}
              onPointerDown={e => arrastar(e, (segundo, andou, evento) => {
                if (andou) onMudar(lado, acertar(segundo), esticar(evento));
              }, t)}
              onKeyDown={e => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                e.preventDefault();
                const destinos = { ArrowLeft: t - 0.1, ArrowRight: t + 0.1, Home: 0, End: duracao };
                onMudar(lado, acertar(Math.max(0, Math.min(duracao, destinos[e.key]))), esticar(e));
              }}>
              <span aria-hidden className="h-4 w-1.5 rounded-sm bg-acao shadow-sm" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Marcas da régua, de 1 em 1 segundo ou mais espaçadas nos vídeos compridos */
function marcas(duracao) {
  const cada = [1, 2, 5, 10].find(n => duracao / n <= 12) ?? 10;
  return Array.from({ length: Math.floor(duracao / cada) + 1 }, (_, i) => i * cada);
}

/** Uma linha: o nome, a barra (quando se vê) e os pontos */
function Linha({ id, nome, item: o, trilho, intervalo, escolhido, noPonto, duracao, arrastar, onSelecionar, onIr, onMudar }) {
  const entra = o.entra ?? 0;
  const sai = Math.min(o.sai ?? duracao, duracao);
  const daCamara = id === 'camara';
  const texto = useTranslations('criador.linha');
  const segundos = useSegundos();
  return (
    <div className={GRELHA}>
      <button type="button" onClick={() => onSelecionar(id)} title={nome}
        className={`my-px truncate rounded px-1.5 text-left text-xs leading-6 transition
          ${escolhido ? 'bg-acao/15 font-medium text-acao' : 'text-tinta-2 hover:bg-mosaico'}`}>
        {nome}
      </button>
      <div data-regua className="relative my-px h-6 rounded bg-papel" onPointerDown={e => { onSelecionar(id); arrastar(e, t => onIr(acertar(t))); }}>
        <div className={`absolute inset-y-1 rounded ${escolhido ? 'bg-acao/35' : 'bg-mosaico-2'}`}
          style={{ left: `${(Math.min(entra, duracao) / duracao) * 100}%`, right: `${100 - (sai / duracao) * 100}%` }}>
          {!trilho && !daCamara && escolhido && ['entra', 'sai'].map(lado => (
            <span key={lado} title={texto(lado === 'entra' ? 'quandoAparece' : 'quandoDesaparece')}
              className={`absolute inset-y-0 w-2 cursor-ew-resize touch-none rounded bg-acao/70 ${lado === 'entra' ? 'left-0' : 'right-0'}`}
              onPointerDown={e => arrastar(e, t => {
                const v = acertar(t);
                onMudar(c => mudarItem(c, id, x => (lado === 'entra'
                  ? { ...x, entra: Math.max(0, Math.min(v, (x.sai ?? duracao) - 0.1)) }
                  : { ...x, sai: v >= duracao - 0.01 ? null : Math.max(v, x.entra + 0.1) })), `${lado}-${id}`);
              })} />
          ))}
        </div>
        {(trilho ? trilho.map(p => ({ t: p.t * duracao })) : o.pontos).map((p, i) => p.t <= duracao && (
          <button key={i} type="button" aria-label={texto('ponto', { nome, instante: segundos(p.t) })} title={texto('pontoTitulo', { instante: segundos(p.t) })}
            className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-ew-resize touch-none border border-superficie
              ${i === noPonto ? 'bg-ecgm-r' : 'bg-acao'} ${intervalo && (p.t < intervalo.inicio || p.t > intervalo.fim) ? 'opacity-40' : ''}`}
            style={{ left: `${(p.t / duracao) * 100}%` }}
            onClick={() => { onSelecionar(id); onIr(p.t); }}
            onPointerDown={e => {
              onSelecionar(id);
              arrastar(e, (t, andou) => {
                if (!andou) return; // carregar sem arrastar só leva o vídeo para lá (onClick)
                if (trilho) {
                  const pontos = moverInstante(trilho, i, acertar(t) / duracao);
                  onMudar(c => mudarPontosDoEstudio(c, id, () => pontos), `estudio-ponto-${id}-${i}`);
                  onIr(pontos[i].t * duracao);
                  return;
                }
                const novo = moverPonto(o, i, acertar(t), duracao).pontos[i].t;
                onMudar(c => mudarItem(c, id, x => moverPonto(x, i, novo, duracao)), `ponto-${id}-${i}`);
                onIr(novo);
              });
            }} />
        ))}
      </div>
    </div>
  );
}

export default function LinhaDoTempo({
  cena, objetos, nomes, selecao, onSelecionar, relogio, aTocar, onTocar, instante, onIr, onMudar, onDuracao, desativado,
}) {
  const texto = useTranslations('criador.linha');
  const opcoes = useOpcoes();
  const segundos = useSegundos();
  const { duracao } = cena;
  const cursor = useRef(null);
  const mostrador = useRef(null);

  // O cursor anda fora do React: muda em todas as imagens
  useEffect(() => {
    const r = relogio.current;
    const mostrar = t => {
      if (cursor.current) cursor.current.style.left = `${Math.min(100, (t / r.duracao) * 100)}%`;
      if (mostrador.current) mostrador.current.textContent = segundos(t);
    };
    mostrar(r.t);
    r.ouvintes.add(mostrar);
    return () => { r.ouvintes.delete(mostrar); };
  }, [relogio, segundos]);

  /** Segue o rato até o largar; `aoMexer` recebe o instante debaixo dele, e se o rato já andou desde que carregou */
  function arrastar(e, aoMexer, valorInicial) {
    if (desativado || e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);
    const caixa = alvo.closest('[data-regua]').getBoundingClientRect();
    const inicio = e.clientX;
    let andou = false;
    const mexer = ev => {
      andou ||= Math.abs(ev.clientX - inicio) > 3;
      const segundo = valorInicial === undefined
        ? (ev.clientX - caixa.left) / caixa.width * duracao
        : valorInicial + (ev.clientX - inicio) / caixa.width * duracao;
      aoMexer(Math.min(duracao, Math.max(0, segundo)), andou, ev);
    };
    const largar = () => {
      alvo.removeEventListener('pointermove', mexer);
      alvo.removeEventListener('pointerup', largar);
      alvo.removeEventListener('pointercancel', largar);
      alvo.removeEventListener('lostpointercapture', largar);
    };
    alvo.addEventListener('pointermove', mexer);
    alvo.addEventListener('pointerup', largar);
    alvo.addEventListener('pointercancel', largar);
    alvo.addEventListener('lostpointercapture', largar);
    mexer(e.nativeEvent);
  }

  const item = itemDaCena(cena, selecao);
  const trilho = cena.estudio ? pontosDoEstudio(cena, selecao) : null;
  const intervaloEstudio = id => {
    const tipo = id === 'camara' ? 'camara' : 'objeto';
    const intervalo = cena.estudio?.estilo?.animacao?.[campoIntervaloDoEstudio(tipo)];
    return intervalo && { inicio: intervalo.inicio * duracao, fim: intervalo.fim * duracao };
  };
  const pontosEmSegundos = trilho?.map(p => ({ t: p.t * duracao }));
  const indice = trilho ? indiceNoInstante(trilho, instante / duracao) : item ? pontoEm(item, instante) : -1;
  const linhas = [{ id: 'camara', nome: texto('camara'), item: cena.camara }, ...objetos.map(o => ({ id: o.id, nome: nomes[o.id], item: o }))];
  const efeitos = cena.estudio ? [] : item?.movimentos ?? [];
  const pontosLivres = cena.estudio ? [] : item?.pontos ?? [];
  const podeEsticarPontos = pontosLivres.length >= 2 && pontosLivres[0].t < duracao;
  const grupo = selecao === 'camara' ? 'movimentosCamara' : 'movimentos';

  return (
    <div className="select-none rounded-xl border border-linha bg-superficie p-3">
      <div className="flex flex-wrap items-center gap-2">
        <BotaoSinal rotulo={aTocar ? texto('parar') : texto('ver')} onClick={() => onTocar(!aTocar)} desativado={desativado}
          className="bg-acao text-white hover:bg-acao-escuro hover:text-white">
          <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden>
            {aTocar ? <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" /> : <path d="M3.5 1.8v12.4L14 8z" />}
          </svg>
        </BotaoSinal>
        <span ref={mostrador} className="inline-block min-w-11 text-xs font-medium tabular-nums text-tinta">{segundos(0)}</span>
        <label className="flex items-center gap-1 text-xs text-tinta-2">
          <span>{texto('video')}</span>
          <input key={duracao} aria-label={texto('duracao')} type="number" defaultValue={duracao}
            min={LIMITES.duracao.min} max={LIMITES.duracao.max} step={0.1} disabled={desativado}
            className="h-8 w-16 rounded-lg border border-linha-2 bg-papel px-1.5 text-right tabular-nums"
            onBlur={e => {
              const campo = e.currentTarget;
              if (Number.isFinite(campo.valueAsNumber)) onDuracao(campo.valueAsNumber);
              campo.value = String(duracao);
            }}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          <span>s</span>
        </label>
        <div className="ml-auto flex items-center gap-2">
          {indice >= 0 && !aTocar && (
            <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado}
              onClick={() => onMudar(c => c.estudio
                ? mudarPontosDoEstudio(c, selecao, pontos => pontos.filter((_, i) => i !== indice))
                : mudarItem(c, selecao, o => tirarPonto(o, indice)))}>
              {texto('tirarPonto')}
            </button>
          )}
          <button type="button" className="botao h-8 px-3 text-xs disabled:opacity-50" disabled={desativado || !item || (indice >= 0 && !aTocar)}
            title={texto('marcarAjuda')}
            onClick={() => {
              const t = relogio.current.t;
              onIr(t);
              onMudar(c => marcarPontoNaCena(c, selecao, t));
            }}>
            <span aria-hidden className="size-2 rotate-45 bg-acao" /> {texto('marcar')}
          </button>
        </div>
      </div>

      <div className="mt-2 max-h-45 overflow-y-auto overscroll-contain px-1">
        <div className={GRELHA}>
          <span />
          <div data-regua role="slider" tabIndex={0} aria-label={texto('instante')} aria-valuemin={0} aria-valuemax={duracao} aria-valuenow={Math.min(instante, duracao)}
            aria-valuetext={segundos(instante)}
            className="relative h-5 cursor-ew-resize touch-none text-[10px] text-cinza focus-visible:outline-2 focus-visible:outline-acao"
            onPointerDown={e => arrastar(e, t => onIr(acertar(t)))}
            onKeyDown={e => {
              const passo = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key];
              if (passo) { e.preventDefault(); onIr(Math.min(duracao, Math.max(0, relogio.current.t + passo))); }
            }}>
            {marcas(duracao).map(t => (
              <span key={t} className="absolute top-0 border-l border-linha-2 pl-1 leading-4"
                style={t === duracao ? { right: 0 } : { left: `${(t / duracao) * 100}%` }}>{t}</span>
            ))}
          </div>
        </div>
          <div className="relative">
            {linhas.map(l => (
              <Linha key={l.id} {...l} escolhido={l.id === selecao} noPonto={l.id === selecao && !aTocar ? indice : -1} duracao={duracao}
                trilho={cena.estudio ? pontosDoEstudio(cena, l.id) : null}
                intervalo={cena.estudio ? intervaloEstudio(l.id) : l.item.intervaloPontos}
                arrastar={arrastar} onSelecionar={onSelecionar} onIr={onIr} onMudar={onMudar} />
            ))}
            {trilho?.length >= 2 && (
              <Faixa nome={texto(selecao === 'camara' ? 'movimentoCamara' : 'movimentoObjeto')}
                {...intervaloDosPontos(pontosEmSegundos, intervaloEstudio(selecao), duracao)} duracao={duracao}
                arrastar={arrastar} desativado={desativado}
                onMudar={(lado, t, comCtrl) => onMudar(c => redimensionarFaixaDoEstudio(c, cena, selecao, lado, t, PASSO, comCtrl),
                  `intervalo-${selecao}-${lado}`)} />
            )}
            {podeEsticarPontos && (
              <Faixa nome={texto(selecao === 'camara' ? 'pontosCamara' : 'pontosObjeto')}
                {...intervaloDosPontos(pontosLivres, item.intervaloPontos, duracao)} duracao={duracao}
                arrastar={arrastar} desativado={desativado}
                onMudar={(lado, t, comCtrl) => onMudar(c => mudarItem(c, selecao, o =>
                  ajustarFaixaDoItem(o, item, lado, t, PASSO, duracao, comCtrl)), `intervalo-${selecao}-${lado}`)} />
            )}
            {efeitos.map((m, i) => (
              <Faixa key={i} nome={opcoes.nome(grupo, m.tipo)}
                {...intervaloDoMovimento(m, duracao)} duracao={duracao} arrastar={arrastar} desativado={desativado} segueMusica={m.tipo === 'musica'}
                onMudar={(lado, t, comCtrl) => onMudar(c => mudarItem(c, selecao, o => ({
                  ...o, movimentos: o.movimentos.map((mov, j) => j === i
                    ? redimensionarMovimento(m, lado, t, cena, selecao === 'camara', comCtrl) : mov),
                })), `efeito-${selecao}-${i}-${lado}`)} />
            ))}
            {/* O cursor, por cima das linhas todas */}
            <div className="pointer-events-none absolute inset-y-0 left-28 right-0">
              <div ref={cursor} className="absolute inset-y-0 w-px bg-ecgm-r" />
            </div>
          </div>
      </div>
      {(trilho?.length >= 2 || podeEsticarPontos || efeitos.length > 0) && (
        <p className="mt-1 px-1 text-[11px] text-cinza">{texto('pontasAjuda')}</p>
      )}
    </div>
  );
}
