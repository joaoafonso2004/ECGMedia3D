'use client';

import PresetsGuardados from './PresetsGuardados';
import { inputCls } from '@/components/tipos/ui';
import { CORES, ESTILO_BASE, ESTILOS, FUNDOS, LEGENDAS, MOVIMENTOS, POSICOES, TRANSICOES, normalizarEstilo } from '@/lib/estudios/estilos';
import { Abrir, Deslizador, Escolha } from './controlos';

const CAMPOS = [
  { campo: 'fundo', rotulo: 'Fundo', opcoes: FUNDOS, parte: 'cenario' },
  { campo: 'movimento', rotulo: 'Movimento da câmara', opcoes: MOVIMENTOS, parte: 'camara' },
  { campo: 'cor', rotulo: 'Tratamento de cor', opcoes: CORES, parte: 'cenario' },
  { campo: 'transicao', rotulo: 'Transição', opcoes: TRANSICOES, parte: 'camara' },
  { campo: 'legenda', rotulo: 'Estilo do texto', opcoes: LEGENDAS },
];

export default function EstiloVideo({ estilo, onMudar, desativado, parte }) {
  const atual = { ...ESTILO_BASE, ...estilo };
  const selecionado = ESTILOS.find(({ opcoes }) =>
    Object.entries(opcoes).every(([campo, valor]) => atual[campo] === valor));
  const alterar = (campo, valor, seguido = false) => {
    const autoLegenda = (campo === 'titulo' || campo === 'autor') && valor.trim() && atual.legenda === 'nenhuma';
    onMudar({ ...atual, [campo]: valor, ...(autoLegenda && { legenda: 'faixa' }) }, seguido ? `estilo-${campo}` : undefined);
  };
  const aplicar = opcoes => onMudar({ ...ESTILO_BASE, ...opcoes, titulo: atual.titulo, autor: atual.autor,
    animacao: opcoes?.animacao ?? atual.animacao, dancar: opcoes?.dancar ?? atual.dancar,
  });

  function deslizador(campo, rotulo, min, max) {
    return <Deslizador rotulo={rotulo} valor={atual[campo]} uso={[min, max]} passo={1} unidade="%"
      desativado={desativado} onChange={valor => alterar(campo, valor, true)} />;
  }

  return (
    <div className="space-y-4">
      {!parte && (
        <div role="group" aria-label="Predefinições de vídeo" className="grid grid-cols-2 gap-2">
          {ESTILOS.map(({ valor, rotulo, descricao, opcoes, amostra }) => (
            <button key={valor} type="button" aria-pressed={selecionado?.valor === valor} disabled={desativado}
              onClick={() => aplicar(opcoes)}
              className="min-w-0 overflow-hidden rounded-lg border border-linha bg-papel text-left transition hover:border-tinta-2 aria-pressed:border-acao aria-pressed:ring-1 aria-pressed:ring-acao disabled:opacity-50">
              <span aria-hidden className="block h-9 bg-mosaico" style={{ background: amostra }} />
              <span className="block px-2 py-1.5">
                <span className="block text-xs font-semibold text-tinta">{rotulo}</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-cinza">{descricao}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
        {CAMPOS.filter(c => !parte || parte === c.parte).map(({ campo, rotulo, opcoes }) => (
          <Escolha key={campo} rotulo={rotulo} valor={atual[campo]} opcoes={opcoes} desativado={desativado}
            onChange={valor => alterar(campo, valor)} />
        ))}
        {!parte && (
          <>
            <label className="block space-y-1.5 text-xs font-medium text-cinza">
              <span>Título</span>
              <input className={inputCls} type="text" maxLength={60} value={atual.titulo} disabled={desativado}
                onChange={e => alterar('titulo', e.target.value, true)} />
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-cinza">
              <span>Autor</span>
              <input className={inputCls} type="text" maxLength={42} value={atual.autor} disabled={desativado}
                onChange={e => alterar('autor', e.target.value, true)} />
            </label>
          </>
        )}
      </div>
      {!parte && (atual.legenda === 'entrada' || atual.legenda === 'creditos') && (
        <p className="text-xs text-tinta-2">{atual.legenda === 'entrada'
          ? 'O título e o autor aparecem no primeiro terço do vídeo.'
          : 'O título e o autor aparecem no último terço do vídeo.'}</p>
      )}
      {(!parte || parte === 'cenario') && deslizador('intensidade', 'Intensidade do fundo e da cor', 0, 100)}
      <Abrir titulo="Ajustes finos">
        {(!parte || parte === 'cenario') && (
          <>
            <label className="flex items-center justify-between gap-2 text-xs font-medium text-cinza">
              <span>Cor do efeito e do traço</span>
              <input className="h-8 w-12 rounded border border-linha bg-papel" type="color" value={atual.tom} disabled={desativado}
                onChange={e => alterar('tom', e.target.value, true)} />
            </label>
            {deslizador('velocidade', 'Velocidade do fundo', 25, 200)}
          </>
        )}
        {(!parte || parte === 'camara') && (
          <>
            {deslizador('forca', 'Força do movimento', 0, 100)}
            {deslizador('duracao', 'Duração da transição', 5, 30)}
          </>
        )}
        {!parte && (
          <>
            <label className="flex items-center justify-between gap-2 text-xs font-medium text-cinza">
              <span>Cor do texto</span>
              <input className="h-8 w-12 rounded border border-linha bg-papel" type="color" value={atual.corTexto} disabled={desativado}
                onChange={e => alterar('corTexto', e.target.value, true)} />
            </label>
            <Escolha rotulo="Posição do texto" valor={atual.posicao} opcoes={POSICOES} desativado={desativado}
              onChange={valor => alterar('posicao', valor)} />
            {deslizador('tamanho', 'Tamanho do texto', 60, 140)}
          </>
        )}
      </Abrir>
      {!parte && (
        <PresetsGuardados tipo="estilo" desativado={desativado}
          obter={() => normalizarEstilo({ ...atual, titulo: '', autor: '' }) ?? ESTILO_BASE}
          aplicar={opcoes => aplicar(normalizarEstilo(opcoes))} />
      )}
    </div>
  );
}
