'use client';

import { useRef, useState, useEffect } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useModelViewer, ancoraDoPalco } from '@/context/ModelViewerContext';
import { resolverTermos, ver, contar, aindaSem } from '@/lib/terminologia';
import { useToque } from '@/lib/useMedia';
import { tipoMedia } from '@/lib/media';
import { IconeCubo, IconeParar } from './Icones';

/**
 * Cartão de um módulo na página do programa.
 *
 * Em repouso mostra a imagem do módulo (ou o código, se não tiver imagem).
 * Computador: ao passar o rato, a imagem dá lugar ao modelo 3D, que anima dentro
 * do palco (só sai do cartão quando há vídeo de fundo). Telemóvel: não há rato,
 * por isso o modelo só aparece quando se toca em "Ver 3D"; "Parar" (ou o cartão
 * sair do ecrã) termina. Os dois modos usam o mesmo canvas WebGL partilhado.
 */
export default function DisciplinaCard({ disciplina, basePath = '', termos = null }) {
  const t = termos ?? resolverTermos();
  const texto = useTranslations('site.programa.cartao');
  const { activeModel, setActiveModel } = useModelViewer();
  const toque = useToque();
  const palcoRef = useRef(null);
  const videoRef = useRef(null);
  const [rato, setRato] = useState(false);

  const { id_modulo, nome, codigo, descricao, modulo_media, n_projetos, n_trabalhos } = disciplina;
  const id = String(id_modulo);

  /* Quanto conteúdo tem o módulo: a capa é do módulo, por isso aparece mesmo sem projetos.
     Sem contagens (n_projetos indefinido), o cartão mostra só "Ver projetos". */
  const comContagem = n_projetos != null;
  const vazio = comContagem && n_projetos === 0 && !n_trabalhos;
  const resumo = [
    n_projetos > 0 && contar(t.projeto, n_projetos),
    n_trabalhos > 0 && contar(t.trabalho, n_trabalhos),
  ].filter(Boolean).join(' · ');

  const media = modulo_media?.flatMap(mm => (mm.media_items ? [mm.media_items] : [])) ?? [];
  const comUrl = media.filter(mi => mi?.url);
  const glb = comUrl.find(mi => tipoMedia(mi) === 'modelo') ?? null;
  const video = comUrl.find(mi => tipoMedia(mi) === 'video') ?? null;
  const imagem = comUrl.find(mi => tipoMedia(mi) === 'imagem') ?? null;
  const breakout = Boolean(glb && video);

  const ativo = activeModel?.cardId === id; // o modelo deste cartão está no ecrã
  const animado = rato || ativo;
  const capaEscondida = animado && Boolean(glb || video); // a capa dá lugar ao 3D ou ao vídeo

  function mostrarModelo(modo) {
    if (!glb || !palcoRef.current) return;
    setActiveModel({
      url:           glb.url,
      escala:        glb.escala        ?? 10,
      offset_y:      glb.offset_y      ?? 0,
      animacao_tipo: glb.animacao_tipo ?? null,
      rotacao_x:     glb.rotacao_x     ?? 0,
      rotacao_y:     glb.rotacao_y     ?? 0,
      rotacao_z:     glb.rotacao_z     ?? 0,
      posicao_x:     glb.posicao_x     ?? 0,
      cardId:        id,
      modo,
      breakout,
      rect:          ancoraDoPalco(palcoRef.current, breakout, modo === 'toque'),
    });
  }

  const esconderModelo = () => setActiveModel(m => (m?.cardId === id ? null : m));

  /* Só o rato: num ecrã tátil, o toque também gera pointerenter e abriria o 3D antes de navegar */
  function entrar(e) {
    if (e.pointerType !== 'mouse') return;
    setRato(true);
    mostrarModelo('rato');
  }
  function sair(e) {
    if (e.pointerType !== 'mouse') return;
    setRato(false);
    esconderModelo();
  }

  /* O vídeo do módulo toca enquanto o cartão está animado */
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (animado) {
      v.play().catch(() => {});
    } else {
      v.pause();
      v.currentTime = 0;
    }
  }, [animado]);

  /* Ao sair da página, não deixa o modelo deste cartão no ecrã */
  useEffect(() => () => setActiveModel(m => (m?.cardId === id ? null : m)), [id, setActiveModel]);

  return (
    <article
      data-hover-card={id}
      onPointerEnter={entrar}
      onPointerLeave={sair}
      className={`group relative flex flex-col rounded-xl border bg-superficie transition-[border-color,box-shadow] duration-200
                  has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-acao/25
                  ${animado
                    ? 'border-tinta shadow-[0_14px_32px_-18px_rgb(11_9_4/0.45)]'
                    : 'border-linha hover:border-tinta'}`}
    >
      {/* Palco: onde o modelo 3D aparece */}
      <div ref={palcoRef} data-palco className="relative aspect-[16/10] overflow-hidden rounded-t-[11px] bg-mosaico">
        {imagem && (
          // eslint-disable-next-line @next/next/no-img-element -- imagens de vários domínios (Supabase, R2, links)
          <img
            src={imagem.url}
            alt=""
            loading="lazy"
            decoding="async"
            className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${capaEscondida ? 'opacity-0' : ''}`}
          />
        )}

        {video && (
          <video
            ref={videoRef}
            src={video.url}
            crossOrigin="anonymous"
            loop
            muted
            playsInline
            preload="none"
            className={`absolute inset-0 size-full object-cover transition-opacity duration-500 ${animado ? 'opacity-100' : 'opacity-0'}`}
          />
        )}

        {/* Sem imagem: o código do módulo; some quando o modelo entra */}
        {!imagem && (
          <span
            aria-hidden="true"
            className={`absolute inset-0 grid place-items-center font-mono text-[clamp(26px,2.6vw,36px)] font-medium
                        tracking-tight text-tinta/15 transition-opacity duration-300 ${animado && glb ? 'opacity-0' : ''}`}
          >
            {codigo ?? ''}
          </span>
        )}

        {glb && (
          <span className="absolute right-3 top-3 rounded-md border border-linha-2 bg-superficie/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-tinta-2">
            3D
          </span>
        )}

        {toque && glb && (
          <button
            type="button"
            onClick={() => (ativo ? esconderModelo() : mostrarModelo('toque'))}
            aria-pressed={ativo}
            aria-label={ativo ? texto('pararModelo', { nome }) : texto('verModelo', { nome })}
            className="absolute bottom-3 right-3 z-[45] inline-flex h-10 items-center gap-1.5 rounded-full border border-linha-2
                       bg-superficie px-4 text-sm font-medium text-tinta shadow-sm"
          >
            {ativo ? <><IconeParar tamanho={14} />{texto('parar')}</> : <><IconeCubo tamanho={16} />{texto('ver3d')}</>}
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        {codigo && <span className="font-mono text-xs font-medium text-cinza">{codigo}</span>}
        <h3 className="mt-1 font-semibold leading-snug tracking-tight">
          {/* O link cobre o cartão todo (menos o botão "Ver 3D") */}
          <Link
            href={`${basePath}/${id_modulo}`}
            className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none group-hover:text-acao"
          >
            {nome}
          </Link>
        </h3>
        {descricao && <p className="mt-1.5 line-clamp-2 text-sm text-tinta-2">{descricao}</p>}
        {vazio ? (
          <span className="mt-auto pt-3 text-sm text-cinza">{aindaSem(t.projeto)}</span>
        ) : (
          <span className="mt-auto pt-3 text-sm font-medium text-acao">
            {comContagem ? resumo : ver(t.projeto)}{' '}
            <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-1">→</span>
          </span>
        )}
      </div>
    </article>
  );
}
