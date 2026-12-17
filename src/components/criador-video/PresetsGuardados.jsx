'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePainel } from '@/app/painel/PainelContexto';
import { inputCls } from '@/components/tipos/ui';
import { LIMITE_NOME_PRESET, nomeDoPreset, opcoesDoPreset } from '@/lib/estudios/presets';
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
  const estilo = tipo === 'estilo';
  const chave = estilo ? 'ecgmedia3d.estilos-video' : `ecgmedia3d.movimentos-${tipo}`;
  const titulo = estilo ? 'Os meus estilos' : tipo === 'camara' ? 'Os meus movimentos de câmara' : 'Os meus movimentos do objeto';
  const dados = useSyncExternalStore(ouvirPresets, () => lerPresets(chave), () => VAZIO);
  const locais = useMemo(() => interpretarPresets(dados, tipo), [dados, tipo]);
  const [nomesConta, setNomesConta] = useState([]);
  const [estadoConta, setEstadoConta] = useState('inicial');
  const [ocupado, setOcupado] = useState(false);
  const [importar, setImportar] = useState(false);
  const [localEscolhido, setLocalEscolhido] = useState('');
  const [nome, setNome] = useState('');
  const [escolhido, setEscolhido] = useState('');
  const [aviso, setAviso] = useState('');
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
    if (resposta.status === 409) throw new Error('Já existe um preset com esse nome.');
    if (!resposta.ok) throw new Error('Não foi possível aceder aos presets da conta. Tenta novamente.');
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
      setAviso(e instanceof TypeError
        ? 'Não foi possível aceder aos presets da conta. Tenta novamente.'
        : e.message);
    } finally {
      if (controlo.current === pedidoAtual) controlo.current = null;
      if (!pedidoAtual.signal.aborted) setOcupado(false);
    }
  }

  function atualizarLista() {
    if (!conta || controlo.current) return;
    setEstadoConta('aCarregar');
    executar(async sinal => {
      const r = await pedido('GET', null, null, sinal);
      if (sinal.aborted) return;
      setNomesConta(r.nomes);
      setEstadoConta('pronto');
    }, () => setEstadoConta('erro'));
  }

  function escreverPresets(lista, mensagem) {
    try {
      localStorage.setItem(chave, JSON.stringify(lista));
      window.dispatchEvent(new Event('storage'));
      setAviso(mensagem);
      return true;
    } catch {
      setAviso('Não foi possível guardar neste dispositivo.');
      return false;
    }
  }

  function guardar(nomePreset, substituir = false, opcoes = obter()) {
    const limpo = nomeDoPreset(nomePreset);
    if (!limpo || !opcoes) return;
    if (!substituir && nomes.includes(limpo)) {
      setAviso('Já existe um preset com esse nome.');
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
        setAviso('Guardado na tua conta.');
      });
      return;
    }
    const registo = { nome: limpo, opcoes };
    const lista = substituir ? locais.map(item => item.nome === limpo ? registo : item) : [...locais, registo];
    if (escreverPresets(lista, 'Guardado neste dispositivo.')) {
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
      if (escreverPresets(locais.filter(item => item.nome !== pessoal), 'Preset apagado.')) setEscolhido('');
      return;
    }
    executar(async sinal => {
      await pedido('DELETE', pessoal, null, sinal);
      if (sinal.aborted) return;
      setNomesConta(lista => lista.filter(item => item !== pessoal));
      setEscolhido('');
      setAviso('Preset apagado.');
    });
  }

  const opcaoLocal = locais.find(item => item.nome === localEscolhido);
  return (
    <Abrir titulo={titulo} onToggle={e => { if (e.currentTarget.open) atualizarLista(); }}>
      <p className="text-xs text-tinta-2">{conta
        ? 'Os presets guardados na tua conta estão disponíveis quando entrares noutro computador.'
        : estilo
        ? 'Guarda os ajustes e os movimentos 3D neste dispositivo. O título e o autor ficam na cena.'
        : 'Guarda este movimento neste dispositivo para o reutilizares noutros vídeos.'}</p>
      {estadoConta === 'erro' && (
        <button type="button" className="botao h-8 px-3 text-xs" onClick={atualizarLista} disabled={ocupado}>Tentar novamente</button>
      )}
      {nomes.length > 0 && (
        <div className="space-y-2">
          <Escolha rotulo={estilo ? 'Estilos guardados' : 'Movimentos guardados'} valor={pessoal} desativado={bloqueado || !pronto}
            opcoes={[{ valor: '', rotulo: estilo ? 'Escolher estilo' : 'Escolher movimento' }, ...nomes.map(item => ({ valor: item, rotulo: item }))]}
            onChange={setEscolhido} />
          {estilo && pessoal && <p className="text-xs text-tinta-2">O estilo guardado também define os movimentos da câmara e do objeto.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto || !pessoal}
              onClick={aplicarPreset}>Aplicar</button>
            <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto || !pessoal || !podeGuardar}
              onClick={() => guardar(pessoal, true)}>Atualizar com os ajustes atuais</button>
            <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto || !pessoal}
              onClick={apagarPreset}>Apagar</button>
          </div>
        </div>
      )}
      <label className="block space-y-1.5 text-xs font-medium text-cinza">
        <span>{estilo ? 'Nome do novo estilo' : 'Nome do movimento'}</span>
        <input className={inputCls} type="text" maxLength={LIMITE_NOME_PRESET} value={nome} disabled={bloqueado}
          onChange={e => { setNome(e.target.value); setAviso(''); }} />
      </label>
      <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto || !podeGuardar || !nomeDoPreset(nome)}
        onClick={() => guardar(nome)}>{estilo ? 'Guardar estilo' : 'Guardar movimento'}</button>
      {conta && locais.length > 0 && (
        <div className="space-y-2 border-t border-linha pt-2">
          <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !pronto}
            aria-expanded={importar} onClick={() => setImportar(v => !v)}>Importar deste navegador</button>
          {importar && (
            <>
              <Escolha rotulo="Preset neste navegador" valor={localEscolhido} desativado={bloqueado}
                opcoes={[{ valor: '', rotulo: 'Escolher um preset teu' }, ...locais.map(item => ({ valor: item.nome, rotulo: item.nome }))]}
                onChange={setLocalEscolhido} />
              <button type="button" className="botao h-8 px-3 text-xs" disabled={bloqueado || !opcaoLocal}
                onClick={() => guardar(opcaoLocal.nome, false, opcaoLocal.opcoes)}>Copiar para a minha conta</button>
            </>
          )}
        </div>
      )}
      <p role="status" className="text-xs text-cinza">{estadoConta === 'aCarregar' ? 'A carregar os teus presets…' : aviso}</p>
    </Abrir>
  );
}
