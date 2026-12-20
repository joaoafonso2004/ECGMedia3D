'use client';

/**
 * Caixa do assistente no criador de vídeo: a pessoa escreve o que quer e o
 * assistente monta a cena (rota /api/assistente-video). Mostra o que mudou e
 * deixa desfazer. Não aparece se o servidor não tiver o assistente
 * configurado.
 */

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MAX_PEDIDO, aplicarMudancas, resumoDasMudancas } from '@/lib/assistente';
import { inputCls } from '@/components/tipos/ui';

/** Os pedidos de exemplo (criador.assistente.exemplos); o título é o nome da entidade de quem usa o criador */
const EXEMPLOS = ['copias', 'queda', 'tiktok'];

/**
 * cena:       a cena neste momento, para pedidos como "mais devagar"
 * biblioteca: [{ id, nome }] dos modelos que se podem usar
 * onCena(nova): aplica a cena montada
 * podeDesfazer / onDesfazer: voltar ao que estava antes da última resposta
 * onDisponivel(sim): diz se o assistente aparece (sem configuração no servidor, não aparece)
 * titulo:     o nome da entidade, para um dos exemplos
 */
export default function Assistente({ cena, biblioteca, onCena, podeDesfazer, onDesfazer, onDisponivel, desativado, titulo }) {
  const t = useTranslations('criador.assistente');
  const tCriador = useTranslations('criador');
  const [disponivel, setDisponivel] = useState(false);
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState({});

  useEffect(() => {
    let ativo = true;
    fetch('/api/assistente-video')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!ativo) return;
        setDisponivel(Boolean(d?.disponivel));
        onDisponivel?.(Boolean(d?.disponivel));
      })
      .catch(() => {});
    return () => { ativo = false; };
  }, [onDisponivel]);

  if (!disponivel) return null;

  async function enviar(e) {
    e.preventDefault();
    if (!texto.trim() || estado.aPensar) return;
    setEstado({ aPensar: true });
    try {
      const r = await fetch('/api/assistente-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedido: texto, modelos: biblioteca.map(m => m.nome), atual: cena }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        setEstado({ erro: corpo.erro ?? t('erros.falhou') });
        return;
      }
      const { cena: nova, ignorados } = aplicarMudancas(cena, corpo.mudancas, biblioteca);
      const mudou = resumoDasMudancas(cena, nova, tCriador);
      if (mudou.length) onCena(nova);
      setEstado({ mudou, ignorados, falta: corpo.falta ?? null });
    } catch {
      setEstado({ erro: t('erros.semLigacao') });
    }
  }

  return (
    <form onSubmit={enviar} className="rounded-xl border border-linha bg-superficie p-4">
      <label htmlFor="assistente-pedido" className="text-[11px] font-semibold uppercase tracking-widest text-cinza">
        {t('titulo')}
      </label>
      <p className="mt-1 text-xs text-cinza">{t('intro')}</p>
      <textarea
        id="assistente-pedido"
        value={texto}
        onChange={e => setTexto(e.target.value.slice(0, MAX_PEDIDO))}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) enviar(e); }}
        rows={3}
        disabled={desativado}
        placeholder={t('placeholder')}
        className={`${inputCls} mt-3 resize-none`}
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-cinza/80">{texto.length}/{MAX_PEDIDO}</span>
        <button type="submit" className="botao-acao disabled:opacity-50" disabled={desativado || estado.aPensar || !texto.trim()}>
          {estado.aPensar ? t('aMontar') : t('montar')}
        </button>
      </div>

      {!texto && !estado.mudou && (
        <div className="mt-3 space-y-1.5">
          {EXEMPLOS.map(chave => t(`exemplos.${chave}`, { titulo: titulo || t('novo') })).map(e => (
            <button key={e} type="button" onClick={() => setTexto(e)} disabled={desativado}
              className="block w-full rounded-lg bg-papel px-2.5 py-1.5 text-left text-xs text-tinta-2 transition hover:bg-mosaico hover:text-tinta">
              {e}
            </button>
          ))}
        </div>
      )}

      <div aria-live="polite">
        {estado.erro && <p className="mt-3 text-sm text-ecgm-r">{estado.erro}</p>}
        {estado.mudou && (
          <div className="mt-3 rounded-lg border border-linha bg-papel px-3 py-2.5 text-sm">
            {estado.mudou.length ? (
              <>
                <p className="font-medium text-tinta">{t('ficouAssim')}</p>
                <ul className="mt-1 list-inside list-disc text-tinta-2">
                  {estado.mudou.map(m => <li key={m}>{m}</li>)}
                </ul>
              </>
            ) : (
              <p className="text-tinta-2">{t('nadaMudou')}</p>
            )}
            {estado.falta && (
              <p className="mt-1.5 text-tinta-2"><span className="font-medium text-tinta">{t('naoConsegue')}</span> {estado.falta}.</p>
            )}
            {estado.ignorados.length > 0 && (
              <p className="mt-1.5 text-tinta-2">{t('naoEncontrei', { lista: estado.ignorados.join(', ') })}</p>
            )}
            {podeDesfazer && (
              <button type="button" onClick={() => { onDesfazer(); setEstado({}); }} className="botao mt-2 h-8 text-[13px]">
                {t('desfazer')}
              </button>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
