'use client';

/** O movimento num estúdio: os movimentos prontos e os valores de cada ponto da câmara e do modelo. */

import { useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  PREDEFINICOES, TRILHOS, ajustarFaixaDoEstudio, aplicarMovimento, campoIntervaloDoEstudio, copiarTrilho, indiceNoInstante, inverterMovimento,
  marcarPonto, movimentoEscolhido, presetsDoEstudio, valorNoInstante,
} from '@/lib/estudios/movimento';
import { intervaloDosPontos } from '@/lib/intervaloAnimacao';
import { Abrir, Deslizador, Fichas } from './controlos';
import PresetsGuardados from './PresetsGuardados';
import { useOpcoes } from './textos';

const TIPOS = ['camara', 'objeto'];
const BOTAO = 'botao h-8 px-3 text-xs';
const limitar = t => Math.max(0, Math.min(1, t));

export default function MovimentoEstudio({ estudio, estilo, onMudar, desativado, relogio, duracao, onIr, tipoSelecionado, onTipo }) {
  const texto = useTranslations('criador.estudio');
  const opcoes = useOpcoes();
  const formato = useFormatter();
  const tempo = n => formato.number(n, { maximumFractionDigits: 2 });
  const [aberto, setAberto] = useState(false);
  const [tipoLocal, setTipo] = useState('camara');
  const tipo = tipoSelecionado ?? tipoLocal;
  const grupoPresets = tipo === 'camara' ? 'predefCamara' : 'predefObjeto';
  const [instante, setInstante] = useState(0);
  const animacao = estilo?.animacao ?? {};
  const pontos = animacao[tipo] ?? [];
  const campoIntervalo = campoIntervaloDoEstudio(tipo);
  const intervalo = intervaloDosPontos(pontos, animacao[campoIntervalo], 1);
  const fixar = tipo === 'camara' ? 'fixarCamara' : 'fixarObjeto';
  const t = limitar(instante / duracao);
  const atual = valorNoInstante(tipo, pontos, t);
  const ponto = pontos[indiceNoInstante(pontos, t)];
  const escolhido = !animacao[campoIntervalo] && movimentoEscolhido(tipo, pontos, estudio);

  useEffect(() => {
    if (!aberto) return;
    const r = relogio.current;
    r.ouvintes.add(setInstante);
    return () => r.ouvintes.delete(setInstante);
  }, [aberto, relogio]);

  function ir(segundos) {
    setInstante(segundos);
    onIr(segundos);
  }

  function mudar(campos, chave) {
    onMudar({ ...estilo, animacao: { ...animacao, ...campos } }, chave);
  }

  function aplicar(novos, novoIntervalo) {
    ir(0);
    onMudar({ ...estilo, animacao: { ...aplicarMovimento(animacao, tipo, novos), [campoIntervalo]: novoIntervalo } });
  }

  function guardarPonto(campo, valor) {
    const segundos = relogio.current.t;
    const posicao = limitar(segundos / duracao);
    ir(segundos);
    const valores = valorNoInstante(tipo, pontos, posicao);
    if (campo) valores[campo] = valor;
    const partida = campo && !pontos.length && posicao > 0.002
      ? marcarPonto(tipo, [], 0, {}) : pontos;
    mudar({ [tipo]: marcarPonto(tipo, partida, posicao, valores) },
      campo ? `estudio-movimento-${tipo}-${campo}-${posicao.toFixed(5)}` : undefined);
  }

  return (
    <details className="rounded-xl border border-linha bg-superficie" onToggle={evento => {
      const abertoAgora = evento.currentTarget.open;
      if (abertoAgora) setInstante(relogio.current.t);
      setAberto(abertoAgora);
    }}>
      <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold text-tinta">
        {texto('editar')}
        <span className="ml-2 text-xs font-normal text-cinza">{texto('presetsN', { n: PREDEFINICOES.camara.length + PREDEFINICOES.objeto.length })}</span>
      </summary>
      {aberto && (
        <div className="space-y-3 border-t border-linha p-3">
          <Fichas rotulo={texto('trilho')} valor={tipo} opcoes={TIPOS.map(valor => ({ valor, rotulo: texto(`tipos.${valor}`) }))} onChange={onTipo ?? setTipo} desativado={desativado} />
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-tinta">{texto(tipo === 'camara' ? 'presetsCamara' : 'presetsObjeto')}</span>
              <span className="text-cinza">{escolhido ? opcoes.nome(grupoPresets, escolhido.id) : texto(pontos.length ? 'personalizado' : 'doEstudio')}</span>
            </div>
            <div role="group" aria-label={texto(tipo === 'camara' ? 'presetsCamara' : 'presetsObjeto')}
              className="grid grid-cols-3 gap-1.5">
              {presetsDoEstudio(tipo, estudio).map(p => (
                <button key={p.nome} type="button" disabled={desativado} title={opcoes.descricao(grupoPresets, p.idDescricao ?? p.id)}
                  aria-pressed={escolhido === p} onClick={() => aplicar(p.pontos)}
                  className="flex flex-col items-center gap-1 rounded-lg border border-linha bg-papel px-1 py-2 text-xs font-medium text-tinta-2 transition hover:border-acao aria-pressed:border-acao aria-pressed:bg-acao/10 aria-pressed:text-acao disabled:opacity-50">
                  <svg viewBox="-1 0 35 23" width="32" height="20" aria-hidden="true" fill="none" stroke="currentColor"
                    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="text-acao">
                    <path d={p.desenho} />
                  </svg>
                  {opcoes.nome(grupoPresets, p.id)}
                </button>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-cinza">
              {texto(escolhido ? 'personalizar' : tipo === 'camara' ? 'substituiCamara' : 'substituiObjeto')}
            </p>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-cinza">
              <span className="flex items-center justify-between gap-2">
                <span>{texto('instante')}</span>
                <span className="tabular-nums">{tempo(Math.min(instante, duracao))} / {tempo(duracao)} s</span>
              </span>
              <span className="relative mx-2 mt-1 block h-2" aria-hidden="true">
                {pontos.map(p => (
                  <span key={p.t} style={{ left: `${100 * p.t}%` }}
                    className={`absolute top-0 size-2 -translate-x-1/2 rotate-45 rounded-[1px] bg-acao ${p === ponto ? '' : 'opacity-50'}`} />
                ))}
              </span>
              <input className="block w-full accent-acao" type="range" min={0} max={duracao} step="0.01"
                value={Math.min(instante, duracao)} disabled={desativado}
                onChange={evento => ir(Number(evento.target.value))} />
            </label>
            <div className="flex flex-wrap gap-1">
              <button type="button" className={BOTAO} disabled={desativado} onClick={() => ir(0)}>{texto('inicio')}</button>
              <button type="button" className={BOTAO} disabled={desativado} onClick={() => ir(duracao)}>{texto('fim')}</button>
              <button type="button" className={BOTAO} disabled={desativado || Boolean(ponto)}
                onClick={() => guardarPonto()}>{texto('adicionarPonto')}</button>
              <button type="button" className={BOTAO} disabled={desativado || !ponto}
                onClick={() => {
                  ir(relogio.current.t);
                  mudar({ [tipo]: pontos.filter(p => p !== ponto) });
                }}>{texto('removerPonto')}</button>
            </div>
          </div>
          {pontos.length >= 2 && (
            <Abrir titulo={texto('duracao')} nota={`${tempo((intervalo.fim - intervalo.inicio) * duracao)} s`}>
              {['inicio', 'fim'].map(lado => (
                <Deslizador key={lado} rotulo={texto(lado === 'inicio' ? 'inicioMovimento' : 'fimMovimento')}
                  valor={intervalo[lado] * duracao}
                  uso={[0, duracao]} unidade="s" passo={0.05} desativado={desativado}
                  onChange={v => mudar(ajustarFaixaDoEstudio(animacao, animacao, tipo, lado, v / duracao, 0.05 / duracao, false),
                    `intervalo-${tipo}-${lado}`)} />
              ))}
            </Abrir>
          )}
          {pontos.length > 0 && (
            <div role="group" aria-label={texto('pontos')} className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
              {pontos.map(p => (
                <button key={p.t} type="button" className={`${BOTAO} aria-pressed:border-acao aria-pressed:text-acao`}
                  aria-pressed={p === ponto} disabled={desativado} onClick={() => ir(p.t * duracao)}>
                  {tempo(p.t * duracao)} s
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium text-tinta-2">
              <input type="checkbox" className="accent-acao" checked={Boolean(animacao[fixar])} disabled={desativado}
                onChange={evento => {
                  ir(relogio.current.t);
                  mudar({
                    [fixar]: evento.target.checked,
                    [tipo === 'camara' ? 'instanteCamara' : 'instanteObjeto']: limitar(relogio.current.t / duracao),
                  });
                }} />
              {texto(tipo === 'camara' ? 'fixarCamara' : 'fixarObjeto')}
            </label>
            <button type="button" className={BOTAO} disabled={desativado || pontos.length < 2}
              onClick={() => aplicar(inverterMovimento(pontos), animacao[campoIntervalo]
                ? { inicio: 1 - intervalo.fim, fim: 1 - intervalo.inicio } : undefined)}>{texto('inverter')}</button>
            <button type="button" className={BOTAO} disabled={desativado || (!animacao[fixar] && pontos.length === 0)}
              onClick={() => mudar({ [tipo]: [], [fixar]: false })}>{texto('repor')}</button>
          </div>
          {tipo === 'objeto' && (
            <label className="flex items-center gap-2 text-xs font-medium text-tinta-2">
              <input type="checkbox" className="accent-acao" checked={estilo?.dancar === true} disabled={desativado}
                onChange={e => onMudar({ ...estilo, dancar: e.target.checked })} />
              {opcoes.nome('movimentos', 'musica')}
            </label>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
            {TRILHOS[tipo].map(({ campo, min, max, uso, passo, unidade, base }) => (
              <Deslizador key={campo} rotulo={opcoes.nome(tipo === 'camara' ? 'trilhosCamara' : 'trilhosObjeto', campo)} valor={atual[campo] ?? base} uso={uso} min={min} max={max} passo={passo} unidade={unidade}
                desativado={desativado} onChange={valor => guardarPonto(campo, valor)} />
            ))}
          </div>
          <p className="text-xs text-tinta-2">{texto('somam')}</p>
          <PresetsGuardados key={tipo} tipo={tipo} desativado={desativado}
            podeGuardar={Boolean(pontos.length || animacao[fixar])}
            obter={() => copiarTrilho(animacao, tipo)}
            aplicar={guardado => {
              const trilho = copiarTrilho(guardado, tipo);
              if (!trilho) return;
              ir(0);
              mudar({ [campoIntervalo]: undefined, ...trilho });
            }} />
        </div>
      )}
    </details>
  );
}
