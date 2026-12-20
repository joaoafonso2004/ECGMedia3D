'use client';

/** O cenário e o ficheiro de vídeo do criador: o que é da cena toda e não de um objeto. */

import { useFormatter, useTranslations } from 'next-intl';
import { CHAOS, LIMITES, LUZES, MUSICAS, PARTICULAS, CANAIS, comChao, normalizarAmbiente, normalizarVideo } from '@/lib/cenaVideo';
import { FICHEIROS, FORMATOS, FPS_POSSIVEIS, RESOLUCOES } from '@/lib/criadorVideo';
import { intervaloDaMusica } from '@/lib/excertoMusica';
import { Campo, inputCls } from '@/components/tipos/ui';
import { Cor, Deslizador, Escolha, Fichas, Opcoes, Seccao, ficheiroCls } from './controlos';
import { useOpcoes } from './textos';

/** tipoFundo: 'cor' | 'imagem' | 'video'; media: o ficheiro escolhido para esse tipo, ou null */
export function PainelCenario({ cena, onMudar, tipoFundo, onTipoFundo, media, onFicheiroFundo, desativado }) {
  const t = useTranslations('criador.cena');
  const opcoes = useOpcoes();
  const { ambiente } = cena;
  const mudar = (campo, valor, chave) => onMudar(c => ({ ...c, ambiente: normalizarAmbiente({ [campo]: valor }, c.ambiente) }), chave);
  return (
    <>
      <Seccao titulo={t('fundo')}>
        <Opcoes rotulo={t('tipoFundo')} valor={tipoFundo} desativado={desativado} onChange={onTipoFundo}
          opcoes={['cor', 'imagem', 'video'].map(valor => ({ valor, rotulo: t(`tiposFundo.${valor}`) }))} />
        {tipoFundo === 'cor' ? (
          <>
            <Cor rotulo={ambiente.cor2 ? t('emCima') : t('cor')} valor={ambiente.cor} onChange={v => mudar('cor', v, 'cor')} desativado={desativado} />
            {ambiente.cor2 ? (
              <Cor rotulo={t('emBaixo')} valor={ambiente.cor2} onChange={v => mudar('cor2', v, 'cor2')} desativado={desativado}>
                <button type="button" className="ml-auto text-xs text-cinza underline hover:text-tinta" disabled={desativado} onClick={() => mudar('cor2', null)}>{t('tirar')}</button>
              </Cor>
            ) : (
              <button type="button" className="text-xs text-acao underline" disabled={desativado} onClick={() => mudar('cor2', '#2a8f9b')}>{t('segundaCor')}</button>
            )}
          </>
        ) : (
          <Campo rotulo={tipoFundo === 'imagem' ? t('ficheiroImagem') : t('ficheiroVideo')} htmlFor="criador-fundo"
            ajuda={media ? t('preenche', { nome: media.nome }) : t('semFicheiro')}>
            <input id="criador-fundo" type="file" disabled={desativado} className={ficheiroCls}
              accept={tipoFundo === 'imagem' ? 'image/png,image/jpeg,image/webp' : 'video/mp4,video/webm'}
              onChange={e => { onFicheiroFundo(e.target.files?.[0]); e.target.value = ''; }} />
          </Campo>
        )}
      </Seccao>

      <Seccao titulo={t('luz')}>
        <Fichas rotulo={t('luz')} opcoes={opcoes.lista('luzes', LUZES)} valor={ambiente.luz} onChange={v => mudar('luz', v)} desativado={desativado} />
        <Deslizador rotulo={t('forcaLuz')} unidade="×" valor={ambiente.intensidade} uso={[LIMITES.intensidade.min, LIMITES.intensidade.max]} passo={0.05}
          onChange={v => mudar('intensidade', v, 'intensidade')} desativado={desativado} />
      </Seccao>

      <Seccao titulo={t('chao')}>
        <Opcoes rotulo={t('chao')} valor={ambiente.chao} opcoes={opcoes.lista('chaos', CHAOS)} onChange={v => onMudar(c => comChao(c, v))} desativado={desativado} />
        {ambiente.chao !== 'nenhum' && (
          <Deslizador rotulo={t('alturaChao')} valor={ambiente.alturaChao} uso={[-6, 2]} min={CANAIS.y.min} max={CANAIS.y.max} passo={0.1}
            onChange={v => mudar('alturaChao', v, 'alturaChao')} desativado={desativado} />
        )}
      </Seccao>

      <Seccao titulo={t('noAr')}>
        <Fichas rotulo={t('particulas')} opcoes={opcoes.lista('particulas', PARTICULAS)} valor={ambiente.particulas} onChange={v => mudar('particulas', v)} desativado={desativado} />
      </Seccao>
    </>
  );
}

function Excerto({ cena, som, onMudar, onOuvir, desativado, aPreparar }) {
  const total = som.buffer.duration;
  const { inicio, fim, duracao, minimo } = intervaloDaMusica(cena.musicaInicio, cena.musicaFim, total);
  const t = useTranslations('criador.cena');
  const formato = useFormatter();
  const segundos = n => `${formato.number(n, { maximumFractionDigits: 2 })} s`;
  return (
    <div className="space-y-3 rounded-lg border border-linha bg-papel p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="font-medium text-tinta">{t('excerto')}</p>
        <p className="tabular-nums text-cinza">{t('deTotal', { parte: segundos(duracao), total: segundos(total) })}</p>
      </div>
      <div aria-hidden className="relative h-2 rounded-full bg-mosaico-2">
        <div className="absolute inset-y-0 rounded-full bg-acao"
          style={{ left: `${100 * inicio / total}%`, right: `${100 * (1 - fim / total)}%` }} />
      </div>
      <Deslizador rotulo={t('inicioExcerto')} valor={inicio} uso={[0, Math.max(0, fim - minimo)]} unidade="s" passo={0.01}
        onChange={v => onMudar(c => ({ ...c, musicaInicio: v }), 'musica-inicio')} desativado={desativado || total <= minimo} />
      <Deslizador rotulo={t('fimExcerto')} valor={fim} uso={[Math.min(total, inicio + minimo), total]} unidade="s" passo={0.01}
        onChange={v => onMudar(c => ({ ...c, musicaFim: v >= total - 0.01 ? null : v }), 'musica-fim')} desativado={desativado || total <= minimo} />
      <label className="flex items-start gap-2 text-xs text-tinta-2">
        <input type="checkbox" className="accent-acao" checked={cena.musicaRepete} disabled={desativado}
          onChange={e => onMudar(c => ({ ...c, musicaRepete: e.target.checked }))} />
        {t('repetir')}
      </label>
      <button type="button" className="botao h-8 px-3 text-xs" onClick={onOuvir} disabled={desativado || aPreparar}>{t('ouvir')}</button>
    </div>
  );
}

export function PainelVideo({ cena, onMudar, onDuracao, saida, sugestaoTitulo, som, onFicheiroSom, onOuvir, aPreparar, aAbrirSom, erroSom, desativado }) {
  const t = useTranslations('criador.cena');
  const opcoes = useOpcoes();
  const mudar = (campo, valor, chave) => onMudar(c => ({ ...c, ...normalizarVideo({ [campo]: valor }) }), chave);
  const gif = cena.ficheiro === 'gif';
  return (
    <>
      <Seccao titulo={t('video')}>
        <Escolha id="criador-formato" rotulo={t('formato')} valor={cena.formato} opcoes={opcoes.lista('formatos', FORMATOS)} onChange={v => mudar('formato', v)} desativado={desativado} />
        <Deslizador rotulo={t('duracao')} unidade="s" valor={cena.duracao} uso={[LIMITES.duracao.min, LIMITES.duracao.max]} passo={0.1}
          onChange={onDuracao} desativado={desativado} />
        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-tinta-2">
          <input type="checkbox" checked={cena.ciclo} disabled={desativado} onChange={e => mudar('ciclo', e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-acao" />
          <span>{t('ciclo')} <span className="block text-xs text-cinza">{t('cicloAjuda')}</span></span>
        </label>
      </Seccao>

      <Seccao titulo={t('musica')}>
        <Fichas rotulo={t('musica')} opcoes={opcoes.lista('musicas', MUSICAS)} valor={cena.musica} onChange={v => mudar('musica', v)} desativado={desativado} />
        {cena.musica === 'ficheiro' && (
          <>
            <label className="botao h-8 cursor-pointer px-3 text-xs focus-within:outline-2 focus-within:outline-acao">
              {som ? t('trocarSom') : t('escolherSom')}
              <input type="file" accept="audio/*,.mp3,.wav,.m4a" className="sr-only" disabled={desativado}
                onChange={e => { onFicheiroSom(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <p className="break-words text-xs text-cinza" role="status">{aAbrirSom ? t('aAbrirSom') : som?.nome ?? t('formatosSom')}</p>
            {som && <Excerto cena={cena} som={som} onMudar={onMudar} onOuvir={onOuvir} desativado={desativado} aPreparar={aPreparar || aAbrirSom} />}
          </>
        )}
        {aPreparar && <p role="status" className="text-xs text-cinza">{t('aPreparar')}</p>}
        {erroSom && <p role="alert" className="text-xs text-ecgm-r">{erroSom}</p>}
        {cena.musica !== 'nenhuma' && (
          <>
            <Deslizador rotulo={t('volume')} valor={cena.volume * 100} uso={[0, 100]} unidade="%" passo={5} onChange={v => mudar('volume', v / 100, 'volume')} desativado={desativado} />
            <p className="text-xs text-cinza">
              {gif ? t('gifSemSom') : cena.estudio ? t('dancarEstudio') : t('dancarLivre')}
            </p>
          </>
        )}
      </Seccao>

      <Seccao titulo={t('ficheiro')}>
        <Opcoes rotulo={t('tipoFicheiro')} valor={cena.ficheiro} desativado={desativado} onChange={v => mudar('ficheiro', v)} opcoes={FICHEIROS} />
        {gif ? (
          <p className="text-xs text-cinza">{t('gifPequeno', { largura: saida.largura })}</p>
        ) : (
          <>
            <Escolha id="criador-resolucao" rotulo={t('qualidade')} valor={cena.resolucao} opcoes={opcoes.lista('resolucoes', RESOLUCOES)} onChange={v => mudar('resolucao', Number(v))} desativado={desativado} />
            <div>
              <p className="mb-1.5 text-xs font-medium text-cinza">{t('fps')}</p>
              <Opcoes rotulo={t('fps')} valor={cena.fps} onChange={v => mudar('fps', v)} desativado={desativado}
                opcoes={FPS_POSSIVEIS.map(n => ({ valor: n, rotulo: t(`fpsOpcoes.f${n}`) }))} />
            </div>
          </>
        )}
        <Campo rotulo={t('titulo')} htmlFor="criador-titulo" ajuda={t('tituloAjuda')}>
          <input id="criador-titulo" className={inputCls} value={cena.titulo} maxLength={LIMITES.titulo} disabled={desativado}
            onChange={e => onMudar(c => ({ ...c, titulo: e.target.value }), 'titulo')} placeholder={sugestaoTitulo} />
        </Campo>
      </Seccao>
    </>
  );
}
