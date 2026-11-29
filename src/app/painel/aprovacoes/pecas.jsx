'use client';

/* eslint-disable @next/next/no-img-element -- endereços externos (Supabase, R2, outros sites) */

/* Peças da página Aprovações: o estado, a miniatura e o detalhe com as decisões */

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { tipoMedia } from '@/lib/media';
import { minuscula } from '@/lib/terminologia';
import { anoSemestre } from '@/lib/rotulos';
import { IconeCubo, IconePlay, IconeImagem } from '@/components/Icones';

const VisualizadorModelo = dynamic(() => import('@/components/VisualizadorModelo'), {
  ssr: false,
  loading: () => <div className="size-full bg-mosaico" />,
});

/** Concordância com o género do termo */
export const g = (t, masculino, feminino) => (t.genero === 'f' ? feminino : masculino);
export const data = d => (d ? new Date(d).toLocaleDateString('pt-PT') : '');

/* ─── Peças ───────────────────────────────────────────────────────── */

export function Estado({ estado, t }) {
  const estilos = {
    pendente: 'border-amber-500/40 text-amber-700 dark:text-amber-300',
    aprovado: 'border-ecgm-g/40 text-ecgm-g',
    rejeitado: 'border-ecgm-r/40 text-ecgm-r',
  };
  const texto = {
    pendente: 'Pendente',
    aprovado: g(t, 'Aprovado', 'Aprovada'),
    rejeitado: g(t, 'Rejeitado', 'Rejeitada'),
  };
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${estilos[estado]}`}>
      {texto[estado]}
    </span>
  );
}

export function Miniatura({ item }) {
  const tipo = tipoMedia(item);
  return (
    <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-mosaico text-cinza">
      {tipo === 'imagem' && item.url
        ? <img src={item.url} alt="" className="size-full object-cover" loading="lazy" />
        : tipo === 'video' ? <IconePlay tamanho={22} /> : tipo === 'modelo' ? <IconeCubo tamanho={24} /> : <IconeImagem tamanho={22} />}
    </div>
  );
}

function Previsualizacao({ item }) {
  const tipo = tipoMedia(item);
  const caixa = 'aspect-[4/3] w-full overflow-hidden rounded-xl border border-linha bg-mosaico';
  if (!item.url) return <div className={`${caixa} grid place-items-center text-sm text-cinza`}>Sem ficheiro</div>;
  if (tipo === 'modelo') return <VisualizadorModelo key={item.url} url={item.url} titulo={`Modelo 3D: ${item.titulo ?? ''}`} className={caixa} />;
  if (tipo === 'video') return <video key={item.url} src={item.url} className={`${caixa} object-contain`} controls playsInline />;
  return <img src={item.url} alt={item.titulo ?? ''} className={`${caixa} object-contain`} />;
}

/** O detalhe de um trabalho, com as decisões */
export function Detalhe({ item, termos: t, agrup, modulo, numero, aTratar, semMigracao, onAprovar, onRejeitar, onRetirar }) {
  const [rejeitar, setRejeitar] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');

  const meta = [
    item.autor?.nome ?? 'Autor desconhecido',
    numero && `${t.identificador.singular} ${numero}`,
    modulo?.nome,
    modulo && anoSemestre(modulo.ano, modulo.semestre, agrup),
    data(item.created_at),
  ].filter(Boolean).join(' · ');

  function confirmarRejeicao() {
    if (!semMigracao && !motivo.trim()) { setErro('Escreve o motivo: é enviado a quem submeteu.'); return; }
    onRejeitar(item, motivo.trim());
  }

  return (
    <div className="space-y-4">
      <Previsualizacao item={item} />

      <div>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold text-tinta">{item.titulo || 'Sem título'}</h2>
          <Estado estado={item.status} t={t.trabalho} />
        </div>
        <p className="mt-1 text-sm text-cinza">{meta}</p>
      </div>

      {item.status === 'rejeitado' && item.motivo_rejeicao && (
        <div className="rounded-lg border border-ecgm-r/25 bg-ecgm-r/5 px-4 py-3 text-sm text-tinta-2">
          <b className="font-medium text-tinta">Motivo da rejeição:</b> {item.motivo_rejeicao}
          {item.decidido_em && <span className="text-cinza"> ({data(item.decidido_em)})</span>}
        </div>
      )}

      {item.status === 'pendente' && !rejeitar && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => onAprovar(item)} disabled={aTratar} className="botao-acao h-12 disabled:opacity-50">
            ✓ Aprovar
          </button>
          <button type="button" onClick={() => setRejeitar(true)} disabled={aTratar} className="botao h-12 disabled:opacity-50">
            ✕ Rejeitar
          </button>
        </div>
      )}

      {item.status === 'pendente' && rejeitar && (
        <div className="rounded-xl border border-dashed border-linha-2 p-4">
          <label htmlFor={`motivo-${item.id_media_items}`} className="block text-sm font-medium text-tinta">
            Motivo da rejeição {semMigracao ? '(opcional)' : '(obrigatório)'}
          </label>
          <textarea
            id={`motivo-${item.id_media_items}`}
            autoFocus
            rows={3}
            maxLength={500}
            value={motivo}
            onChange={e => { setMotivo(e.target.value); setErro(''); }}
            placeholder="Ex.: A textura está em falta. Corrige e submete de novo."
            className="mt-2 w-full rounded-lg border border-linha bg-papel px-3 py-2 text-sm text-tinta placeholder:text-cinza/70 focus:border-acao/60 focus:outline-none focus:ring-1 focus:ring-acao/20"
          />
          {semMigracao && (
            <p className="mt-1 text-xs text-cinza">Para o motivo seguir na notificação, corre a migração 20261129_motivo_rejeicao.sql.</p>
          )}
          {erro && <p className="mt-1 text-xs text-ecgm-r">{erro}</p>}
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={confirmarRejeicao}
              disabled={aTratar || (!semMigracao && !motivo.trim())}
              className="botao-acao disabled:opacity-50"
            >
              Confirmar rejeição
            </button>
            <button type="button" onClick={() => { setRejeitar(false); setMotivo(''); setErro(''); }} className="text-sm text-cinza hover:text-tinta">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {item.status === 'aprovado' && (
        <button type="button" onClick={() => onRetirar(item)} disabled={aTratar} className="botao hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
          Retirar {g(t.biblioteca, 'do', 'da')} {minuscula(t.biblioteca.singular)}
        </button>
      )}
    </div>
  );
}
