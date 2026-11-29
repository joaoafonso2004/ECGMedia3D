'use client';

/**
 * Editor de um tipo de entidade (ou de um preset: o formato é o mesmo).
 * Separadores: Vocabulário · Funções · Painel · Pré-visualização.
 *
 * Não grava nada: recebe os dados e devolve-os alterados (onChange).
 * Quem grava é a página (guardar_tipo ou guardar_preset).
 */

import { useMemo, useState } from 'react';
import { termosDosDados } from '@/lib/tipos';
import { Separadores, EscolhaIdioma } from './ui';
import SeparadorVocabulario from './SeparadorVocabulario';
import SeparadorFuncoes from './SeparadorFuncoes';
import SeparadorPainel from './SeparadorPainel';
import SeparadorPreVisualizacao from './SeparadorPreVisualizacao';

export default function EditorTipo({ dados, onChange, nomeTipo, pessoas = null, erros = [], separador, onSeparador }) {
  const [idioma, setIdioma] = useState('pt');

  const termos = useMemo(() => termosDosDados(dados, idioma), [dados, idioma]);
  const termosPt = useMemo(() => termosDosDados(dados, 'pt'), [dados]);
  const errosDe = onde => erros.filter(e => e.onde === onde);

  function mudarTermo(lingua, chave, campo, valor) {
    const atual = dados.termos[lingua]?.[chave] ?? { singular: '', plural: '', genero: 'm' };
    onChange({
      ...dados,
      termos: { ...dados.termos, [lingua]: { ...dados.termos[lingua], [chave]: { ...atual, [campo]: valor } } },
    });
  }

  const comIdioma = separador === 'vocabulario' || separador === 'funcoes' || separador === 'previsualizacao';

  return (
    <div>
      {/* A linha de baixo é uma sombra interior: o separador ativo desenha a sua por cima */}
      <div className="flex flex-wrap items-end justify-between gap-x-3 shadow-[inset_0_-1px_0_var(--color-linha)]">
        <Separadores
          ativo={separador}
          onChange={onSeparador}
          itens={[
            { id: 'vocabulario', titulo: 'Vocabulário', erros: errosDe('vocabulario').length },
            { id: 'funcoes', titulo: 'Funções', erros: errosDe('funcoes').length },
            { id: 'painel', titulo: 'Painel', erros: errosDe('painel').length },
            { id: 'previsualizacao', titulo: 'Pré-visualização' },
          ]}
        />
        {comIdioma && <div className="pb-2"><EscolhaIdioma idioma={idioma} onChange={setIdioma} /></div>}
      </div>

      <div role="tabpanel" id={`painel-${separador}`} aria-labelledby={`sep-${separador}`} className="pt-5">
        {separador === 'vocabulario' && (
          <SeparadorVocabulario dados={dados} idioma={idioma} termos={termos} onTermo={mudarTermo} />
        )}
        {separador === 'funcoes' && (
          <SeparadorFuncoes
            dados={dados}
            idioma={idioma}
            termosPt={termosPt}
            pessoas={pessoas}
            erros={errosDe('funcoes')}
            onFuncoes={funcoes => onChange({ ...dados, funcoes })}
          />
        )}
        {separador === 'painel' && (
          <SeparadorPainel
            dados={dados}
            termos={termosPt}
            erros={errosDe('painel')}
            onConfig={config => onChange({ ...dados, config })}
          />
        )}
        {separador === 'previsualizacao' && (
          <SeparadorPreVisualizacao dados={dados} nomeTipo={nomeTipo} termos={termos} termosPt={termosPt} />
        )}
      </div>
    </div>
  );
}
