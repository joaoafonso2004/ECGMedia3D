'use client';

/**
 * Caixa do assistente no criador de vídeo: a pessoa escreve o que quer e o
 * assistente preenche os campos (rota /api/assistente-video). Mostra o que
 * mudou e deixa desfazer. Não aparece se o servidor não tiver o assistente
 * configurado.
 */

import { useEffect, useState } from 'react';
import { MAX_PEDIDO } from '@/lib/assistente';
import { inputCls } from '@/components/tipos/ui';

const NOMES = {
  formato: 'o formato', animacao: 'a animação', velocidade: 'a velocidade', duracao: 'a duração',
  escala: 'a escala', corFundo: 'a cor do fundo', ficheiro: 'o tipo de ficheiro', titulo: 'o título', modelo: 'o modelo',
};

/**
 * onResposta({ campos, modelo, ignorados }) aplica a resposta e devolve a lista do que mudou.
 * podeDesfazer / onDesfazer: voltar ao que estava antes da última resposta.
 */
export default function Assistente({ titulosModelos, onResposta, podeDesfazer, onDesfazer, desativado }) {
  const [disponivel, setDisponivel] = useState(false);
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState({});

  useEffect(() => {
    let ativo = true;
    fetch('/api/assistente-video')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (ativo) setDisponivel(Boolean(d?.disponivel)); })
      .catch(() => {});
    return () => { ativo = false; };
  }, []);

  if (!disponivel) return null;

  async function enviar(e) {
    e.preventDefault();
    if (!texto.trim() || estado.aPensar) return;
    setEstado({ aPensar: true });
    try {
      const r = await fetch('/api/assistente-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedido: texto, modelos: titulosModelos }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        setEstado({ erro: corpo.erro ?? 'O assistente falhou. Preenche os campos à mão.' });
        return;
      }
      const mudou = onResposta(corpo);
      setEstado({ mudou, ignorados: corpo.ignorados ?? [] });
    } catch {
      setEstado({ erro: 'Sem ligação ao assistente. Preenche os campos à mão.' });
    }
  }

  const ignorados = (estado.ignorados ?? []).map(c => NOMES[c]).filter(Boolean);

  return (
    <form onSubmit={enviar} className="rounded-xl border border-linha bg-superficie p-4">
      <label htmlFor="assistente-pedido" className="text-[11px] font-semibold uppercase tracking-widest text-cinza">
        Assistente
      </label>
      <p className="mt-1 text-xs text-cinza">Escreve o vídeo que queres e os campos são preenchidos. Confirma na pré-visualização antes de gravar.</p>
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
          {estado.aPensar ? 'A preencher…' : 'Preencher campos'}
        </button>
      </div>

      <div aria-live="polite">
        {estado.erro && <p className="mt-3 text-sm text-ecgm-r">{estado.erro}</p>}
        {estado.mudou && (
          <div className="mt-3 rounded-lg border border-linha bg-papel px-3 py-2.5 text-sm">
            {estado.mudou.length ? (
              <>
                <p className="font-medium text-tinta">Mudou:</p>
                <ul className="mt-1 list-inside list-disc text-tinta-2">
                  {estado.mudou.map(m => <li key={m}>{m}</li>)}
                </ul>
              </>
            ) : (
              <p className="text-tinta-2">Não ficou nada para mudar. Diz, por exemplo, o formato, a animação ou a duração.</p>
            )}
            {ignorados.length > 0 && (
              <p className="mt-1.5 text-xs text-cinza">Ficou como estava: {ignorados.join(', ')} (o valor pedido não existe no criador).</p>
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
