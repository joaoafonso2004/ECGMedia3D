'use client';

/**
 * Guardar, abrir e apagar as predefinições da pessoa.
 * Ficam na conta (api/presets-video); as antigas, só deste browser, passam para lá.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { usePainel } from '@/app/painel/PainelContexto';
import { inputCls } from '@/components/tipos/ui';
import { LIMITE_NOME_PRESET, nomeDoPreset, opcoesDoPreset, presetsPorMover } from '@/lib/estudios/presets';
import { Abrir, Escolha } from './controlos';

const VAZIO = '[]';

function lerPresets(chave) {
  try { return localStorage.getItem(chave) ?? VAZIO; }
  catch { return VAZIO; }
}

function ouvirPresets(atualizar) {
  window.addEventListener('storage', atualizar);
  return () => window.removeEventListener('storage', atualizar);
}

function interpretarPresets(valor, tipo) {
  try {
    const dados = JSON.parse(valor);
    if (!Array.isArray(dados)) return [];
    const presets = new Map();
    for (const item of dados) {
      const nome = nomeDoPreset(item?.nome);
      const opcoes = opcoesDoPreset(tipo, item?.opcoes);
      if (nome && opcoes) presets.set(nome, { nome, opcoes });
    }
    return [...presets.values()];
  } catch {
    return [];
  }
}

export default function PresetsGuardados(props) {
  const conta = usePainel()?.utilizador?.id ?? null;
  return <PresetsDaConta key={`${conta ?? 'local'}:${props.tipo}`} conta={conta} {...props} />;
}

function PresetsDaConta({ conta, tipo, obter, aplicar, desativado, podeGuardar = true }) {
  const t = useTranslations('criador.presets');
  const estilo = tipo === 'estilo';
  const chave = estilo ? 'ecgmedia3d.estilos-video' : `ecgmedia3d.movimentos-${tipo}`;
  const titulo = t(estilo ? 'titulos.estilo' : tipo === 'camara' ? 'titulos.camara' : 'titulos.objeto');
  const dados = useSyncExternalStore(ouvirPresets, () => lerPresets(chave), () => VAZIO);
  const locais = useMemo(() => interpretarPresets(dados, tipo), [dados, tipo]);
  const [nomesConta, setNomesConta] = useState([]);
  const [estadoConta, setEstadoConta] = useState('inicial');
  const [ocupado, setOcupado] = useState(false);
  const [importar, setImportar] = useState(false);
  const [localEscolhido, setLocalEscolhido] = useState('');
  const [nome, setNome] = useState('');
  const [escolhido, setEscolhido] = useState('');
  const [aviso, setAviso] = useState(''); // a chave do aviso, em criador.presets.avisos
  const controlo = useRef(null);
  const aplicarAtual = useRef(null);
  useEffect(() => { aplicarAtual.current = desativado ? null : aplicar; }, [aplicar, desativado]);
  useEffect(() => () => controlo.current?.abort(), []);

  const nomes = conta ? nomesConta : locais.map(item => item.nome);
  const pessoal = nomes.includes(escolhido) ? escolhido : '';
  const bloqueado = desativado || ocupado;
  const pronto = !conta || estadoConta === 'pronto';

  async function pedido(metodo, alvo, opcoes, sinal) {
    const params = new URLSearchParams({ conta, tipo, ...(alvo && { nome: alvo }) });
    const resposta = await fetch(`/api/presets-video?${params}`, {
      method: metodo, signal: sinal, cache: 'no-store',
      ...(opcoes && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opcoes) }),
    });
    if (resposta.status === 409) throw new Error('jaExiste');
    if (!resposta.ok) throw new Error('semAcesso');
    return resposta.json();
  }

  async function executar(acao, aoFalhar) {
    if (controlo.current) return;
    const pedidoAtual = new AbortController();
    controlo.current = pedidoAtual;
    setOcupado(true);
    setAviso('');
    try {
      await acao(pedidoAtual.signal);
    } catch (e) {
      if (pedidoAtual.signal.aborted) return;
      aoFalhar?.();
      setAviso(e?.message === 'jaExiste' ? 'jaExiste' : 'semAcesso');
    } finally {
      if (controlo.current === pedidoAtual) controlo.current = null;
      if (!pedidoAtual.signal.aborted) setOcupado(false);
    }
  }

  // Lê a lista da conta e passa para lá os presets que só estão neste navegador.
  // Se um nome já existe na conta, o preset fica no navegador, em "Importar".
  function atualizarLista() {
    if (!conta || controlo.current) return;
    setEstadoConta('aCarregar');
    executar(async sinal => {
      const r = await pedido('GET', null, null, sinal);
      if (sinal.aborted) return;
      const lista = [...r.nomes];
      const movidos = [];
      for (const item of presetsPorMover(locais, lista)) {
        try {
          await pedido('POST', item.nome, item.opcoes, sinal);
          movidos.push(item.nome);
          lista.push(item.nome);
        } catch {
          if (sinal.aborted) return;
        }
      }
      if (sinal.aborted) return;
      setNomesConta(lista.sort((a, b) => a.localeCompare(b, 'pt')));
      setEstadoConta('pronto');
      if (movidos.length) escreverPresets(locais.filter(item => !movidos.includes(item.nome)), 'passaramParaConta');
    }, () => setEstadoConta('erro'));
  }

  function escreverPresets(lista, mensagem) {
    try {
      localStorage.setItem(chave, JSON.stringify(lista));
      window.dispatchEvent(new Event('storage'));
      setAviso(mensagem);
      return true;
    } catch {
      setAviso('semDispositivo');
      return false;
    }
  }

  function guardar(nomePreset, substituir = false, opcoes = obter()) {
    const limpo = nomeDoPreset(nomePreset);
    if (!limpo || !opcoes) return;
    if (!substituir && nomes.includes(limpo)) {
      setAviso('jaExiste');
      return;
    }
    if (conta) {
      executar(async sinal => {
        await pedido(substituir ? 'PUT' : 'POST', limpo, opcoes, sinal);
        if (sinal.aborted) return;
        if (!substituir) setNomesConta(lista => [...new Set([...lista, limpo])].sort((a, b) => a.localeCompare(b, 'pt')));
        setEscolhido(limpo);
        setNome('');
        setImportar(false);
        setLocalEscolhido('');
        setAviso('naConta');
      });
      return;
    }
    const registo = { nome: limpo, opcoes };
    const lista = substituir ? locais.map(item => item.nome === limpo ? registo : item) : [...locais, registo];
    if (escreverPresets(lista, 'noDispositivo')) {
      setEscolhido(limpo);
      setNome('');
    }
  }

  function aplicarPreset() {
    if (!conta) {
      aplicar(locais.find(item => item.nome === pessoal).opcoes);
      return;
    }
    executar(async sinal => {
      const { opcoes } = await pedido('GET', pessoal, null, sinal);
      if (!sinal.aborted) aplicarAtual.current?.(opcoes);
    });
  }

  function apagarPreset() {
    if (!conta) {
      if (escreverPresets(locais.filter(item => item.nome !== pessoal), 'apagado')) setEscolhido('');
      return;
    }
    executar(async sinal => {
      await pedido('DELETE', pessoal, null, sinal);
      if (sinal.aborted) return;
      setNomesConta(lista => lista.filter(item => item !== pessoal));
      setEscolhido('');
      setAviso('apagado');
    });
  }

  const opcaoLocal = locais.find(item => item.nome === localEscolhido);
  return (
    <Abrir titulo={titulo} onToggle={e => { if (e.currentTarget.open) atualizarLista(); }}>
      <p className="text-xs text-tinta-2">{t(conta ? 'ajudaConta' : estilo ? 'ajudaEstilo' : 'ajudaMovimento')}</p>
      {estadoConta === 'erro' && (
        <button type="button" className="botao h-8 px-3 text-xs" onClick={atualizarLista} disabled={ocupado}>{t('tentar')}</button>
      )}
      {nomes.length > 0 && (
        <div className="space-y-2">
          <Escolha rotulo={t(estilo ? 'estilosGuardados' : 'movimentosGuardados')} valor={pessoal} desativado={bloqueado || !pronto}
            opcoes={[{ valor: '', rotulo: t(estilo ? 'escolherEstilo' : 'escolherMovimento') }, ...nomes.map(item => ({ valor: item, rotulo: item }))]}
            onChange={setEscolhido} />
          {estilo && pessoal && <p className="text-xs text-tinta-2">{t('estiloDefine')}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto || !pessoal}
              onClick={aplicarPreset}>{t('aplicar')}</button>
            <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto || !pessoal || !podeGuardar}
              onClick={() => guardar(pessoal, true)}>{t('atualizar')}</button>
            <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto || !pessoal}
              onClick={apagarPreset}>{t('apagar')}</button>
          </div>
        </div>
      )}
      <label className="block space-y-1.5 text-xs font-medium text-cinza">
        <span>{t(estilo ? 'nomeEstilo' : 'nomeMovimento')}</span>
        <input className={inputCls} type="text" maxLength={LIMITE_NOME_PRESET} value={nome} disabled={bloqueado}
          onChange={e => { setNome(e.target.value); setAviso(''); }} />
      </label>
      <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto || !podeGuardar || !nomeDoPreset(nome)}
        onClick={() => guardar(nome)}>{t(estilo ? 'guardarEstilo' : 'guardarMovimento')}</button>
      {conta && locais.length > 0 && (
        <div className="space-y-2 border-t border-linha pt-2">
          <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto}
            aria-expanded={importar} onClick={() => setImportar(v => !v)}>{t('importar')}</button>
          {importar && (
            <>
              <Escolha rotulo={t('nesteNavegador')} valor={localEscolhido} desativado={bloqueado}
                opcoes={[{ valor: '', rotulo: t('escolherTeu') }, ...locais.map(item => ({ valor: item.nome, rotulo: item.nome }))]}
                onChange={setLocalEscolhido} />
              <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !opcaoLocal}
                onClick={() => guardar(opcaoLocal.nome, false, opcaoLocal.opcoes)}>{t('copiar')}</button>
            </>
          )}
        </div>
      )}
      <p role="status" className="text-xs text-cinza">{estadoConta === 'aCarregar' ? t('aCarregar') : aviso && t(`avisos.${aviso}`)}</p>
    </Abrir>
  );
}
