'use client';

/* Funções (cargos) do tipo: nome, onde se atribuem, nível, permissões e função base */

import { useEffect, useRef } from 'react';
import { minuscula } from '@/lib/terminologia';
import { PERMISSOES, GRUPOS_PERMISSOES, descreverPermissao } from '@/lib/permissoes';
import { AMBITOS, MAX_TERMO, slugFuncao, novaFuncao } from '@/lib/tipos';
import { inputCls, EscolhaGenero, Aviso } from './ui';

/** "Toda a escola", "Um curso", "Uma disciplina" */
function rotuloAmbito(ambito, t) {
  const termo = { entidade: t.entidade, programa: t.programa, modulo: t.modulo }[ambito];
  const f = termo.genero === 'f';
  if (ambito === 'entidade') return `${f ? 'Toda a' : 'Todo o'} ${minuscula(termo.singular)}`;
  return `${f ? 'Uma' : 'Um'} ${minuscula(termo.singular)}`;
}

export default function SeparadorFuncoes({ dados, idioma, termosPt, pessoas, erros, onFuncoes }) {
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
    onFuncoes([...funcoes, novaFuncao(dados)]);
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
      <Aviso>
        As funções vão da mais alta para a mais baixa (o <b>nível</b>). Quem pode gerir membros só dá funções de nível
        inferior ao seu, e só dentro do sítio onde tem a sua. A <b>função base</b> é a que recebe quem entra.
      </Aviso>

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
          <article key={f.id_funcao ?? `nova-${i}`} className="rounded-xl border border-linha bg-superficie" aria-label={`Função ${f.termos.pt.singular || 'sem nome'}`}>
            {/* Nome */}
            <div className="flex flex-wrap items-end gap-3 border-b border-linha px-5 py-4">
              <div className="min-w-[10rem] flex-1">
                <label htmlFor={`funcao-${i}-nome`} className="mb-1 block text-xs text-cinza">Nome ({idioma.toUpperCase()})</label>
                <input
                  id={`funcao-${i}-nome`}
                  className={inputCls + (faltaS ? ' !border-ecgm-r/50' : '')}
                  value={nome.singular}
                  maxLength={MAX_TERMO}
                  placeholder={idioma === 'en' ? f.termos.pt.singular : 'ex.: Professor'}
                  onChange={e => mudarNome(i, 'singular', e.target.value)}
                />
              </div>
              <div className="min-w-[10rem] flex-1">
                <label htmlFor={`funcao-${i}-plural`} className="mb-1 block text-xs text-cinza">Plural</label>
                <input
                  id={`funcao-${i}-plural`}
                  className={inputCls + (faltaP ? ' !border-ecgm-r/50' : '')}
                  value={nome.plural}
                  maxLength={MAX_TERMO}
                  placeholder={idioma === 'en' ? f.termos.pt.plural : 'ex.: Professores'}
                  onChange={e => mudarNome(i, 'plural', e.target.value)}
                />
              </div>
              <EscolhaGenero valor={nome.genero} onChange={v => mudarNome(i, 'genero', v)} rotulo="Género do nome" />

              <div className="ml-auto flex items-center gap-2">
                {f.e_base && <span className="rounded-full bg-acao/10 px-2.5 py-1 text-xs font-medium text-acao">Base</span>}
                {pessoas && (
                  <span className="rounded-full bg-mosaico px-2.5 py-1 text-xs text-tinta-2">
                    {quantas === 1 ? '1 pessoa' : `${quantas} pessoas`}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => apagar(i)}
                  disabled={temPessoas || funcoes.length === 1}
                  title={temPessoas ? 'Há pessoas com esta função: tira-lha antes de a apagar.'
                    : funcoes.length === 1 ? 'O tipo precisa de pelo menos uma função.' : 'Apagar esta função'}
                  className="rounded-lg border border-linha px-3 py-1.5 text-xs font-medium text-cinza transition hover:border-ecgm-r/40 hover:text-ecgm-r disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-linha disabled:hover:text-cinza"
                >
                  Apagar
                </button>
              </div>
            </div>

            {/* Onde, nível e base */}
            <div className="grid gap-4 border-b border-linha px-5 py-4 sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)] sm:items-end">
              <div>
                <label htmlFor={`funcao-${i}-ambito`} className="mb-1 block text-xs text-cinza">Atribui-se a</label>
                <select
                  id={`funcao-${i}-ambito`}
                  className={inputCls + ' appearance-none'}
                  value={f.ambito}
                  disabled={temPessoas && !!f.id_funcao}
                  title={temPessoas ? 'Já há pessoas com esta função: o sítio onde se atribui não pode mudar.' : undefined}
                  onChange={e => mudar(i, { ambito: e.target.value })}
                >
                  {AMBITOS.map(a => <option key={a} value={a}>{rotuloAmbito(a, termosPt)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`funcao-${i}-nivel`} className="mb-1 block text-xs text-cinza">Nível (1 a 100)</label>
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
                Função base (de quem entra)
              </label>
            </div>

            {/* Permissões */}
            <fieldset className="px-5 py-4">
              <legend className="mb-2 text-xs font-medium text-cinza">O que pode fazer</legend>
              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {GRUPOS_PERMISSOES.map(g => (
                  <div key={g.chave}>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-cinza/90">{g.titulo}</p>
                    <ul className="space-y-1.5">
                      {PERMISSOES.filter(p => p.grupo === g.chave).map(p => (
                        <li key={p.chave}>
                          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-tinta-2">
                            <input
                              type="checkbox"
                              checked={f.permissoes.includes(p.chave)}
                              onChange={() => alternarPermissao(i, p.chave)}
                              className="mt-0.5 size-4 shrink-0 accent-[var(--color-acao)]"
                            />
                            {descreverPermissao(p.chave, termosPt)}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              {f.permissoes.includes('gerir_membros') && (
                <p className="mt-3 text-xs text-cinza">
                  {inferiores.length
                    ? <>Pode dar as funções: {inferiores.join(', ')}.</>
                    : <>Não há funções de nível inferior a esta: não pode dar nenhuma.</>}
                </p>
              )}
            </fieldset>
          </article>
        );
      })}

      <button type="button" onClick={adicionar} className="botao w-full border-dashed">
        + Nova função
      </button>
    </div>
  );
}
