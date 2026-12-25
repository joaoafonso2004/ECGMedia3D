/* eslint-disable @next/next/no-img-element -- imagens do armazenamento e de outros sites */

/** As imagens de até três projetos no cartão de um programa. Sem imagens, fica o código do programa. */

const GRELHA = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-[2fr_1fr] grid-rows-2' };

export default function MosaicoPrograma({ imagens, codigo }) {
  if (imagens.length === 0) {
    return (
      <span aria-hidden="true" className="grid aspect-video place-items-center bg-mosaico font-mono text-4xl font-medium tracking-tight text-tinta/15">
        {codigo}
      </span>
    );
  }
  return (
    <span className={`grid aspect-video gap-0.5 overflow-hidden bg-superficie ${GRELHA[imagens.length]}`}>
      {imagens.map((p, i) => (
        <span key={p.id} className={`relative overflow-hidden bg-mosaico ${imagens.length === 3 && i === 0 ? 'row-span-2' : ''}`}>
          <img
            src={p.imagem}
            alt={p.titulo}
            loading="lazy"
            className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </span>
      ))}
    </span>
  );
}
