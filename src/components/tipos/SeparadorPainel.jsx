'use client';

/* Partes do painel ligadas neste tipo e os agrupamentos (ano/semestre, piso/sala…) */

import { useTranslations } from 'next-intl';
import { minuscula, rotuloGrupo } from '@/lib/terminologia';
import { Interruptor, Aviso, inputCls } from './ui';

/** termos: os do tipo, no idioma do site (as frases concordam com o género de cada termo) */
export default function SeparadorPainel({ dados, termos: t, erros, onConfig }) {
  const texto = useTranslations('plataforma.painel');
  const c = dados.config;
  const mudar = (chave, valor) => onConfig({ ...c, [chave]: valor });
  const mudarGrupo = (g, alteracao) => {
    const novo = { ...c, [g]: { ...c[g], ...alteracao } };
    // Sem o 1.º agrupamento, o 2.º também se desliga
    if (g === 'grupo1' && alteracao.ligado === false) novo.grupo2 = { ...c.grupo2, ligado: false };
    onConfig(novo);
  };
  const trabalhos = { trabalhos: minuscula(t.trabalho.plural), genero: t.trabalho.genero };
  const identificador = { genero: t.identificador.genero };

  const partes = [
    {
      chave: 'biblioteca',
      titulo: t.biblioteca.singular,
      texto: texto('partes.biblioteca', { ...trabalhos, modulo: minuscula(t.modulo.singular) }),
    },
    { chave: 'aprovacao', titulo: texto('partes.aprovacaoTitulo'), texto: texto('partes.aprovacao', trabalhos) },
    { chave: 'modelos_3d', titulo: texto('partes.modelosTitulo'), texto: texto('partes.modelos') },
    { chave: 'criador_video', titulo: texto('partes.criadorTitulo'), texto: texto('partes.criador') },
    {
      chave: 'identificador_obrigatorio',
      titulo: texto('partes.identificadorTitulo', { ...identificador, termo: t.identificador.singular }),
      texto: texto('partes.identificador', { ...identificador, termo: minuscula(t.identificador.singular) }),
    },
  ];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <section className="rounded-xl border border-linha bg-superficie" aria-labelledby="titulo-partes">
        <div className="border-b border-linha px-5 py-4">
          <h3 id="titulo-partes" className="text-sm font-semibold text-tinta">{texto('partesTitulo')}</h3>
          <p className="mt-0.5 text-xs text-cinza">{texto('partesAjuda')}</p>
        </div>
        <ul>
          {partes.map(p => (
            <li key={p.chave} className="flex items-start gap-4 border-b border-linha px-5 py-4 last:border-b-0">
              <div className="flex-1">
                <p className="text-sm font-medium text-tinta">{p.titulo}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-cinza">{p.texto}</p>
              </div>
              <Interruptor ligado={!!c[p.chave]} onChange={v => mudar(p.chave, v)} rotulo={p.titulo} />
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-4" aria-labelledby="titulo-grupos">
        <div className="rounded-xl border border-linha bg-superficie">
          <div className="border-b border-linha px-5 py-4">
            <h3 id="titulo-grupos" className="text-sm font-semibold text-tinta">{texto('agrupamentos')}</h3>
            <p className="mt-0.5 text-xs text-cinza">
              {texto('agrupamentosAjuda', { genero: t.modulo.genero, modulos: minuscula(t.modulo.plural), programa: minuscula(t.programa.singular) })}
            </p>
          </div>

          {['grupo1', 'grupo2'].map((g, k) => {
            const termo = t[g];
            const bloqueado = g === 'grupo2' && !c.grupo1.ligado;
            return (
              <div key={g} className="border-b border-linha px-5 py-4 last:border-b-0">
                <div className="flex items-start gap-4">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-tinta">{texto('grupoComNome', { n: k + 1, termo: termo.singular })}</p>
                    <p className="mt-0.5 text-xs text-cinza">
                      {texto(bloqueado ? 'ligaPrimeiro' : c[g].ligado ? 'ligado' : 'desligado')}
                    </p>
                  </div>
                  <Interruptor
                    ligado={c[g].ligado}
                    disabled={bloqueado}
                    onChange={v => mudarGrupo(g, { ligado: v })}
                    rotulo={texto('grupo', { n: k + 1 })}
                  />
                </div>
                {c[g].ligado && (
                  <div className="mt-3 max-w-xs">
                    <label htmlFor={`${g}-formato`} className="mb-1 block text-xs text-cinza">{texto('comoSeEscreve')}</label>
                    <select
                      id={`${g}-formato`}
                      className={inputCls + ' appearance-none'}
                      value={c[g].formato}
                      onChange={e => mudarGrupo(g, { formato: e.target.value })}
                    >
                      <option value="ordinal">{rotuloGrupo(termo, 1, 'ordinal')}, {rotuloGrupo(termo, 2, 'ordinal')}…</option>
                      <option value="nome_numero">{rotuloGrupo(termo, 1, 'nome_numero')}, {rotuloGrupo(termo, 2, 'nome_numero')}…</option>
                    </select>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {erros.length > 0 && (
          <Aviso tipo="erro">
            <ul className="list-disc space-y-0.5 pl-4">{erros.map((e, i) => <li key={i}>{e.mensagem}</li>)}</ul>
          </Aviso>
        )}

        <Aviso>
          {texto.rich('exemplo', {
            modulo: minuscula(t.modulo.singular),
            exemplo: [c.grupo1.ligado && rotuloGrupo(t.grupo1, 1, c.grupo1.formato),
              c.grupo2.ligado && rotuloGrupo(t.grupo2, 2, c.grupo2.formato)].filter(Boolean).join(' · ') || texto('semAgrupamento'),
            b: partes => <b>{partes}</b>,
          })}
        </Aviso>
      </section>
    </div>
  );
}
