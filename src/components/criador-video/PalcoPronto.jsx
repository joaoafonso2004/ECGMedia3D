'use client';

/**
 * A pré-visualização de uma cena pronta: o estúdio do Blender (lib/estudios) com o modelo,
 * desenhado com o three.js, sem o React Three Fiber da cena livre. A animação do Blender
 * (150 imagens) é esticada pela duração do vídeo. Para a gravação, dá o mesmo acesso que a
 * Cena (onCriada): o renderer, a câmara e advance(), que desenha o instante do relógio.
 */

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import * as THREE from 'three';
import { QUADROS, abrirPalco } from '@/lib/estudios/palco';
import { criarMedidor, degrauAtual, densidade as densidadeCerta } from '@/lib/qualidadeAutomatica';
import { clipesUsados } from '@/lib/sequenciaAnimacao';
import { avancar, instanteDo } from './relogio';

/**
 * estudio: { id, cor, nome, texto, luz? } (lib/cenaVideo.js)
 * modelo:  { url, rotacao: [x, y, z] em graus }
 * clipe:   a animação do ficheiro que o modelo toca (-1 = nenhuma), e `seguintes` as que vêm depois dela
 * formato: '16:9', '9:16'… a câmara afasta-se conforme o formato, por isso muda-lo abre o estúdio outra vez
 * relogio: o mesmo ref que a linha do tempo e a gravação usam (relogio.js)
 */
export default function PalcoPronto({ estudio, modelo, clipe, seguintes, formato, duracao, relogio, textosPost, som, onCriada, onPronto, onErro }) {
  const caixa = useRef(null);
  const palco = useRef(null);
  const tempo = useRef(duracao);
  const batida = useRef(som);
  const t = useTranslations('criador.palco');
  const [pronto, setPronto] = useState(false);
  const { url } = modelo;
  const rotacao = modelo.rotacao.join(',');
  // O estúdio só se monta outra vez quando mudam as animações usadas; a ordem e os instantes mudam logo
  const usados = clipesUsados(clipe, seguintes).join(',');
  const animacoes = useRef({ clipe, seguintes });
  useEffect(() => { animacoes.current = { clipe, seguintes }; }, [clipe, seguintes]);

  useEffect(() => { tempo.current = duracao; }, [duracao]);
  useEffect(() => { batida.current = som; }, [som]);

  useEffect(() => {
    // Um canvas novo de cada vez: o contexto WebGL do anterior fica perdido ao sair
    const canvas = document.createElement('canvas');
    canvas.className = 'block h-full w-full';
    caixa.current.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    // O estúdio é pesado: no ecrã, 1,5 chega, e baixa num aparelho que não acompanhe
    const naDensidade = degrau => densidadeCerta(window.devicePixelRatio, 1.5, degrau);
    let densidade = naDensidade(degrauAtual());
    const medir = criarMedidor(degrau => { densidade = naDensidade(degrau); });
    renderer.setPixelRatio(densidade);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    let ativo = true, aDesenhar = true, pedido = 0, antes = performance.now();
    const quadro = t => 1 + (QUADROS - 1) * Math.min(1, t / Math.max(tempo.current, 0.1));

    function imagem(agora) {
      pedido = requestAnimationFrame(imagem);
      if (!aDesenhar || !palco.current) return;
      medir(document.hasFocus() ? (agora - antes) / 1000 : 0);
      avancar(relogio.current, (agora - antes) / 1000);
      antes = agora;
      if (canvas.width !== Math.round(canvas.clientWidth * densidade) || canvas.height !== Math.round(canvas.clientHeight * densidade)) {
        renderer.setPixelRatio(densidade);
        renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
      }
      const t = relogio.current.t;
      palco.current.desenhar(quadro(t), batida.current?.(t), tempo.current);
    }

    abrirPalco({ renderer, estudio: estudio.id, url, rotacao: rotacao.split(',').map(Number), ...animacoes.current, previa: true })
      .then(p => {
        if (!ativo) { p.dispose(); return; }
        palco.current = p;
        setPronto(true);
        // O mesmo acesso que o React Three Fiber dá à gravação (exportar.js)
        const estado = {
          gl: renderer,
          camera: p.camera,
          get size() { return { width: canvas.clientWidth, height: canvas.clientHeight }; },
          advance: () => {
            const t = instanteDo(relogio);
            p.desenhar(quadro(t), batida.current?.(t), tempo.current);
          },
          setFrameloop: v => {
            aDesenhar = v !== 'never';
            p.mudar({ gravar: !aDesenhar });
            antes = performance.now();
          },
          invalidate: () => {},
        };
        onCriada?.(() => estado);
        onPronto?.(url, p.clipes);
        pedido = requestAnimationFrame(imagem);
      })
      .catch(() => { if (ativo) onErro?.(url); });

    return () => {
      ativo = false;
      cancelAnimationFrame(pedido);
      onCriada?.(null);
      palco.current?.dispose();
      palco.current = null;
      setPronto(false);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [estudio.id, url, rotacao, usados, formato, relogio, onCriada, onPronto, onErro]);

  useEffect(() => {
    if (pronto) palco.current?.mudar({ animacoes: { clipe, seguintes } });
  }, [pronto, clipe, seguintes]);

  // Os ajustes ao estúdio mudam sem montar o estúdio outra vez
  useEffect(() => {
    if (pronto) palco.current?.mudar({ estilo: estudio.estilo, luz: estudio.luz });
  }, [pronto, estudio.estilo, estudio.luz]);

  useEffect(() => {
    if (pronto) palco.current?.mudar({ cor: estudio.cor });
  }, [pronto, estudio.cor]);

  useEffect(() => {
    // O que a pessoa escreveu; o resto vem da entidade (textosDoPost)
    if (!pronto || estudio.id !== 'post') return;
    const post = { ...textosPost };
    if (estudio.nome?.trim()) post.nome = estudio.nome.trim();
    if (estudio.subtitulo?.trim()) post.subtitulo = estudio.subtitulo.trim();
    if (estudio.texto?.trim()) post.texto = estudio.texto.trim();
    palco.current?.mudar({ post });
  }, [pronto, estudio.id, estudio.nome, estudio.subtitulo, estudio.texto, textosPost]);

  return (
    <>
      <div ref={caixa} className="h-full w-full" />
      {!pronto && (
        <p className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded-lg bg-black/60 px-3 py-2 text-sm text-white">
          {t('aPreparar')}
        </p>
      )}
    </>
  );
}
