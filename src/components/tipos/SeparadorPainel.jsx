'use client';

/* Partes do painel ligadas neste tipo e os agrupamentos (ano/semestre, piso/sala…) */

import { minuscula, maiuscula, rotuloGrupo } from '@/lib/terminologia';
import { Interruptor, Aviso, inputCls } from './ui';

/** Concordância com o género do termo: g(t, 'aprovados', 'aprovadas') */
const g = (t, masculino, feminino) => (t.genero === 'f' ? feminino : masculino);

export default function SeparadorPainel({ dados, termos: t, erros, onConfig }) {
  const c = dados.config;
  const trabalhos = `${g(t.trabalho, 'os', 'as')} ${minuscula(t.trabalho.plural)}`;
  const mudar = (chave, valor) => onConfig({ ...c, [chave]: valor });
  const mudarGrupo = (g, alteracao) => {
    const novo = { ...c, [g]: { ...c[g], ...alteracao } };
    // Sem o 1.º agrupamento, o 2.º também se desliga
    if (g === 'grupo1' && alteracao.ligado === false) novo.grupo2 = { ...c.grupo2, ligado: false };
    onConfig(novo);
  };

  const partes = [
    {
      chave: 'biblioteca',
      titulo: t.biblioteca.singular,
      texto: `${maiuscula(trabalhos)} ${g(t.trabalho, 'aprovados', 'aprovadas')} de cada ${minuscula(t.modulo.singular)}, à vista de todos.`,
    },
    {
      chave: 'aprovacao',
      titulo: 'Aprovações',
      texto: `${maiuscula(trabalhos)} ${g(t.trabalho, 'enviados', 'enviadas')} passam por aprovação antes de aparecerem no site.`,
    },
    { chave: 'modelos_3d', titulo: 'Modelos 3D', texto: 'Gerir os modelos 3D que aparecem nas páginas.' },
    { chave: 'criador_video', titulo: 'Criador de vídeo', texto: 'Criar vídeos a partir dos modelos 3D.' },
    {
      chave: 'identificador_obrigatorio',
      titulo: `${t.identificador.singular} ${g(t.identificador, 'obrigatório', 'obrigatória')}`,
      texto: `Pedir ${g(t.identificador, 'o', 'a')} ${minuscula(t.identificador.singular)} a quem entra. Nunca aparece nas páginas públicas.`,
    },
  ];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <section className="rounded-xl border border-linha bg-superficie" aria-labelledby="titulo-partes">
        <div className="border-b border-linha px-5 py-4">
          <h3 id="titulo-partes" className="text-sm font-semibold text-tinta">Partes do painel</h3>
          <p className="mt-0.5 text-xs text-cinza">O que estiver desligado não aparece no menu de ninguém, neste tipo.</p>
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
            <h3 id="titulo-grupos" className="text-sm font-semibold text-tinta">Agrupamentos</h3>
            <p className="mt-0.5 text-xs text-cinza">
              Arrumam {g(t.modulo, 'os', 'as')} {minuscula(t.modulo.plural)} dentro de cada {minuscula(t.programa.singular)}.
              Os nomes mudam-se no separador Vocabulário.
            </p>
          </div>

          {['grupo1', 'grupo2'].map((g, k) => {
            const termo = t[g];
            const bloqueado = g === 'grupo2' && !c.grupo1.ligado;
            return (
              <div key={g} className="border-b border-linha px-5 py-4 last:border-b-0">
                <div className="flex items-start gap-4">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-tinta">{k + 1}.º agrupamento: {termo.singular}</p>
                    <p className="mt-0.5 text-xs text-cinza">
                      {bloqueado ? 'Liga primeiro o 1.º agrupamento.' : c[g].ligado ? 'Ligado' : 'Desligado: não aparece'}
                    </p>
                  </div>
                  <Interruptor
                    ligado={c[g].ligado}
                    disabled={bloqueado}
                    onChange={v => mudarGrupo(g, { ligado: v })}
                    rotulo={`${k + 1}.º agrupamento`}
                  />
                </div>
                {c[g].ligado && (
                  <div className="mt-3 max-w-xs">
                    <label htmlFor={`${g}-formato`} className="mb-1 block text-xs text-cinza">Como se escreve</label>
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
          Exemplo num cartão de {minuscula(t.modulo.singular)}:{' '}
          <b>
            {[c.grupo1.ligado && rotuloGrupo(t.grupo1, 1, c.grupo1.formato),
              c.grupo2.ligado && rotuloGrupo(t.grupo2, 2, c.grupo2.formato)].filter(Boolean).join(' · ') || 'sem agrupamento'}
          </b>
        </Aviso>
      </section>
    </div>
  );
}
