'use client';

/* Vocabulário do tipo: todas as palavras do site e do painel, em PT e EN */

import { useTranslations } from 'next-intl';
import { contar, novo, nenhum, ver, publicados, osMeus, rotuloGrupo } from '@/lib/terminologia';
import { MAX_TERMO } from '@/lib/tipos';
import { inputCls, EscolhaGenero } from './ui';

// Os nomes dos grupos estão em plataforma.vocabulario.grupos; os das palavras em plataforma.chaves
const GRUPOS = [
  { id: 'hierarquia', chaves: ['entidade', 'programa', 'modulo', 'projeto'] },
  { id: 'trabalhos', chaves: ['trabalho', 'biblioteca'] },
  { id: 'agrupamentos', chaves: ['grupo1', 'grupo2'] },
  { id: 'pessoas', chaves: ['identificador'] },
];

/** idioma: o dos termos que se estão a editar (pode não ser o do site) */
export default function SeparadorVocabulario({ dados, idioma, termos, onTermo }) {
  const texto = useTranslations('plataforma.vocabulario');
  const plataforma = useTranslations('plataforma');
  const nomeDe = chave => plataforma(`chaves.${chave}`);
  const doIdioma = dados.termos[idioma] ?? {};
  const pt = dados.termos.pt;
  const grupoDesligado = chave =>
    (chave === 'grupo1' && !dados.config.grupo1.ligado) || (chave === 'grupo2' && !dados.config.grupo2.ligado);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 rounded-xl border border-linha bg-superficie">
        <div className="hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 border-b border-linha px-5 py-2.5 text-xs font-medium text-cinza md:grid">
          <span>{texto('palavra')}</span><span>{texto('singular')}</span><span>{texto('plural')}</span><span className="w-[7.5rem]">{texto('genero')}</span>
        </div>

        {GRUPOS.map(grupo => (
          <section key={grupo.id} aria-label={texto(`grupos.${grupo.id}`)}>
            <h3 className="border-b border-linha bg-papel/60 px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-cinza">
              {texto(`grupos.${grupo.id}`)}
            </h3>
            {grupo.chaves.map(chave => {
              const t = doIdioma[chave] ?? { singular: '', plural: '', genero: 'm' };
              const vazioPt = idioma === 'pt';
              const faltaS = vazioPt && !t.singular.trim();
              const faltaP = vazioPt && !t.plural.trim();
              const desligado = grupoDesligado(chave);
              return (
                <div key={chave} className="grid gap-3 border-b border-linha px-5 py-3.5 last:border-b-0 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
                  <div>
                    <p className="text-sm font-medium text-tinta">{nomeDe(chave)}</p>
                    <p className="mt-0.5 text-xs text-cinza/90">
                      {desligado ? texto('desligado') : texto(`exemplos.${chave}`)}
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-cinza md:hidden" htmlFor={`${chave}-${idioma}-s`}>{texto('singular')}</label>
                    <input
                      id={`${chave}-${idioma}-s`}
                      className={inputCls + (faltaS ? ' !border-ecgm-r/50' : '')}
                      value={t.singular}
                      maxLength={MAX_TERMO}
                      placeholder={idioma === 'en' ? pt[chave].singular : ''}
                      onChange={e => onTermo(idioma, chave, 'singular', e.target.value)}
                      aria-label={texto('campoSingular', { nome: nomeDe(chave) })}
                      aria-invalid={faltaS || undefined}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-cinza md:hidden" htmlFor={`${chave}-${idioma}-p`}>{texto('plural')}</label>
                    <input
                      id={`${chave}-${idioma}-p`}
                      className={inputCls + (faltaP ? ' !border-ecgm-r/50' : '')}
                      value={t.plural}
                      maxLength={MAX_TERMO}
                      placeholder={idioma === 'en' ? pt[chave].plural : ''}
                      onChange={e => onTermo(idioma, chave, 'plural', e.target.value)}
                      aria-label={texto('campoPlural', { nome: nomeDe(chave) })}
                      aria-invalid={faltaP || undefined}
                    />
                  </div>
                  <div className="w-[7.5rem]">
                    <EscolhaGenero
                      valor={t.genero}
                      onChange={v => onTermo(idioma, chave, 'genero', v)}
                      rotulo={texto('campoGenero', { nome: nomeDe(chave) })}
                    />
                  </div>
                </div>
              );
            })}
          </section>
        ))}

        <p className="border-t border-linha px-5 py-3 text-xs text-cinza">
          {texto('generoAjuda')}
          {idioma === 'en' && ` ${texto('vazioEn')}`}
        </p>
      </div>

      <PreVisualizacaoFrases dados={dados} termos={termos} idioma={idioma} />
    </div>
  );
}

function PreVisualizacaoFrases({ dados, termos: t, idioma }) {
  const texto = useTranslations('plataforma.vocabulario');
  const g1 = dados.config.grupo1, g2 = dados.config.grupo2;
  const agrupamento = [
    g1.ligado && rotuloGrupo(t.grupo1, 1, g1.formato),
    g2.ligado && rotuloGrupo(t.grupo2, 2, g2.formato),
  ].filter(Boolean).join(' · ');
  const frases = [
    novo(t.modulo),
    contar(t.programa, 1),
    contar(t.programa, 3),
    nenhum(t.projeto),
    `${ver(t.modulo)} →`,
    publicados(t.projeto),
    osMeus(t.trabalho),
    agrupamento,
    `${texto('exemploPessoa')} · ${t.identificador.singular} 29899`,
  ].filter(Boolean);

  return (
    <aside className="rounded-xl border border-linha bg-superficie p-5 xl:sticky xl:top-24" aria-label={texto('previaFrases')}>
      <h3 className="text-sm font-semibold text-tinta">{texto('previa')}</h3>
      <p className="mt-0.5 text-xs text-cinza">{texto('previaAjuda')}</p>

      <p className="mt-4 rounded-lg border border-linha bg-papel px-3 py-2 text-xs text-cinza break-words">
        {texto('inicio', { idioma })} / {t.entidade.singular} / {t.programa.singular} / {t.modulo.singular}
      </p>

      <ul className="mt-3 space-y-2">
        {frases.map((frase, i) => (
          <li key={i} className="rounded-lg border border-linha bg-papel px-3 py-2 text-sm text-tinta break-words">{frase}</li>
        ))}
      </ul>

      <p className="mt-4 text-xs leading-relaxed text-cinza">
        {texto('ondeAparecem')}
      </p>
    </aside>
  );
}
