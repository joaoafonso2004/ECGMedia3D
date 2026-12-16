'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { inputCls } from '@/components/tipos/ui';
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

function interpretarPresets(valor) {
  try {
    const dados = JSON.parse(valor);
    return Array.isArray(dados) ? dados.filter(item => typeof item?.nome === 'string') : [];
  } catch {
    return [];
  }
}

export default function PresetsGuardados({ tipo, obter, aplicar, desativado, podeGuardar = true }) {
  const estilo = tipo === 'estilo';
  const chave = estilo ? 'ecgmedia3d.estilos-video' : `ecgmedia3d.movimentos-${tipo}`;
  const titulo = estilo ? 'Os meus estilos' : tipo === 'camara' ? 'Os meus movimentos de câmara' : 'Os meus movimentos do objeto';
  const dados = useSyncExternalStore(ouvirPresets, () => lerPresets(chave), () => VAZIO);
  const guardados = useMemo(() => interpretarPresets(dados), [dados]);
  const [nome, setNome] = useState('');
  const [escolhido, setEscolhido] = useState('');
  const [aviso, setAviso] = useState('');
  const pessoal = guardados.find(item => item.nome === escolhido);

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

  function guardar(nomePreset, substituir = false) {
    const limpo = nomePreset.trim();
    if (!limpo) return;
    if (!substituir && guardados.some(item => item.nome === limpo)) {
      setAviso('Já existe um preset com esse nome.');
      return;
    }
    const opcoes = obter();
    const registo = { nome: limpo, opcoes };
    const lista = substituir ? guardados.map(item => item.nome === limpo ? registo : item) : [...guardados, registo];
    if (escreverPresets(lista, 'Guardado neste dispositivo.')) {
      setEscolhido(limpo);
      setNome('');
    }
  }

  return (
    <Abrir titulo={titulo}>
      <p className="text-xs text-tinta-2">{estilo
        ? 'Guarda os ajustes e os movimentos 3D neste dispositivo. O título e o autor ficam na cena.'
        : 'Guarda este movimento neste dispositivo para o reutilizares noutros vídeos.'}</p>
      {guardados.length > 0 && (
        <div className="space-y-2">
          <Escolha rotulo={estilo ? 'Estilos guardados' : 'Movimentos guardados'} valor={pessoal?.nome ?? ''} desativado={desativado}
            opcoes={[{ valor: '', rotulo: estilo ? 'Escolher estilo' : 'Escolher movimento' }, ...guardados.map(item => ({ valor: item.nome, rotulo: item.nome }))]}
            onChange={setEscolhido} />
          {estilo && pessoal?.opcoes?.animacao && <p className="text-xs text-tinta-2">Aplicar este estilo substitui os movimentos da câmara e do objeto.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado || !pessoal}
              onClick={() => aplicar(pessoal.opcoes)}>Aplicar</button>
            <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado || !pessoal || !podeGuardar}
              onClick={() => guardar(pessoal.nome, true)}>Atualizar com os ajustes atuais</button>
            <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado || !pessoal}
              onClick={() => {
                if (escreverPresets(guardados.filter(item => item !== pessoal), 'Preset apagado.')) setEscolhido('');
              }}>Apagar</button>
          </div>
        </div>
      )}
      <label className="block space-y-1.5 text-xs font-medium text-cinza">
        <span>{estilo ? 'Nome do novo estilo' : 'Nome do movimento'}</span>
        <input className={inputCls} type="text" maxLength={36} value={nome} disabled={desativado}
          onChange={e => { setNome(e.target.value); setAviso(''); }} />
      </label>
      <button type="button" className="botao h-8 px-3 text-xs" disabled={desativado || !podeGuardar || !nome.trim()}
        onClick={() => guardar(nome)}>{estilo ? 'Guardar estilo' : 'Guardar movimento'}</button>
      <p role="status" className="text-xs text-cinza">{aviso}</p>
    </Abrir>
  );
}
