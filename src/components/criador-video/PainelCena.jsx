'use client';

/** O cenário e o ficheiro de vídeo do criador: o que é da cena toda e não de um objeto. */

import { CHAOS, LIMITES, LUZES, MUSICAS, PARTICULAS, CANAIS, comChao, normalizarAmbiente, normalizarVideo } from '@/lib/cenaVideo';
import { FICHEIROS, FORMATOS, FPS_POSSIVEIS, RESOLUCOES } from '@/lib/criadorVideo';
import { intervaloDaMusica } from '@/lib/excertoMusica';
import { Campo, inputCls } from '@/components/tipos/ui';
import { Cor, Deslizador, Escolha, Fichas, Opcoes, Seccao, ficheiroCls } from './controlos';

/** tipoFundo: 'cor' | 'imagem' | 'video'; media: o ficheiro escolhido para esse tipo, ou null */
export function PainelCenario({ cena, onMudar, tipoFundo, onTipoFundo, media, onFicheiroFundo, desativado }) {
  const { ambiente } = cena;
  const mudar = (campo, valor, chave) => onMudar(c => ({ ...c, ambiente: normalizarAmbiente({ [campo]: valor }, c.ambiente) }), chave);
  return (
    <>
      <Seccao titulo="Fundo">
        <Opcoes rotulo="Tipo de fundo" valor={tipoFundo} desativado={desativado} onChange={onTipoFundo}
          opcoes={[{ valor: 'cor', rotulo: 'Cor' }, { valor: 'imagem', rotulo: 'Imagem' }, { valor: 'video', rotulo: 'Vídeo' }]} />
        {tipoFundo === 'cor' ? (
          <>
            <Cor rotulo={ambiente.cor2 ? 'Em cima' : 'Cor'} valor={ambiente.cor} onChange={v => mudar('cor', v, 'cor')} desativado={desativado} />
            {ambiente.cor2 ? (
              <Cor rotulo="Em baixo" valor={ambiente.cor2} onChange={v => mudar('cor2', v, 'cor2')} desativado={desativado}>
                <button type="button" className="ml-auto text-xs text-cinza underline hover:text-tinta" disabled={desativado} onClick={() => mudar('cor2', null)}>Tirar</button>
              </Cor>
            ) : (
              <button type="button" className="text-xs text-acao underline" disabled={desativado} onClick={() => mudar('cor2', '#2a8f9b')}>+ Segunda cor (degradê)</button>
            )}
          </>
        ) : (
          <Campo rotulo={tipoFundo === 'imagem' ? 'Imagem (JPG, PNG)' : 'Vídeo (MP4, WebM)'} htmlFor="criador-fundo"
            ajuda={media ? `${media.nome} · preenche o vídeo todo; o que sobra é cortado.` : 'Enquanto não escolheres, fica a cor.'}>
            <input id="criador-fundo" type="file" disabled={desativado} className={ficheiroCls}
              accept={tipoFundo === 'imagem' ? 'image/png,image/jpeg,image/webp' : 'video/mp4,video/webm'}
              onChange={e => { onFicheiroFundo(e.target.files?.[0]); e.target.value = ''; }} />
          </Campo>
        )}
      </Seccao>

      <Seccao titulo="Luz">
        <Fichas rotulo="Luz" opcoes={LUZES} valor={ambiente.luz} onChange={v => mudar('luz', v)} desativado={desativado} />
        <Deslizador rotulo="Força da luz" unidade="×" valor={ambiente.intensidade} uso={[LIMITES.intensidade.min, LIMITES.intensidade.max]} passo={0.05}
          onChange={v => mudar('intensidade', v, 'intensidade')} desativado={desativado} />
      </Seccao>

      <Seccao titulo="Chão">
        <Opcoes rotulo="Chão" valor={ambiente.chao} opcoes={CHAOS} onChange={v => onMudar(c => comChao(c, v))} desativado={desativado} />
        {ambiente.chao !== 'nenhum' && (
          <Deslizador rotulo="Altura do chão" valor={ambiente.alturaChao} uso={[-6, 2]} min={CANAIS.y.min} max={CANAIS.y.max} passo={0.1}
            onChange={v => mudar('alturaChao', v, 'alturaChao')} desativado={desativado} />
        )}
      </Seccao>

      <Seccao titulo="No ar">
        <Fichas rotulo="Partículas" opcoes={PARTICULAS} valor={ambiente.particulas} onChange={v => mudar('particulas', v)} desativado={desativado} />
      </Seccao>
    </>
  );
}

function Excerto({ cena, som, onMudar, onOuvir, desativado, aPreparar }) {
  const total = som.buffer.duration;
  const { inicio, fim, duracao, minimo } = intervaloDaMusica(cena.musicaInicio, cena.musicaFim, total);
  const segundos = n => `${n.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} s`;
  return (
    <div className="space-y-3 rounded-lg border border-linha bg-papel p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="font-medium text-tinta">Excerto da música</p>
        <p className="tabular-nums text-cinza">{segundos(duracao)} de {segundos(total)}</p>
      </div>
      <div aria-hidden className="relative h-2 rounded-full bg-mosaico-2">
        <div className="absolute inset-y-0 rounded-full bg-acao"
          style={{ left: `${100 * inicio / total}%`, right: `${100 * (1 - fim / total)}%` }} />
      </div>
      <Deslizador rotulo="Início do excerto" valor={inicio} uso={[0, Math.max(0, fim - minimo)]} unidade="s" passo={0.01}
        onChange={v => onMudar(c => ({ ...c, musicaInicio: v }), 'musica-inicio')} desativado={desativado || total <= minimo} />
      <Deslizador rotulo="Fim do excerto" valor={fim} uso={[Math.min(total, inicio + minimo), total]} unidade="s" passo={0.01}
        onChange={v => onMudar(c => ({ ...c, musicaFim: v >= total - 0.01 ? null : v }), 'musica-fim')} desativado={desativado || total <= minimo} />
      <label className="flex items-start gap-2 text-xs text-tinta-2">
        <input type="checkbox" className="accent-acao" checked={cena.musicaRepete} disabled={desativado}
          onChange={e => onMudar(c => ({ ...c, musicaRepete: e.target.checked }))} />
        Repetir o excerto até ao fim do vídeo
      </label>
      <button type="button" className="botao h-8 px-3 text-xs" onClick={onOuvir} disabled={desativado || aPreparar}>Ouvir desde o início do vídeo</button>
    </div>
  );
}

export function PainelVideo({ cena, onMudar, onDuracao, saida, sugestaoTitulo, som, onFicheiroSom, onOuvir, aPreparar, aAbrirSom, erroSom, desativado }) {
  const mudar = (campo, valor, chave) => onMudar(c => ({ ...c, ...normalizarVideo({ [campo]: valor }) }), chave);
  const gif = cena.ficheiro === 'gif';
  return (
    <>
      <Seccao titulo="Vídeo">
        <Escolha id="criador-formato" rotulo="Formato" valor={cena.formato} opcoes={FORMATOS} onChange={v => mudar('formato', v)} desativado={desativado} />
        <Deslizador rotulo="Duração do vídeo" unidade="s" valor={cena.duracao} uso={[LIMITES.duracao.min, LIMITES.duracao.max]} passo={0.1}
          onChange={onDuracao} desativado={desativado} />
        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-tinta-2">
          <input type="checkbox" checked={cena.ciclo} disabled={desativado} onChange={e => mudar('ciclo', e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-acao" />
          <span>Ciclo perfeito <span className="block text-xs text-cinza">Os movimentos que se repetem acabam onde começaram, para o vídeo tocar sem fim.</span></span>
        </label>
      </Seccao>

      <Seccao titulo="Música">
        <Fichas rotulo="Música" opcoes={MUSICAS} valor={cena.musica} onChange={v => mudar('musica', v)} desativado={desativado} />
        {cena.musica === 'ficheiro' && (
          <>
            <label className="botao h-8 cursor-pointer px-3 text-xs focus-within:outline-2 focus-within:outline-acao">
              {som ? 'Trocar ficheiro de som' : 'Escolher ficheiro de som'}
              <input type="file" accept="audio/*,.mp3,.wav,.m4a" className="sr-only" disabled={desativado}
                onChange={e => { onFicheiroSom(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <p className="break-words text-xs text-cinza" role="status">{aAbrirSom ? 'A abrir o ficheiro de som…' : som?.nome ?? 'MP3, WAV ou M4A'}</p>
            {som && <Excerto cena={cena} som={som} onMudar={onMudar} onOuvir={onOuvir} desativado={desativado} aPreparar={aPreparar || aAbrirSom} />}
          </>
        )}
        {aPreparar && <p role="status" className="text-xs text-cinza">A preparar a música…</p>}
        {erroSom && <p role="alert" className="text-xs text-ecgm-r">{erroSom}</p>}
        {cena.musica !== 'nenhuma' && (
          <>
            <Deslizador rotulo="Volume" valor={cena.volume * 100} uso={[0, 100]} unidade="%" passo={5} onChange={v => mudar('volume', v / 100, 'volume')} desativado={desativado} />
            <p className="text-xs text-cinza">
              {gif ? 'O GIF não tem som. Escolhe MP4 ou WebM para a música ir no vídeo.' : cena.estudio
                ? 'Em «Editar movimento 3D», escolhe Objeto 3D e ativa «Dançar com a música».'
                : 'No movimento do objeto, escolhe «Juntar um movimento» e depois «Dançar com a música».'}
            </p>
          </>
        )}
      </Seccao>

      <Seccao titulo="Ficheiro">
        <Opcoes rotulo="Tipo de ficheiro" valor={cena.ficheiro} desativado={desativado} onChange={v => mudar('ficheiro', v)} opcoes={FICHEIROS} />
        {gif ? (
          <p className="text-xs text-cinza">O GIF sai mais pequeno ({saida.largura} píxeis de largura) e sem tantas cores.</p>
        ) : (
          <>
            <Escolha id="criador-resolucao" rotulo="Qualidade" valor={cena.resolucao} opcoes={RESOLUCOES} onChange={v => mudar('resolucao', Number(v))} desativado={desativado} />
            <div>
              <p className="mb-1.5 text-xs font-medium text-cinza">Imagens por segundo</p>
              <Opcoes rotulo="Imagens por segundo" valor={cena.fps} onChange={v => mudar('fps', v)} desativado={desativado}
                opcoes={FPS_POSSIVEIS.map(n => ({ valor: n, rotulo: { 24: '24 · cinema', 30: '30', 60: '60 · fluido' }[n] }))} />
            </div>
          </>
        )}
        <Campo rotulo="Título (opcional)" htmlFor="criador-titulo" ajuda="Dá o nome ao ficheiro e ao trabalho guardado.">
          <input id="criador-titulo" className={inputCls} value={cena.titulo} maxLength={LIMITES.titulo} disabled={desativado}
            onChange={e => onMudar(c => ({ ...c, titulo: e.target.value }), 'titulo')} placeholder={sugestaoTitulo} />
        </Campo>
      </Seccao>
    </>
  );
}
