'use client';

/**
 * O que se pode mudar num objeto ou na câmara do criador de vídeo: o
 * movimento (pronto, a juntar, com pontos ou com fórmulas), a posição e o
 * aspeto. `onMudar(item => novo, chave)` troca só este item.
 */

import { useState } from 'react';
import {
  CANAIS, FORMAS, LETRAS, LIMITES, MATERIAIS, MOVIMENTOS, MOVIMENTOS_CAMARA, TRANSICOES,
  canaisDe, mudarValores, normalizarMovimento, normalizarObjeto, pontoEm, pousar, valoresDosPontos,
} from '@/lib/cenaVideo';
import { MOVIMENTOS_PRONTOS, MOVIMENTOS_PRONTOS_CAMARA, comMovimentoPronto } from '@/lib/cenasProntas';
import { MAX_FORMULA, erroDaFormula } from '@/lib/formula';
import { inputCls } from '@/components/tipos/ui';
import { Abrir, BotaoSinal, Cor, Deslizador, Escolha, Fichas, Opcoes, Seccao } from './controlos';

const decimal = n => n.toLocaleString('pt-PT', { maximumFractionDigits: 2 });

/* ─── Movimento ────────────────────────────────────────────────── */

/** O movimento pronto que está posto, se ainda ninguém lhe mexeu */
function prontoAtual(item, prontos, duracao) {
  const so = ({ movimentos, pontos, formulas, clipe }) => JSON.stringify([movimentos, pontos, formulas, clipe]);
  return prontos.find(p => so(comMovimentoPronto(item, p.valor, duracao)) === so(item))?.valor ?? null;
}

function Movimento({ m, regra, duracao, onMudar, onTirar, desativado }) {
  const mudar = (campo, valor) => onMudar({ ...m, [campo]: valor });
  const nota = [
    !regra.semForca && m.forca !== 1 && `força ${decimal(m.forca)}`,
    !regra.semVelocidade && `${decimal(m.velocidade)}×`,
  ].filter(Boolean).join(' · ');
  return (
    <Abrir titulo={regra.rotulo} nota={nota}>
      <p className="text-xs text-cinza">{regra.ajuda}</p>
      {!regra.semVelocidade && (
        <Deslizador rotulo="Velocidade" unidade="×" valor={m.velocidade} uso={[0, 4]} max={LIMITES.velocidade.max} passo={0.05}
          onChange={v => mudar('velocidade', v)} desativado={desativado} />
      )}
      {!regra.semForca && (
        <Deslizador rotulo="Força" valor={m.forca} uso={[0, 4]} max={LIMITES.forca.max} passo={0.05} onChange={v => mudar('forca', v)} desativado={desativado} />
      )}
      {regra.eixos && (
        <Escolha rotulo="Como" valor={m.eixo} onChange={v => mudar('eixo', v)} desativado={desativado}
          opcoes={Object.entries(regra.eixos).map(([valor, rotulo]) => ({ valor, rotulo }))} />
      )}
      {['rodar', 'orbitar'].includes(m.tipo) && (
        <Opcoes rotulo="Sentido" valor={m.sentido} onChange={v => mudar('sentido', v)} desativado={desativado}
          opcoes={[{ valor: 1, rotulo: 'Para a direita' }, { valor: -1, rotulo: 'Para a esquerda' }]} />
      )}
      <Deslizador rotulo="Começa aos" unidade="s" valor={m.inicio} uso={[0, duracao]} passo={0.1}
        onChange={v => onMudar({ ...m, inicio: v, fim: m.fim !== null && m.fim <= v ? null : m.fim })} desativado={desativado} />
      <Deslizador rotulo={m.fim === null ? 'Acaba no fim do vídeo' : 'Acaba aos'} unidade="s" valor={m.fim ?? duracao} uso={[0, duracao]} passo={0.1}
        onChange={v => mudar('fim', v >= duracao || v <= m.inicio ? null : v)} desativado={desativado} />
      <button type="button" onClick={onTirar} disabled={desativado} className="text-xs text-ecgm-r underline">Tirar este movimento</button>
    </Abrir>
  );
}

function Formulas({ item, canais, onMudar, desativado }) {
  const [rascunho, setRascunho] = useState({}); // o que se está a escrever, mesmo com erros
  const { formulas } = item;
  const quantas = Object.keys(formulas).length;

  function escrever(canal, texto) {
    setRascunho(r => ({ ...r, [canal]: texto }));
    const limpo = texto.trim();
    if (!limpo) {
      onMudar(o => ({ ...o, formulas: Object.fromEntries(Object.entries(o.formulas).filter(([c]) => c !== canal)) }), `formula-${canal}`);
    } else if (!erroDaFormula(limpo)) {
      onMudar(o => ({ ...o, formulas: { ...o.formulas, [canal]: limpo } }), `formula-${canal}`);
    }
  }

  return (
    <Abrir titulo="Fórmulas" nota={quantas ? `${quantas} ${quantas === 1 ? 'posta' : 'postas'}` : 'qualquer caminho'} aberto={quantas > 0}>
      <p className="text-xs leading-relaxed text-cinza">
        Uma conta com o tempo: <b className="font-mono text-tinta-2">t</b> são os segundos, <b className="font-mono text-tinta-2">p</b> vai de 0 a 1 durante o vídeo
        e <b className="font-mono text-tinta-2">som</b> é a força da música. Por exemplo, <span className="font-mono text-tinta-2">3*cos(2*t)</span> em
        «{canais.x.rotulo}» anda de um lado para o outro. Também há sin, abs, sqrt, min, max, mod, smooth…
      </p>
      {Object.entries(canais).map(([canal, d]) => {
        const texto = rascunho[canal] !== undefined && (erroDaFormula(rascunho[canal]) || rascunho[canal].trim() === (formulas[canal] ?? ''))
          ? rascunho[canal] : formulas[canal] ?? '';
        const erro = texto.trim() ? erroDaFormula(texto) : null;
        return (
          <label key={canal} className="block">
            <span className="mb-1 block text-xs font-medium text-cinza">{d.rotulo} {d.vezes ? '(a multiplicar)' : d.unidade === '°' ? '(graus a somar)' : '(a somar)'}</span>
            <input className={`${inputCls} font-mono text-[13px]`} value={texto} maxLength={MAX_FORMULA} disabled={desativado} spellCheck={false}
              aria-invalid={Boolean(erro)} onChange={e => escrever(canal, e.target.value)} placeholder="—" />
            {erro && <span className="mt-1 block text-xs text-ecgm-r">{erro}</span>}
          </label>
        );
      })}
    </Abrir>
  );
}

function SeparadorMovimento({ item, duracao, instante, aTocar, clipes, onMudar, desativado }) {
  const daCamara = !('tipo' in item);
  const lista = daCamara ? MOVIMENTOS_CAMARA : MOVIMENTOS;
  const prontos = daCamara ? MOVIMENTOS_PRONTOS_CAMARA : MOVIMENTOS_PRONTOS.filter(m => !m.soModelos || clipes.length > 0);
  const { movimentos, pontos } = item;
  const mudarMovimentos = (f, chave) => onMudar(o => ({ ...o, movimentos: f(o.movimentos) }), chave);
  const indice = aTocar ? -1 : pontoEm(item, instante);

  return (
    <>
      <div>
        <p className="mb-2 text-xs font-medium text-cinza">Começar com um movimento pronto</p>
        <Fichas rotulo="Movimentos prontos" opcoes={prontos} valor={prontoAtual(item, prontos, duracao)} desativado={desativado}
          onChange={v => onMudar(o => comMovimentoPronto(o, v, duracao))} />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-cinza">Movimentos ao mesmo tempo</p>
        {movimentos.map((m, i) => (
          <Movimento key={i} m={m} regra={lista.find(r => r.tipo === m.tipo)} duracao={duracao} desativado={desativado}
            onMudar={novo => mudarMovimentos(ms => ms.map((x, j) => (j === i ? novo : x)), `movimento-${i}`)}
            onTirar={() => mudarMovimentos(ms => ms.filter((_, j) => j !== i))} />
        ))}
        {movimentos.length < LIMITES.movimentos && (
          <select aria-label="Juntar um movimento" className={inputCls} value="" disabled={desativado}
            onChange={e => mudarMovimentos(ms => [...ms, normalizarMovimento({ tipo: e.target.value }, lista)])}>
            <option value="" disabled>+ Juntar um movimento…</option>
            {lista.map(m => <option key={m.tipo} value={m.tipo}>{m.rotulo}</option>)}
          </select>
        )}
      </div>

      {clipes.length > 0 && (
        <Escolha rotulo="Animação que vem no ficheiro" valor={item.clipe} onChange={v => onMudar(o => ({ ...o, clipe: Number(v) }))} desativado={desativado}
          opcoes={[{ valor: -1, rotulo: 'Nenhuma' }, ...clipes.map((nome, valor) => ({ valor, rotulo: nome }))]} />
      )}

      {indice >= 0 && (
        <div className="rounded-lg border border-acao/40 bg-acao/5 p-3">
          <p className="mb-2 text-xs text-tinta-2">
            Estás no <b className="text-tinta">ponto {indice + 1} de {pontos.length}</b>, aos {decimal(pontos[indice].t)} s. O que mudares aqui fica neste ponto.
          </p>
          <Escolha rotulo="Como chega a este ponto" valor={pontos[indice].transicao} opcoes={TRANSICOES} desativado={desativado || indice === 0}
            onChange={v => onMudar(o => ({ ...o, pontos: o.pontos.map((p, i) => (i === indice ? { ...p, transicao: v } : p)) }))} />
        </div>
      )}

      <Formulas item={item} canais={canaisDe(item)} onMudar={onMudar} desativado={desativado} />
    </>
  );
}

/* ─── Posição ──────────────────────────────────────────────────── */

function SeparadorPosicao({ item, instante, onInstante, chao, onMudar, desativado }) {
  const canais = canaisDe(item);
  const valores = valoresDosPontos(item, canais, instante);
  const daCamara = canais !== CANAIS;

  /** Num objeto com pontos, o que se muda fica no instante em que o vídeo está */
  function mudar(canal, v) {
    const t = item.pontos.length ? onInstante() : 0;
    onMudar(o => mudarValores(o, t, { [canal]: v }), `valor-${canal}`);
  }

  return (
    <>
      {item.pontos.length > 0 && <p className="text-xs text-cinza">Há {item.pontos.length} pontos na linha do tempo: o que mudares fica no instante em que o vídeo está.</p>}
      {Object.entries(canais).map(([canal, d]) => (
        <Deslizador key={canal} rotulo={d.rotulo} unidade={d.unidade} valor={valores[canal]} uso={d.uso} min={d.min} max={d.max} passo={d.passo}
          onChange={v => mudar(canal, v)} desativado={desativado} />
      ))}
      <div className="flex flex-wrap gap-2">
        {!daCamara && chao.tipo !== 'nenhum' && (
          <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado} onClick={() => onMudar(o => pousar(o, chao.altura))}>Pousar no chão</button>
        )}
        <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado}
          onClick={() => onMudar(o => {
            const base = Object.fromEntries(Object.entries(canais).map(([c, d]) => [c, d.base]));
            return { ...o, ...base, ...(daCamara ? {} : { assente: false }), pontos: [] };
          })}>
          Repor tudo
        </button>
      </div>
    </>
  );
}

/* ─── Aspeto ───────────────────────────────────────────────────── */

function SeparadorAspeto({ item, onMudar, desativado }) {
  const { material, cor } = item.aspeto;
  const materiais = item.tipo === 'modelo' ? MATERIAIS : MATERIAIS.filter(m => m.valor !== 'original');
  const comCor = item.tipo !== 'modelo' || !['original', 'desenho'].includes(material);
  const mudarAspeto = (aspeto, chave) => onMudar(o => ({ ...o, aspeto: { ...o.aspeto, ...aspeto } }), chave);
  return (
    <>
      <Fichas rotulo="Material" opcoes={materiais} valor={material} onChange={v => mudarAspeto({ material: v })} desativado={desativado} />
      {comCor && <Cor rotulo="Cor" valor={cor} onChange={v => mudarAspeto({ cor: v }, 'cor-objeto')} desativado={desativado} />}
      {item.tipo === 'texto' && (
        <>
          <Opcoes rotulo="Letra" valor={item.letra} opcoes={LETRAS} onChange={v => onMudar(o => ({ ...o, letra: v }))} desativado={desativado} />
          <Deslizador rotulo="Grossura das letras" valor={item.grossura} uso={[0.02, 1]} max={LIMITES.grossura.max} passo={0.02}
            onChange={v => onMudar(o => ({ ...o, grossura: v }), 'grossura')} desativado={desativado} />
        </>
      )}
    </>
  );
}

/* ─── O painel ─────────────────────────────────────────────────── */

/**
 * item:       o objeto, ou a câmara
 * modelos:    [{ valor, rotulo, ids }] da biblioteca, para trocar o modelo
 * clipes:     os nomes das animações que vêm no ficheiro do modelo
 * chao:       { tipo, altura }
 * onInstante: para a pré-visualização e devolve o instante em que ficou
 */
export default function PainelItem({ item, nome, modelos, clipes = [], duracao, instante, aTocar, onInstante, chao, onMudar, onDuplicar, onTirar, desativado }) {
  const [separador, setSeparador] = useState('movimento');
  const daCamara = !('tipo' in item);
  const separadores = [{ valor: 'movimento', rotulo: 'Movimento' }, { valor: 'posicao', rotulo: 'Posição' },
    ...(daCamara ? [] : [{ valor: 'aspeto', rotulo: 'Aspeto' }])];
  const aberto = daCamara && separador === 'aspeto' ? 'movimento' : separador;

  return (
    <Seccao>
      <div className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-tinta">{nome}</h2>
        {!daCamara && (
          <>
            <BotaoSinal rotulo="Duplicar" onClick={onDuplicar} desativado={desativado}>
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1" /></svg>
            </BotaoSinal>
            <BotaoSinal rotulo="Tirar da cena" onClick={onTirar} desativado={desativado}>
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M3 4.5h10M6.5 4.5v-1a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v1M4.5 4.5l.6 8a1 1 0 0 0 1 1h3.8a1 1 0 0 0 1-1l.6-8" /></svg>
            </BotaoSinal>
          </>
        )}
      </div>

      {item.tipo === 'modelo' && (
        <select aria-label="Modelo 3D" className={inputCls} disabled={desativado || !modelos.length}
          value={item.fonte?.origem === 'biblioteca' ? modelos.find(m => m.ids.includes(item.fonte.id))?.valor : ''}
          onChange={e => {
            const id = Number(e.target.value);
            onMudar(o => ({ ...o, clipe: -1, fonte: { origem: 'biblioteca', id }, nome: modelos.find(m => m.valor === id)?.rotulo ?? '' }));
          }}>
          {item.fonte?.origem !== 'biblioteca' && <option value="">{item.nome || 'Escolhe um modelo'}</option>}
          {modelos.map(m => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
        </select>
      )}
      {item.tipo === 'texto' && (
        <input aria-label="Texto" className={inputCls} value={item.texto} maxLength={LIMITES.texto} disabled={desativado}
          onChange={e => onMudar(o => ({ ...o, texto: e.target.value }), 'texto')} onBlur={() => onMudar(o => (o.texto.trim() ? o : { ...o, texto: 'Texto' }))} />
      )}
      {item.tipo === 'forma' && (
        <Fichas rotulo="Forma" opcoes={FORMAS} valor={item.forma} onChange={v => onMudar(o => normalizarObjeto({ forma: v }, o))} desativado={desativado} />
      )}

      <Opcoes rotulo="O que queres mudar" valor={aberto} opcoes={separadores} onChange={setSeparador} />
      {aberto === 'movimento' && (
        <SeparadorMovimento item={item} duracao={duracao} instante={instante} aTocar={aTocar} clipes={clipes} onMudar={onMudar} desativado={desativado} />
      )}
      {aberto === 'posicao' && <SeparadorPosicao item={item} instante={instante} onInstante={onInstante} chao={chao} onMudar={onMudar} desativado={desativado} />}
      {aberto === 'aspeto' && <SeparadorAspeto item={item} onMudar={onMudar} desativado={desativado} />}
    </Seccao>
  );
}
