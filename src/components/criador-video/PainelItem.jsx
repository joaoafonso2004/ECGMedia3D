'use client';

/**
 * O que se pode mudar num objeto ou na câmara do criador de vídeo: o
 * movimento (pronto, a juntar ou com pontos), a posição e o
 * aspeto. `onMudar(item => novo, chave)` troca só este item.
 */

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  CANAIS, FORMAS, LETRAS, LIMITES, MATERIAIS, MOVIMENTOS, MOVIMENTOS_CAMARA, TRANSICOES, VELOCIDADE_MAX_ESTICADA,
  canaisDe, intervaloDoMovimento, mudarLimiteDoMovimento, mudarValores, normalizarMovimento, normalizarObjeto, pontoEm, pousar, valoresDosPontos,
} from '@/lib/cenaVideo';
import { MOVIMENTOS_PRONTOS, MOVIMENTOS_PRONTOS_CAMARA, comMovimentoPronto } from '@/lib/cenasProntas';
import { inputCls } from '@/components/tipos/ui';
import { Abrir, BotaoSinal, Cor, Deslizador, Escolha, Fichas, Opcoes, Seccao } from './controlos';
import { useOpcoes } from './textos';

/** 1,25 em português e 1.25 em inglês */
function useDecimal() {
  const formato = useFormatter();
  return n => formato.number(n, { maximumFractionDigits: 2 });
}

/* ─── Movimento ────────────────────────────────────────────────── */

/** O movimento pronto que está posto, se ainda ninguém lhe mexeu */
function prontoAtual(item, prontos, duracao) {
  const so = ({ movimentos, pontos, formulas, clipe }) => JSON.stringify([movimentos, pontos, formulas, clipe]);
  return prontos.find(p => so(comMovimentoPronto(item, p.valor, duracao)) === so(item))?.valor ?? null;
}

function Movimento({ m, regra, grupo, duracao, onMudar, onTirar, desativado }) {
  const t = useTranslations('criador.item');
  const opcoes = useOpcoes();
  const decimal = useDecimal();
  const mudar = (campo, valor) => onMudar({ ...m, [campo]: valor });
  const { inicio, fim } = intervaloDoMovimento(m, duracao);
  const nota = [
    `${decimal(inicio)}–${decimal(fim)} s`,
    !regra.semForca && m.forca !== 1 && t('forcaNota', { forca: decimal(m.forca) }),
    !regra.semVelocidade && `${decimal(m.velocidade)}×`,
  ].filter(Boolean).join(' · ');
  return (
    <Abrir titulo={opcoes.nome(grupo, m.tipo)} nota={nota}>
      <p className="text-xs text-cinza">{opcoes.ajuda(grupo, m.tipo)}</p>
      {!regra.semVelocidade && (
        <Deslizador rotulo={t('velocidade')} unidade="×" valor={m.velocidade} uso={[0, 4]} max={m.esticado ? VELOCIDADE_MAX_ESTICADA : LIMITES.velocidade.max} passo={0.05}
          onChange={v => mudar('velocidade', v)} desativado={desativado} />
      )}
      {!regra.semForca && (
        <Deslizador rotulo={t('forca')} valor={m.forca} uso={[0, 4]} max={LIMITES.forca.max} passo={0.05} onChange={v => mudar('forca', v)} desativado={desativado} />
      )}
      {regra.eixos && (
        <Escolha rotulo={t('como')} valor={m.eixo} onChange={v => mudar('eixo', v)} desativado={desativado}
          opcoes={Object.keys(regra.eixos).map(valor => ({ valor, rotulo: opcoes.eixo(m.tipo, valor) }))} />
      )}
      {['rodar', 'orbitar'].includes(m.tipo) && (
        <Opcoes rotulo={t('sentido')} valor={m.sentido} onChange={v => mudar('sentido', v)} desativado={desativado}
          opcoes={[{ valor: 1, rotulo: t('direita') }, { valor: -1, rotulo: t('esquerda') }]} />
      )}
      <Deslizador rotulo={t('inicio')} unidade="s" valor={inicio} uso={[0, duracao]} passo={0.05}
        onChange={v => onMudar(mudarLimiteDoMovimento(m, 'inicio', v, duracao))} desativado={desativado} />
      <Deslizador rotulo={t('fim')} unidade="s" valor={fim} uso={[0, duracao]} passo={0.05}
        onChange={v => onMudar(mudarLimiteDoMovimento(m, 'fim', v, duracao))} desativado={desativado} />
      <button type="button" onClick={onTirar} disabled={desativado} className="text-xs text-ecgm-r underline">{t('tirarMovimento')}</button>
    </Abrir>
  );
}

function SeparadorMovimento({ item, duracao, instante, aTocar, clipes, onMudar, desativado }) {
  const t = useTranslations('criador.item');
  const opcoes = useOpcoes();
  const decimal = useDecimal();
  const daCamara = !('tipo' in item);
  const lista = daCamara ? MOVIMENTOS_CAMARA : MOVIMENTOS;
  const grupo = daCamara ? 'movimentosCamara' : 'movimentos';
  const prontos = opcoes.lista(daCamara ? 'prontosCamara' : 'prontos',
    daCamara ? MOVIMENTOS_PRONTOS_CAMARA : MOVIMENTOS_PRONTOS.filter(m => !m.soModelos || clipes.length > 0));
  const { movimentos, pontos } = item;
  const mudarMovimentos = (f, chave) => onMudar(o => ({ ...o, movimentos: f(o.movimentos) }), chave);
  const indice = aTocar ? -1 : pontoEm(item, instante);

  return (
    <>
      <div>
        <p className="mb-2 text-xs font-medium text-cinza">{t('comecarPronto')}</p>
        <Fichas rotulo={t('prontos')} opcoes={prontos} valor={prontoAtual(item, prontos, duracao)} desativado={desativado}
          onChange={v => onMudar(o => comMovimentoPronto(o, v, duracao))} />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-cinza">{t('aoMesmoTempo')}</p>
        {movimentos.map((m, i) => (
          <Movimento key={i} m={m} regra={lista.find(r => r.tipo === m.tipo)} grupo={grupo} duracao={duracao} desativado={desativado}
            onMudar={novo => mudarMovimentos(ms => ms.map((x, j) => (j === i ? novo : x)), `movimento-${i}`)}
            onTirar={() => mudarMovimentos(ms => ms.filter((_, j) => j !== i))} />
        ))}
        {movimentos.length < LIMITES.movimentos && (
          <select aria-label={t('juntar')} className={inputCls} value="" disabled={desativado}
            onChange={e => mudarMovimentos(ms => [...ms, normalizarMovimento({ tipo: e.target.value }, lista)])}>
            <option value="" disabled>{t('juntarOpcao')}</option>
            {lista.map(m => <option key={m.tipo} value={m.tipo}>{opcoes.nome(grupo, m.tipo)}</option>)}
          </select>
        )}
      </div>

      {clipes.length > 0 && (
        <Escolha rotulo={t('animacaoFicheiro')} valor={item.clipe} onChange={v => onMudar(o => ({ ...o, clipe: Number(v) }))} desativado={desativado}
          opcoes={[{ valor: -1, rotulo: t('nenhuma') }, ...clipes.map((nome, valor) => ({ valor, rotulo: nome || t('animacao', { n: valor + 1 }) }))]} />
      )}

      {indice >= 0 && (
        <div className="rounded-lg border border-acao/40 bg-acao/5 p-3">
          <p className="mb-2 text-xs text-tinta-2">
            {t.rich('noPonto', { n: indice + 1, total: pontos.length, t: decimal(pontos[indice].t), b: partes => <b className="text-tinta">{partes}</b> })}
          </p>
          <Escolha rotulo={t('comoChega')} valor={pontos[indice].transicao} opcoes={opcoes.lista('transicoes', TRANSICOES)} desativado={desativado || indice === 0}
            onChange={v => onMudar(o => ({ ...o, pontos: o.pontos.map((p, i) => (i === indice ? { ...p, transicao: v } : p)) }))} />
        </div>
      )}

    </>
  );
}

/* ─── Posição ──────────────────────────────────────────────────── */

function SeparadorPosicao({ item, instante, onInstante, chao, onMudar, desativado }) {
  const t = useTranslations('criador.item');
  const opcoes = useOpcoes();
  const canais = canaisDe(item);
  const valores = valoresDosPontos(item, canais, instante);
  const daCamara = canais !== CANAIS;

  /** Num objeto com pontos, o que se muda fica no instante em que o vídeo está */
  function mudar(canal, v) {
    const agora = item.pontos.length ? onInstante() : 0;
    onMudar(o => mudarValores(o, agora, { [canal]: v }), `valor-${canal}`);
  }

  return (
    <>
      {item.pontos.length > 0 && <p className="text-xs text-cinza">{t('haPontos', { n: item.pontos.length })}</p>}
      {Object.entries(canais).map(([canal, d]) => (
        <Deslizador key={canal} rotulo={opcoes.nome(daCamara ? 'canaisCamara' : 'canais', canal)} unidade={d.unidade} valor={valores[canal]} uso={d.uso} min={d.min} max={d.max} passo={d.passo}
          onChange={v => mudar(canal, v)} desativado={desativado} />
      ))}
      <div className="flex flex-wrap gap-2">
        {!daCamara && chao.tipo !== 'nenhum' && (
          <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado} onClick={() => onMudar(o => pousar(o, chao.altura))}>{t('pousar')}</button>
        )}
        <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado}
          onClick={() => onMudar(o => {
            const base = Object.fromEntries(Object.entries(canais).map(([c, d]) => [c, d.base]));
            return { ...o, ...base, ...(daCamara ? {} : { assente: false }), pontos: [], intervaloPontos: undefined };
          })}>
          {t('reporTudo')}
        </button>
      </div>
    </>
  );
}

/* ─── Aspeto ───────────────────────────────────────────────────── */

function SeparadorAspeto({ item, onMudar, desativado }) {
  const t = useTranslations('criador.item');
  const opcoes = useOpcoes();
  const { material, cor } = item.aspeto;
  const materiais = opcoes.lista('materiais', item.tipo === 'modelo' ? MATERIAIS : MATERIAIS.filter(m => m.valor !== 'original'));
  const comCor = item.tipo !== 'modelo' || !['original', 'desenho'].includes(material);
  const mudarAspeto = (aspeto, chave) => onMudar(o => ({ ...o, aspeto: { ...o.aspeto, ...aspeto } }), chave);
  return (
    <>
      <Fichas rotulo={t('material')} opcoes={materiais} valor={material} onChange={v => mudarAspeto({ material: v })} desativado={desativado} />
      {comCor && <Cor rotulo={t('cor')} valor={cor} onChange={v => mudarAspeto({ cor: v }, 'cor-objeto')} desativado={desativado} />}
      {item.tipo === 'texto' && (
        <>
          <Opcoes rotulo={t('letra')} valor={item.letra} opcoes={opcoes.lista('letras', LETRAS)} onChange={v => onMudar(o => ({ ...o, letra: v }))} desativado={desativado} />
          <Deslizador rotulo={t('grossura')} valor={item.grossura} uso={[0.02, 1]} max={LIMITES.grossura.max} passo={0.02}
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
  const t = useTranslations('criador.item');
  const opcoes = useOpcoes();
  const [separador, setSeparador] = useState('movimento');
  const daCamara = !('tipo' in item);
  const separadores = ['movimento', 'posicao', ...(daCamara ? [] : ['aspeto'])].map(valor => ({ valor, rotulo: t(`separadores.${valor}`) }));
  const aberto = daCamara && separador === 'aspeto' ? 'movimento' : separador;

  return (
    <Seccao>
      <div className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-tinta">{nome}</h2>
        {!daCamara && (
          <>
            <BotaoSinal rotulo={t('duplicar')} onClick={onDuplicar} desativado={desativado}>
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1" /></svg>
            </BotaoSinal>
            <BotaoSinal rotulo={t('tirar')} onClick={onTirar} desativado={desativado}>
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M3 4.5h10M6.5 4.5v-1a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v1M4.5 4.5l.6 8a1 1 0 0 0 1 1h3.8a1 1 0 0 0 1-1l.6-8" /></svg>
            </BotaoSinal>
          </>
        )}
      </div>

      {item.tipo === 'modelo' && (
        <select aria-label={t('modelo')} className={inputCls} disabled={desativado || !modelos.length}
          value={item.fonte?.origem === 'biblioteca' ? modelos.find(m => m.ids.includes(item.fonte.id))?.valor : ''}
          onChange={e => {
            const id = Number(e.target.value);
            onMudar(o => ({ ...o, clipe: -1, fonte: { origem: 'biblioteca', id }, nome: modelos.find(m => m.valor === id)?.rotulo ?? '' }));
          }}>
          {item.fonte?.origem !== 'biblioteca' && <option value="">{item.nome || t('escolheModelo')}</option>}
          {modelos.map(m => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
        </select>
      )}
      {item.tipo === 'texto' && (
        <input aria-label={t('texto')} className={inputCls} value={item.texto} maxLength={LIMITES.texto} disabled={desativado}
          onChange={e => onMudar(o => ({ ...o, texto: e.target.value }), 'texto')} onBlur={() => onMudar(o => (o.texto.trim() ? o : { ...o, texto: t('texto') }))} />
      )}
      {item.tipo === 'forma' && (
        <Fichas rotulo={t('forma')} opcoes={opcoes.lista('formas', FORMAS)} valor={item.forma} onChange={v => onMudar(o => normalizarObjeto({ forma: v }, o))} desativado={desativado} />
      )}

      <Opcoes rotulo={t('oQueMudar')} valor={aberto} opcoes={separadores} onChange={setSeparador} />
      {aberto === 'movimento' && (
        <SeparadorMovimento item={item} duracao={duracao} instante={instante} aTocar={aTocar} clipes={clipes} onMudar={onMudar} desativado={desativado} />
      )}
      {aberto === 'posicao' && <SeparadorPosicao item={item} instante={instante} onInstante={onInstante} chao={chao} onMudar={onMudar} desativado={desativado} />}
      {aberto === 'aspeto' && <SeparadorAspeto item={item} onMudar={onMudar} desativado={desativado} />}
    </Seccao>
  );
}
