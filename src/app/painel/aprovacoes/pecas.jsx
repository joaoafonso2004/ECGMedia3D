'use client';

/* Peças da página Aprovações: o detalhe de um trabalho, com as decisões */

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { minuscula } from '@/lib/terminologia';
import { anoSemestre } from '@/lib/rotulos';
import { Estado, Previsualizacao, useData } from '@/components/painel/Trabalho';

/** O detalhe de um trabalho, com as decisões */
export function Detalhe({ item, termos: t, agrup, modulo, numero, aTratar, semMigracao, onAprovar, onRejeitar, onRetirar }) {
  const texto = useTranslations('painel.aprovacoes');
  const doTrabalho = useTranslations('painel.trabalho');
  const geral = useTranslations('painel.geral');
  const comum = useTranslations('comum');
  const data = useData();
  const [rejeitar, setRejeitar] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');

  const meta = [
    item.autor?.nome ?? geral('autorDesconhecido'),
    numero && `${t.identificador.singular} ${numero}`,
    modulo?.nome,
    modulo && anoSemestre(modulo.ano, modulo.semestre, agrup),
    data(item.created_at),
  ].filter(Boolean).join(' · ');

  function confirmarRejeicao() {
    if (!semMigracao && !motivo.trim()) { setErro(texto('motivoEmFalta')); return; }
    onRejeitar(item, motivo.trim());
  }

  return (
    <div className="space-y-4">
      <Previsualizacao item={item} />

      <div>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold text-tinta">{item.titulo || comum('semTitulo')}</h2>
          <Estado estado={item.status} t={t.trabalho} />
        </div>
        <p className="mt-1 text-sm text-cinza">{meta}</p>
        {item.descricao && <p className="mt-3 whitespace-pre-line text-sm text-tinta-2">{item.descricao}</p>}
      </div>

      {item.status === 'rejeitado' && item.motivo_rejeicao && (
        <div className="rounded-lg border border-ecgm-r/25 bg-ecgm-r/5 px-4 py-3 text-sm text-tinta-2">
          <b className="font-medium text-tinta">{texto('motivo')}</b> {item.motivo_rejeicao}
          {item.decidido_em && <span className="text-cinza"> ({data(item.decidido_em)})</span>}
        </div>
      )}

      {item.status === 'pendente' && !rejeitar && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => onAprovar(item)} disabled={aTratar} className="botao-acao h-12 disabled:opacity-50">
            ✓ {texto('aprovar')}
          </button>
          <button type="button" onClick={() => setRejeitar(true)} disabled={aTratar} className="botao h-12 disabled:opacity-50">
            ✕ {texto('rejeitar')}
          </button>
        </div>
      )}

      {item.status === 'pendente' && rejeitar && (
        <div className="rounded-xl border border-dashed border-linha-2 p-4">
          <label htmlFor={`motivo-${item.id_media_items}`} className="block text-sm font-medium text-tinta">
            {semMigracao ? texto('motivoOpcional') : texto('motivoObrigatorio')}
          </label>
          <textarea
            id={`motivo-${item.id_media_items}`}
            autoFocus
            rows={3}
            maxLength={500}
            value={motivo}
            onChange={e => { setMotivo(e.target.value); setErro(''); }}
            placeholder={texto('motivoExemplo')}
            className="mt-2 w-full rounded-lg border border-linha bg-papel px-3 py-2 text-sm text-tinta placeholder:text-cinza/70 focus:border-acao/60 focus:outline-none focus:ring-1 focus:ring-acao/20"
          />
          {semMigracao && (
            <p className="mt-1 text-xs text-cinza">{texto('semMigracao', { ficheiro: '20261129_motivo_rejeicao.sql' })}</p>
          )}
          {erro && <p className="mt-1 text-xs text-ecgm-r">{erro}</p>}
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={confirmarRejeicao}
              disabled={aTratar || (!semMigracao && !motivo.trim())}
              className="botao-acao disabled:opacity-50"
            >
              {texto('confirmarRejeicao')}
            </button>
            <button type="button" onClick={() => { setRejeitar(false); setMotivo(''); setErro(''); }} className="text-sm text-cinza hover:text-tinta">
              {geral('cancelar')}
            </button>
          </div>
        </div>
      )}

      {item.status === 'aprovado' && (
        <button type="button" onClick={() => onRetirar(item)} disabled={aTratar} className="botao hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
          {doTrabalho('retirarTitulo', { biblioteca: minuscula(t.biblioteca.singular), genero: t.biblioteca.genero })}
        </button>
      )}
    </div>
  );
}
