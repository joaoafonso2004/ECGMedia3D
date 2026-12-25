'use client';

/** O estilo do vídeo num estúdio: fundo, cor, movimento, transição e legenda. */

import { useTranslations } from 'next-intl';
import PresetsGuardados from './PresetsGuardados';
import { inputCls } from '@/components/tipos/ui';
import { CORES, ESTILO_BASE, ESTILOS, FUNDOS, LEGENDAS, MOVIMENTOS, POSICOES, TRANSICOES, normalizarEstilo } from '@/lib/estudios/estilos';
import { Abrir, Deslizador, Escolha } from './controlos';
import { useOpcoes } from './textos';

// grupo: onde estão os nomes das opções, em criador.opcoes
const CAMPOS = [
  { campo: 'fundo', opcoes: FUNDOS, grupo: 'fundos', parte: 'cenario' },
  { campo: 'movimento', opcoes: MOVIMENTOS, grupo: 'movEstudio', parte: 'camara' },
  { campo: 'cor', opcoes: CORES, grupo: 'cores', parte: 'cenario' },
  { campo: 'transicao', opcoes: TRANSICOES, grupo: 'transEstudio', parte: 'camara' },
  { campo: 'legenda', opcoes: LEGENDAS, grupo: 'legendas' },
];

export default function EstiloVideo({ estilo, onMudar, desativado, parte }) {
  const t = useTranslations('criador.estilo');
  const nomes = useOpcoes();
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
        <div role="group" aria-label={t('predefinicoes')} className="grid grid-cols-2 gap-2">
          {nomes.lista('estilos', ESTILOS).map(({ valor, rotulo, descricao, opcoes, amostra }) => (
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
        {CAMPOS.filter(c => !parte || parte === c.parte).map(({ campo, opcoes, grupo }) => (
          <Escolha key={campo} rotulo={t(`campos.${campo}`)} valor={atual[campo]} opcoes={nomes.lista(grupo, opcoes)} desativado={desativado}
            onChange={valor => alterar(campo, valor)} />
        ))}
        {!parte && (
          <>
            <label className="block space-y-1.5 text-xs font-medium text-cinza">
              <span>{t('titulo')}</span>
              <input className={inputCls} type="text" maxLength={60} value={atual.titulo} disabled={desativado}
                onChange={e => alterar('titulo', e.target.value, true)} />
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-cinza">
              <span>{t('autor')}</span>
              <input className={inputCls} type="text" maxLength={42} value={atual.autor} disabled={desativado}
                onChange={e => alterar('autor', e.target.value, true)} />
            </label>
          </>
        )}
      </div>
      {!parte && (atual.legenda === 'entrada' || atual.legenda === 'creditos') && (
        <p className="text-xs text-tinta-2">{t(atual.legenda === 'entrada' ? 'primeiroTerco' : 'ultimoTerco')}</p>
      )}
      {(!parte || parte === 'cenario') && deslizador('intensidade', t('intensidade'), 0, 100)}
      <Abrir titulo={t('ajustes')}>
        {(!parte || parte === 'cenario') && (
          <>
            <label className="flex items-center justify-between gap-2 text-xs font-medium text-cinza">
              <span>{t('corEfeito')}</span>
              <input className="h-8 w-12 rounded border border-linha bg-papel" type="color" value={atual.tom} disabled={desativado}
                onChange={e => alterar('tom', e.target.value, true)} />
            </label>
            {deslizador('velocidade', t('velocidade'), 25, 200)}
          </>
        )}
        {(!parte || parte === 'camara') && (
          <>
            {deslizador('forca', t('forca'), 0, 100)}
            {deslizador('duracao', t('duracao'), 5, 30)}
          </>
        )}
        {!parte && (
          <>
            <label className="flex items-center justify-between gap-2 text-xs font-medium text-cinza">
              <span>{t('corTexto')}</span>
              <input className="h-8 w-12 rounded border border-linha bg-papel" type="color" value={atual.corTexto} disabled={desativado}
                onChange={e => alterar('corTexto', e.target.value, true)} />
            </label>
            <Escolha rotulo={t('posicao')} valor={atual.posicao} opcoes={nomes.lista('posicoes', POSICOES)} desativado={desativado}
              onChange={valor => alterar('posicao', valor)} />
            {deslizador('tamanho', t('tamanho'), 60, 140)}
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
