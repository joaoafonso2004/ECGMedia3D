'use client';

/* Funções (cargos) do tipo: nome, onde se atribuem, nível, permissões e função base */

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { minuscula } from '@/lib/terminologia';
import { PERMISSOES, GRUPOS_PERMISSOES, descreverPermissao } from '@/lib/permissoes';
import { AMBITOS, MAX_TERMO, slugFuncao, novaFuncao } from '@/lib/tipos';
import { inputCls, EscolhaGenero, Aviso } from './ui';

/**
 * idioma: o dos nomes que se estão a editar; termosSite: os termos do tipo no idioma do site,
 * para as frases à volta ("Toda a escola", "Um curso", as permissões).
 */
export default function SeparadorFuncoes({ dados, idioma, termosSite, pessoas, erros, onFuncoes }) {
  const texto = useTranslations('plataforma.funcoes');
  const textoPermissao = useTranslations('plataforma.permissoes');
  /** "Toda a escola", "Um curso", "Uma disciplina" */
  const rotuloAmbito = ambito => {
    const termo = termosSite[ambito];
    return texto(ambito === 'entidade' ? 'ambitoTodo' : 'ambitoUm', { termo: minuscula(termo.singular), genero: termo.genero });
  };
  const funcoes = dados.funcoes;
  const focarNova = useRef(false);

  function mudar(i, alteracao) {
    onFuncoes(funcoes.map((f, k) => (k === i ? { ...f, ...alteracao } : f)));
  }

  function mudarNome(i, campo, valor) {
    const f = funcoes[i];
    const termos = { ...f.termos, [idioma]: { ...f.termos[idioma], [campo]: valor } };
    const alteracao = { termos };
    // Enquanto é nova, o identificador acompanha o nome em PT
    if (f.nova && idioma === 'pt' && campo === 'singular') {
      alteracao.slug = slugFuncao(valor, funcoes.filter((_, k) => k !== i).map(x => x.slug));
    }
    mudar(i, alteracao);
  }

  function alternarPermissao(i, chave) {
    const atuais = funcoes[i].permissoes;
    mudar(i, { permissoes: atuais.includes(chave) ? atuais.filter(p => p !== chave) : [...atuais, chave] });
  }

  function escolherBase(i) {
    onFuncoes(funcoes.map((f, k) => ({ ...f, e_base: k === i })));
  }

  function apagar(i) {
    const resto = funcoes.filter((_, k) => k !== i);
    // Se sair a base, a mais baixa que fica passa a ser a base
    if (funcoes[i].e_base && resto.length > 0) {
      const maisBaixa = resto.reduce((a, b) => (Number(b.nivel) < Number(a.nivel) ? b : a));
      onFuncoes(resto.map(f => ({ ...f, e_base: f === maisBaixa })));
    } else {
      onFuncoes(resto);
    }
  }

  function adicionar() {
    focarNova.current = true;
    onFuncoes([...funcoes, novaFuncao(dados, texto('nova'))]);
  }

  // Depois de a função nova aparecer, o foco vai para o nome dela (já selecionado, para escrever por cima)
  useEffect(() => {
    if (!focarNova.current) return;
    focarNova.current = false;
    const campo = document.getElementById(`funcao-${funcoes.length - 1}-nome`);
    campo?.focus();
    campo?.select();
  }, [funcoes.length]);

  return (
    <div className="space-y-4">
      <Aviso>{texto.rich('explicacao', { b: partes => <b>{partes}</b> })}</Aviso>

      {erros.length > 0 && (
        <Aviso tipo="erro">
          <ul className="list-disc space-y-0.5 pl-4">{erros.map((e, i) => <li key={i}>{e.mensagem}</li>)}</ul>
        </Aviso>
      )}

      {funcoes.map((f, i) => {
        const nome = f.termos[idioma] ?? { singular: '', plural: '', genero: 'm' };
        const quantas = pessoas?.[f.slug] ?? 0;
        const temPessoas = quantas > 0;
        const inferiores = funcoes
          .filter(x => x !== f && Number(x.nivel) < Number(f.nivel))
          .map(x => x.termos.pt.singular || x.slug);
        const faltaS = idioma === 'pt' && !nome.singular.trim();
        const faltaP = idioma === 'pt' && !nome.plural.trim();

        return (
          <article key={f.id_funcao ?? `nova-${i}`} className="rounded-xl border border-linha bg-superficie" aria-label={texto('funcao', { nome: f.termos.pt.singular || texto('semNome') })}>
            {/* Nome */}
            <div className="flex flex-wrap items-end gap-3 border-b border-linha px-5 py-4">
              <div className="min-w-[10rem] flex-1">
                <label htmlFor={`funcao-${i}-nome`} className="mb-1 block text-xs text-cinza">{texto('nome', { lingua: idioma.toUpperCase() })}</label>
                <input
                  id={`funcao-${i}-nome`}
                  className={inputCls + (faltaS ? ' !border-ecgm-r/50' : '')}
                  value={nome.singular}
                  maxLength={MAX_TERMO}
                  placeholder={idioma === 'en' ? f.termos.pt.singular : texto('exemploSingular')}
                  onChange={e => mudarNome(i, 'singular', e.target.value)}
                />
              </div>
              <div className="min-w-[10rem] flex-1">
                <label htmlFor={`funcao-${i}-plural`} className="mb-1 block text-xs text-cinza">{texto('plural')}</label>
                <input
                  id={`funcao-${i}-plural`}
                  className={inputCls + (faltaP ? ' !border-ecgm-r/50' : '')}
                  value={nome.plural}
                  maxLength={MAX_TERMO}
                  placeholder={idioma === 'en' ? f.termos.pt.plural : texto('exemploPlural')}
                  onChange={e => mudarNome(i, 'plural', e.target.value)}
                />
              </div>
              <EscolhaGenero valor={nome.genero} onChange={v => mudarNome(i, 'genero', v)} rotulo={texto('genero')} />

              <div className="ml-auto flex items-center gap-2">
                {f.e_base && <span className="rounded-full bg-acao/10 px-2.5 py-1 text-xs font-medium text-acao">{texto('base')}</span>}
                {pessoas && (
                  <span className="rounded-full bg-mosaico px-2.5 py-1 text-xs text-tinta-2">
                    {texto('pessoas', { n: quantas })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => apagar(i)}
                  disabled={temPessoas || funcoes.length === 1}
                  title={texto(temPessoas ? 'apagarComPessoas' : funcoes.length === 1 ? 'apagarUltima' : 'apagarAjuda')}
                  className="rounded-lg border border-linha px-3 py-1.5 text-xs font-medium text-cinza transition hover:border-ecgm-r/40 hover:text-ecgm-r disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-linha disabled:hover:text-cinza"
                >
                  {texto('apagar')}
                </button>
              </div>
            </div>

            {/* Onde, nível e base */}
            <div className="grid gap-4 border-b border-linha px-5 py-4 sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)] sm:items-end">
              <div>
                <label htmlFor={`funcao-${i}-ambito`} className="mb-1 block text-xs text-cinza">{texto('atribuiSe')}</label>
                <select
                  id={`funcao-${i}-ambito`}
                  className={inputCls + ' appearance-none'}
                  value={f.ambito}
                  disabled={temPessoas && !!f.id_funcao}
                  title={temPessoas ? texto('ambitoFixo') : undefined}
                  onChange={e => mudar(i, { ambito: e.target.value })}
                >
                  {AMBITOS.map(a => <option key={a} value={a}>{rotuloAmbito(a)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`funcao-${i}-nivel`} className="mb-1 block text-xs text-cinza">{texto('nivel')}</label>
                <input
                  id={`funcao-${i}-nivel`}
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  className={inputCls}
                  value={f.nivel}
                  onChange={e => mudar(i, { nivel: e.target.value === '' ? '' : Number(e.target.value) })}
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 pb-2 text-sm text-tinta-2">
                <input
                  type="radio"
                  name="funcao-base"
                  checked={f.e_base}
                  onChange={() => escolherBase(i)}
                  className="size-4 accent-[var(--color-acao)]"
                />
                {texto('funcaoBase')}
              </label>
            </div>

            {/* Permissões */}
            <fieldset className="px-5 py-4">
              <legend className="mb-2 text-xs font-medium text-cinza">{texto('podeFazer')}</legend>
              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {GRUPOS_PERMISSOES.map(g => (
                  <div key={g}>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-cinza/90">{textoPermissao(`grupos.${g}`)}</p>
                    <ul className="space-y-1.5">
                      {PERMISSOES.filter(p => p.grupo === g).map(p => (
                        <li key={p.chave}>
                          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-tinta-2">
                            <input
                              type="checkbox"
                              checked={f.permissoes.includes(p.chave)}
                              onChange={() => alternarPermissao(i, p.chave)}
                              className="mt-0.5 size-4 shrink-0 accent-[var(--color-acao)]"
                            />
                            {descreverPermissao(p.chave, termosSite, textoPermissao)}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              {f.permissoes.includes('gerir_membros') && (
                <p className="mt-3 text-xs text-cinza">
                  {inferiores.length ? texto('podeDar', { lista: inferiores.join(', ') }) : texto('naoPodeDar')}
                </p>
              )}
            </fieldset>
          </article>
        );
      })}

      <button type="button" onClick={adicionar} className="botao w-full border-dashed">
        {texto('adicionar')}
      </button>
    </div>
  );
}
