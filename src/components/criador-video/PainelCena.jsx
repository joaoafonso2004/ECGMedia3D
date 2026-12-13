'use client';

/** O cenário e o ficheiro de vídeo do criador: o que é da cena toda e não de um objeto. */

import { CHAOS, LIMITES, LUZES, MUSICAS, PARTICULAS, CANAIS, comChao, normalizarAmbiente, normalizarVideo } from '@/lib/cenaVideo';
import { FICHEIROS, FORMATOS, FPS_POSSIVEIS, RESOLUCOES } from '@/lib/criadorVideo';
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

export function PainelVideo({ cena, onMudar, saida, sugestaoTitulo, nomeDoSom, onFicheiroSom, erroSom, desativado }) {
  const mudar = (campo, valor, chave) => onMudar(c => ({ ...c, ...normalizarVideo({ [campo]: valor }) }), chave);
  const gif = cena.ficheiro === 'gif';
  return (
    <>
      <Seccao titulo="Vídeo">
        <Escolha id="criador-formato" rotulo="Formato" valor={cena.formato} opcoes={FORMATOS} onChange={v => mudar('formato', v)} desativado={desativado} />
        <Deslizador rotulo="Duração" unidade="s" valor={cena.duracao} uso={[LIMITES.duracao.min, 30]} max={LIMITES.duracao.max} passo={0.5}
          onChange={v => mudar('duracao', v, 'duracao')} desativado={desativado} />
        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-tinta-2">
          <input type="checkbox" checked={cena.ciclo} disabled={desativado} onChange={e => mudar('ciclo', e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-acao" />
          <span>Ciclo perfeito <span className="block text-xs text-cinza">Os movimentos que se repetem acabam onde começaram, para o vídeo tocar sem fim.</span></span>
        </label>
      </Seccao>

      <Seccao titulo="Música">
        <Fichas rotulo="Música" opcoes={MUSICAS} valor={cena.musica} onChange={v => mudar('musica', v)} desativado={desativado} />
        {cena.musica === 'ficheiro' && (
          <Campo rotulo="Ficheiro de som (MP3, WAV, M4A)" htmlFor="criador-som" ajuda={nomeDoSom ? `${nomeDoSom} · se for mais curto do que o vídeo, repete-se.` : undefined}>
            <input id="criador-som" type="file" accept="audio/*" disabled={desativado} className={ficheiroCls}
              onChange={e => { onFicheiroSom(e.target.files?.[0]); e.target.value = ''; }} />
          </Campo>
        )}
        {erroSom && <p className="text-xs text-ecgm-r">{erroSom}</p>}
        {cena.musica !== 'nenhuma' && (
          <>
            <Deslizador rotulo="Volume" valor={cena.volume * 100} uso={[0, 100]} unidade="%" passo={5} onChange={v => mudar('volume', v / 100, 'volume')} desativado={desativado} />
            <p className="text-xs text-cinza">
              {gif ? 'O GIF não tem som. Escolhe MP4 ou WebM para a música ir no vídeo.' : 'Para um objeto mexer ao ritmo, junta-lhe o movimento «Dançar com a música».'}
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
