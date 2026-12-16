'use client';

/**
 * A linha do tempo do criador de vídeo: uma linha para a câmara e uma para
 * cada objeto. A barra mostra quando o objeto se vê; os losangos são os
 * pontos (onde ele está nesse instante). Carregar na régua leva o vídeo para
 * esse instante; os losangos e as pontas da barra arrastam-se.
 */

import { useEffect, useRef } from 'react';
import { itemDaCena, marcarPonto, moverPonto, mudarItem, mudarPontosDoEstudio, pontoEm, pontosDoEstudio, tirarPonto } from '@/lib/cenaVideo';
import { indiceNoInstante, marcarPonto as marcarNoEstudio, moverInstante } from '@/lib/estudios/movimento';
import { BotaoSinal } from './controlos';

const PASSO = 0.05; // segundos: ao arrastar, os instantes ficam certos
const acertar = t => Math.round(t / PASSO) * PASSO;
const segundos = t => `${t.toFixed(1).replace('.', ',')} s`;

/** Marcas da régua, de 1 em 1 segundo ou mais espaçadas nos vídeos compridos */
function marcas(duracao) {
  const cada = [1, 2, 5, 10].find(n => duracao / n <= 12) ?? 10;
  return Array.from({ length: Math.floor(duracao / cada) + 1 }, (_, i) => i * cada);
}

/** Uma linha: o nome, a barra (quando se vê) e os pontos */
function Linha({ id, nome, item: o, trilho, escolhido, noPonto, duracao, arrastar, onSelecionar, onIr, onMudar }) {
  const entra = o.entra ?? 0;
  const sai = Math.min(o.sai ?? duracao, duracao);
  const daCamara = id === 'camara';
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2">
      <button type="button" onClick={() => onSelecionar(id)} title={nome}
        className={`my-px truncate rounded px-1.5 text-left text-xs leading-6 transition
          ${escolhido ? 'bg-acao/15 font-medium text-acao' : 'text-tinta-2 hover:bg-mosaico'}`}>
        {nome}
      </button>
      <div className="relative my-px h-6 rounded bg-papel" onPointerDown={e => { onSelecionar(id); arrastar(e, t => onIr(acertar(t))); }}>
        <div className={`absolute inset-y-1 rounded ${escolhido ? 'bg-acao/35' : 'bg-mosaico-2'}`}
          style={{ left: `${(Math.min(entra, duracao) / duracao) * 100}%`, right: `${100 - (sai / duracao) * 100}%` }}>
          {!trilho && !daCamara && escolhido && ['entra', 'sai'].map(lado => (
            <span key={lado} title={lado === 'entra' ? 'Arrasta para mudar quando aparece' : 'Arrasta para mudar quando desaparece'}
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
          <button key={i} type="button" aria-label={`Ponto de ${nome} aos ${segundos(p.t)}`} title={`${segundos(p.t)} · arrasta para mudar o instante`}
            className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-ew-resize touch-none border border-superficie
              ${i === noPonto ? 'bg-ecgm-r' : 'bg-acao'}`}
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
  cena, nomes, selecao, onSelecionar, relogio, aTocar, onTocar, instante, onIr, onMudar, desativado,
}) {
  const { duracao } = cena;
  const regua = useRef(null);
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
  }, [relogio]);

  /** Segue o rato até o largar; `aoMexer` recebe o instante debaixo dele, e se o rato já andou desde que carregou */
  function arrastar(e, aoMexer) {
    if (desativado || e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);
    const caixa = regua.current.getBoundingClientRect();
    const inicio = e.clientX;
    let andou = false;
    const mexer = ev => {
      andou ||= Math.abs(ev.clientX - inicio) > 3;
      aoMexer(Math.min(duracao, Math.max(0, ((ev.clientX - caixa.left) / caixa.width) * duracao)), andou);
    };
    const largar = () => {
      alvo.removeEventListener('pointermove', mexer);
      alvo.removeEventListener('pointerup', largar);
      alvo.removeEventListener('pointercancel', largar);
    };
    alvo.addEventListener('pointermove', mexer);
    alvo.addEventListener('pointerup', largar);
    alvo.addEventListener('pointercancel', largar);
    mexer(e.nativeEvent);
  }

  const item = itemDaCena(cena, selecao);
  const indice = cena.estudio ? indiceNoInstante(pontosDoEstudio(cena, selecao), instante / duracao) : item ? pontoEm(item, instante) : -1;
  const linhas = [{ id: 'camara', nome: 'Câmara', item: cena.camara }, ...cena.objetos.map(o => ({ id: o.id, nome: nomes[o.id], item: o }))];

  return (
    <div className="select-none rounded-xl border border-linha bg-superficie p-3">
      <div className="flex flex-wrap items-center gap-2">
        <BotaoSinal rotulo={aTocar ? 'Parar (barra de espaço)' : 'Ver (barra de espaço)'} onClick={() => onTocar(!aTocar)} desativado={desativado}
          className="bg-acao text-white hover:bg-acao-escuro hover:text-white">
          <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden>
            {aTocar ? <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" /> : <path d="M3.5 1.8v12.4L14 8z" />}
          </svg>
        </BotaoSinal>
        <span className="text-xs tabular-nums text-tinta-2">
          <span ref={mostrador} className="inline-block min-w-11 font-medium text-tinta">0,0 s</span> de {segundos(duracao)}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {indice >= 0 && !aTocar && (
            <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado}
              onClick={() => onMudar(c => c.estudio
                ? mudarPontosDoEstudio(c, selecao, pontos => pontos.filter((_, i) => i !== indice))
                : mudarItem(c, selecao, o => tirarPonto(o, indice)))}>
              Tirar ponto
            </button>
          )}
          <button type="button" className="botao h-8 px-3 text-xs disabled:opacity-50" disabled={desativado || !item || (indice >= 0 && !aTocar)}
            title="Guarda o sítio onde o objeto escolhido está neste instante. Depois muda o instante, mexe nele, e ele passa de um ponto ao outro."
            onClick={() => {
              const t = relogio.current.t;
              onIr(t);
              onMudar(c => c.estudio
                ? mudarPontosDoEstudio(c, selecao, (pontos, tipo) => marcarNoEstudio(tipo, pontos, t / duracao))
                : mudarItem(c, selecao, o => marcarPonto(o, t)));
            }}>
            <span aria-hidden className="size-2 rotate-45 bg-acao" /> Marcar ponto
          </button>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2">
        <span />
        <div ref={regua} role="slider" tabIndex={0} aria-label="Instante do vídeo" aria-valuemin={0} aria-valuemax={duracao} aria-valuenow={instante}
          aria-valuetext={segundos(instante)}
          className="relative h-5 cursor-ew-resize touch-none text-[10px] text-cinza focus-visible:outline-2 focus-visible:outline-acao"
          onPointerDown={e => arrastar(e, t => onIr(acertar(t)))}
          onKeyDown={e => {
            const passo = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key];
            if (passo) { e.preventDefault(); onIr(Math.min(duracao, Math.max(0, relogio.current.t + passo))); }
          }}>
          {marcas(duracao).map(t => (
            <span key={t} className="absolute top-0 border-l border-linha-2 pl-1 leading-4" style={{ left: `${(t / duracao) * 100}%` }}>{t}</span>
          ))}
        </div>

        <div className="col-span-2 max-h-40 overflow-y-auto overflow-x-hidden">
          <div className="relative">
            {linhas.map(l => (
              <Linha key={l.id} {...l} escolhido={l.id === selecao} noPonto={l.id === selecao && !aTocar ? indice : -1} duracao={duracao}
                trilho={cena.estudio ? pontosDoEstudio(cena, l.id) : null}
                arrastar={arrastar} onSelecionar={onSelecionar} onIr={onIr} onMudar={onMudar} />
            ))}
            {/* O cursor, por cima das linhas todas */}
            <div className="pointer-events-none absolute inset-y-0 left-28 right-0">
              <div ref={cursor} className="absolute inset-y-0 w-px bg-ecgm-r" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
