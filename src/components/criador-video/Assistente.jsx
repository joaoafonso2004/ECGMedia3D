'use client';

/**
 * Caixa do assistente no criador de vídeo: a pessoa escreve o que quer e o
 * assistente monta a cena (rota /api/assistente-video). Mostra o que mudou e
 * deixa desfazer. Não aparece se o servidor não tiver o assistente
 * configurado.
 */

import { useEffect, useState } from 'react';
import { MAX_PEDIDO, aplicarMudancas, resumoDasMudancas } from '@/lib/assistente';
import { inputCls } from '@/components/tipos/ui';

/** Os pedidos de exemplo; o título é o nome da entidade de quem usa o criador */
const exemplos = titulo => [
  'Cinco cópias do modelo a saltar em onda, com confetes e a câmara a dar a volta',
  `O modelo cai do céu, abre-se em peças e aparece o título ${titulo || 'NOVO'} em letras de metal`,
  'Formato TikTok, 10 segundos, o modelo em raio-X a dançar com uma batida',
];

/**
 * cena:       a cena neste momento, para pedidos como "mais devagar"
 * biblioteca: [{ id, nome }] dos modelos que se podem usar
 * onCena(nova): aplica a cena montada
 * podeDesfazer / onDesfazer: voltar ao que estava antes da última resposta
 * onDisponivel(sim): diz se o assistente aparece (sem configuração no servidor, não aparece)
 * titulo:     o nome da entidade, para um dos exemplos
 */
export default function Assistente({ cena, biblioteca, onCena, podeDesfazer, onDesfazer, onDisponivel, desativado, titulo }) {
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
        setEstado({ erro: corpo.erro ?? 'O assistente falhou. Monta a cena à mão.' });
        return;
      }
      const { cena: nova, ignorados } = aplicarMudancas(cena, corpo.mudancas, biblioteca);
      const mudou = resumoDasMudancas(cena, nova);
      if (mudou.length) onCena(nova);
      setEstado({ mudou, ignorados, falta: corpo.falta ?? null });
    } catch {
      setEstado({ erro: 'Sem ligação ao assistente. Monta a cena à mão.' });
    }
  }

  return (
    <form onSubmit={enviar} className="rounded-xl border border-linha bg-superficie p-4">
      <label htmlFor="assistente-pedido" className="text-[11px] font-semibold uppercase tracking-widest text-cinza">
        Assistente
      </label>
      <p className="mt-1 text-xs text-cinza">Escreve o vídeo que imaginas e a cena é montada. Depois podes continuar a pedir, ou mudar à mão.</p>
      <textarea
        id="assistente-pedido"
        value={texto}
        onChange={e => setTexto(e.target.value.slice(0, MAX_PEDIDO))}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) enviar(e); }}
        rows={3}
        disabled={desativado}
        placeholder="Por exemplo: a cadeira a rodar devagar, formato TikTok, 8 segundos, fundo escuro"
        className={`${inputCls} mt-3 resize-none`}
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-cinza/80">{texto.length}/{MAX_PEDIDO}</span>
        <button type="submit" className="botao-acao disabled:opacity-50" disabled={desativado || estado.aPensar || !texto.trim()}>
          {estado.aPensar ? 'A montar…' : 'Montar a cena'}
        </button>
      </div>

      {!texto && !estado.mudou && (
        <div className="mt-3 space-y-1.5">
          {exemplos(titulo).map(e => (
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
                <p className="font-medium text-tinta">Ficou assim:</p>
                <ul className="mt-1 list-inside list-disc text-tinta-2">
                  {estado.mudou.map(m => <li key={m}>{m}</li>)}
                </ul>
              </>
            ) : (
              <p className="text-tinta-2">Não ficou nada para mudar. Diz, por exemplo, que modelo queres, o que ele faz e como é o fundo.</p>
            )}
            {estado.falta && (
              <p className="mt-1.5 text-tinta-2"><span className="font-medium text-tinta">O criador não consegue fazer:</span> {estado.falta}.</p>
            )}
            {estado.ignorados.length > 0 && (
              <p className="mt-1.5 text-tinta-2">Não encontrei na biblioteca: {estado.ignorados.join(', ')}.</p>
            )}
            {podeDesfazer && (
              <button type="button" onClick={() => { onDesfazer(); setEstado({}); }} className="botao mt-2 h-8 text-[13px]">
                Desfazer
              </button>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
