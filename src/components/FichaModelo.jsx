/**
 * A ficha do modelo 3D na página do projeto: triângulos, animações, tamanho e licença.
 * Vem do início do próprio ficheiro, lido no servidor e guardado uma semana. Se não se conseguir
 * ler, a página fica sem a ficha.
 */

import { unstable_cache } from 'next/cache';
import { getFormatter, getTranslations } from 'next-intl/server';
import { lerDadosDoModelo } from '@/lib/ficheiroRemoto';
import { formatarTamanho } from '@/lib/media';

const SEMANA = 7 * 24 * 60 * 60;
const dadosGuardados = unstable_cache(url => lerDadosDoModelo(url), ['dados-do-modelo'], { revalidate: SEMANA });

export default async function FichaModelo({ url }) {
  const dados = await dadosGuardados(url).catch(erro => {
    console.error('Não foi possível ler os dados do modelo:', erro.message);
    return null;
  });
  if (!dados) return null;

  const t = await getTranslations('site.projeto.ficha');
  const formato = await getFormatter();
  const linhas = [
    [t('triangulos'), formato.number(dados.triangulos)],
    [t('animacoes'), dados.animacoes > 0 ? formato.number(dados.animacoes) : t('nenhuma')],
    [t('ficheiro'), `GLB, ${formatarTamanho(dados.bytes, formato)}`],
  ];

  return (
    <dl aria-label={t('titulo')} className="mt-6 max-w-[60ch] border-y border-linha py-4 text-[15px]">
      {linhas.map(([nome, valor]) => (
        <div key={nome} className="flex justify-between gap-6 py-1">
          <dt className="text-cinza">{nome}</dt>
          <dd className="tabular-nums">{valor}</dd>
        </div>
      ))}
      {dados.licenca && (
        <div className="py-1">
          <dt className="text-cinza">{t('licenca')}</dt>
          <dd className="mt-1 break-words text-sm text-tinta-2">{dados.licenca}</dd>
        </div>
      )}
    </dl>
  );
}
