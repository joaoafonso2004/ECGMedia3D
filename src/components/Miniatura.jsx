/* eslint-disable @next/next/no-img-element -- endereços externos (R2, Supabase, outros sites) */
import { useTranslations } from 'next-intl';
import { tipoMedia } from '@/lib/media';
import { IconeCubo, IconePlay } from './Icones';
import CapaModelo from './CapaModelo';
import VideoDoCartao from './VideoDoCartao';

/**
 * Pré-visualização de um ficheiro da galeria (imagem, vídeo ou modelo 3D).
 * Os modelos 3D mostram uma capa do estúdio e abrem no visualizador.
 * A imagem fica por cima da moldura (absolute), para não a esticar quando tem outra proporção.
 *   aTocar: o vídeo a tocar por cima da capa (useVideoDoCartao), ou null
 */
export default function Miniatura({ item, aTocar = null, className = '' }) {
  const t = useTranslations('site.galeria');
  const nomeTipo = useTranslations('comum.tipos');
  const tipo = tipoMedia(item);

  return (
    <div className={`relative aspect-video overflow-hidden rounded-lg border border-linha bg-mosaico ${className}`}>
      {tipo === 'imagem' && (
        <img src={item.url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
      )}

      {tipo === 'video' && (
        <>
          <video src={`${item.url}#t=0.1`} preload="metadata" muted playsInline className="absolute inset-0 size-full object-cover" />
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid size-12 place-items-center rounded-full bg-superficie/90 text-tinta shadow-sm">
              <IconePlay tamanho={20} />
            </span>
          </span>
        </>
      )}

      {tipo === 'modelo' && (
        <CapaModelo item={item} className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]">
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-tinta-2">
            <IconeCubo tamanho={34} espessura={1.4} />
            <span className="text-xs font-medium">{nomeTipo(tipo)}</span>
          </span>
        </CapaModelo>
      )}

      {tipo === 'outro' && (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-tinta-2">
          <IconeCubo tamanho={34} espessura={1.4} />
          <span className="text-xs font-medium">{nomeTipo(tipo)}</span>
        </span>
      )}

      {aTocar && <VideoDoCartao key={aTocar} url={aTocar} />}

      {item.video && (
        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-superficie/90 px-2 py-0.5 text-[11px] font-medium text-tinta-2">
          <IconePlay tamanho={10} /> {t('comVideo')}
        </span>
      )}

      {/* Com o vídeo a tocar, nada o tapa */}
      <span className="absolute inset-0 grid place-items-center bg-tinta/0 opacity-0 transition group-hover:bg-tinta/25 group-hover:opacity-100 group-focus-visible:bg-tinta/25 group-focus-visible:opacity-100" hidden={Boolean(aTocar)}>
        <span className="rounded-full bg-tinta px-3.5 py-1.5 text-xs font-medium text-papel">{t('ampliar')}</span>
      </span>
    </div>
  );
}
