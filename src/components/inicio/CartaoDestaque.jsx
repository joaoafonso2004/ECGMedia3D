/* eslint-disable @next/next/no-img-element -- imagens do armazenamento e de outros sites */

/** Um projeto em destaque na página inicial: a imagem, o nome e onde está */

import Link from 'next/link';
import CapaModelo from '@/components/CapaModelo';
import { IconeCubo } from '@/components/Icones';

export default function CartaoDestaque({ destaque }) {
  const { titulo, onde, caminho, imagem, modelo } = destaque;
  const classe = 'size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]';
  return (
    <Link
      href={caminho}
      className="group flex flex-col overflow-hidden rounded-xl border border-linha bg-superficie transition
                 hover:border-acao hover:ring-3 hover:ring-acao/10"
    >
      <span className="relative block aspect-[16/10] overflow-hidden bg-mosaico">
        {imagem
          ? <img src={imagem} alt="" loading="lazy" className={classe} />
          : (
            <CapaModelo item={{ url: modelo }} className={classe}>
              <span aria-hidden="true" className="absolute inset-0 grid place-items-center text-tinta/25"><IconeCubo tamanho={40} espessura={1.2} /></span>
            </CapaModelo>
          )}
      </span>
      <span className="block p-4">
        <span className="block font-semibold leading-snug tracking-tight group-hover:text-acao">{titulo}</span>
        <span className="mt-1 block text-sm text-cinza">{onde}</span>
      </span>
    </Link>
  );
}
