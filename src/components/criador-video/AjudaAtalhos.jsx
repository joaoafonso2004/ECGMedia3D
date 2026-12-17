'use client';

const ATALHOS = [
  ['G', 'Mover'],
  ['R', 'Rodar'],
  ['S', 'Escalar o objeto ou ajustar o zoom da câmara'],
  ['X / Y / Z', 'Restringir o movimento ou a rotação do objeto a um eixo'],
  ['Enter ou clique', 'Confirmar a transformação'],
  ['Esc ou clique direito', 'Cancelar a transformação. Esc também fecha esta ajuda'],
  ['Shift + D / Ctrl + D', 'Duplicar o objeto na cena livre'],
  ['X / Delete / Backspace', 'Retirar o objeto da cena livre'],
  ['I', 'Marcar um ponto no instante atual'],
  ['Arrastar uma ponta da barra', 'Mudar a duração do efeito, mantendo a velocidade'],
  ['Ctrl + arrastar uma ponta', 'Mudar a duração e adaptar a velocidade para conservar as poses inicial e final'],
  ['Espaço', 'Ver ou pausar'],
  ['Ctrl + Z', 'Anular'],
  ['Ctrl + Shift + Z / Ctrl + Y', 'Refazer'],
  ['Ctrl + S', 'Guardar a cena'],
  ['?', 'Mostrar os atalhos'],
];

export default function AjudaAtalhos({ ref }) {
  return (
    <dialog ref={ref} aria-labelledby="atalhos-criador-titulo"
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-linha bg-superficie p-5 text-tinta shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between gap-3">
        <h2 id="atalhos-criador-titulo" className="font-semibold">Atalhos do criador</h2>
        <form method="dialog">
          <button type="submit" className="botao h-8 px-3 text-xs" autoFocus>Fechar</button>
        </form>
      </div>
      <p className="mt-2 text-sm text-cinza">Seleciona o objeto ou a câmara, carrega em G, R ou S e move o rato. Também podes usar as setas.</p>
      <dl className="mt-3 divide-y divide-linha text-sm">
        {ATALHOS.map(([teclas, acao]) => (
          <div className="grid gap-1 py-1.5 sm:grid-cols-[12.5rem_1fr]" key={teclas}>
            <dt><kbd className="rounded border border-linha bg-papel px-1.5 py-0.5 text-xs text-tinta">{teclas}</kbd></dt>
            <dd className="text-tinta-2">{acao}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-cinza">No Mac, usa ⌘ onde diz Ctrl. Na câmara, usa os eixos X e Y. Mantém Shift ao usar as setas para fazer um ajuste mais fino.</p>
      <p className="mt-2 text-xs text-cinza">Nas pontas da linha de tempo, Ctrl também funciona com as setas. «Dançar com a música» continua a seguir o áudio.</p>
    </dialog>
  );
}
