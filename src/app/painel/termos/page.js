'use client';

/**
 * Termos da entidade: as palavras que o site e o painel usam (programa,
 * módulo, trabalho, agrupamentos, nomes das funções…), em português e em
 * inglês. Cada termo herda do tipo de entidade até a entidade o mudar;
 * "Repor" volta a herdar. O administrador da plataforma muda também a
 * predefinição. Substitui /admin/terminologia. Pede gerir_funcoes_e_termos.
 */

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { CHAVES, contar, novo } from '@/lib/terminologia';
import { IDIOMAS, NOMES_IDIOMAS } from '@/lib/idiomas';
import { agrupamentos } from '@/lib/rotulos';
import {
  chavesEditaveis, erroDoTermo, linhasParaGuardar, origemDoTermo, termoDe, termosAtuais, termosHerdados,
} from '@/lib/termosDoPainel';
import { inputCls, useAviso, useAvisoSaida } from '@/components/tipos/ui';
import { Cabecalho, Confirmar, Escolha, EstadoDados, Pagina, Restrito, semErro, useDados } from '@/components/painel/Pagina';
import { usePainel } from '../PainelContexto';

const COLUNAS = 'tipo_entidade, id_entidade, idioma, chave, singular, plural, genero';

async function buscar(idioma) {
  return { linhas: semErro(await createSupabaseBrowser().from('terminologia').select(COLUNAS).eq('idioma', idioma)) };
}

export default function TermosPage() {
  return <Restrito item="termos"><Termos /></Restrito>;
}

function Termos() {
  const texto = useTranslations('painel.termos');
  const geral = useTranslations('painel.geral');
  const menu = useTranslations('painel.menu');
  const validar = useTranslations('painel.validar');
  const p = usePainel();
  // Começa nos termos do idioma em que se está a ver o painel
  const [idioma, setIdioma] = useState(p.idioma);
  const [alvo, setAlvo] = useState('entidade'); // 'entidade' | 'predefinicao' (só o superadmin)
  const [dados, recarregar] = useDados(() => buscar(idioma), [idioma]);
  const [edicoes, setEdicoes] = useState({});
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState('');
  const [sairSemGuardar, setSairSemGuardar] = useState(null); // a mudança de idioma ou de alvo à espera de confirmação
  const [aviso, avisar] = useAviso();

  const ctx = { alvo, entidade: p.entidade, idioma };
  const linhas = dados?.linhas ?? [];
  const atuais = termosAtuais(linhas, ctx);
  const herdados = termosHerdados(linhas, ctx);
  // Os agrupamentos desligados no tipo não aparecem no site: só se mostram na predefinição
  const grupos = agrupamentos(p.termos, p.tipo?.config ?? null);
  const desligados = alvo === 'entidade' ? [!grupos.g1.ligado && 'grupo1', !grupos.g2.ligado && 'grupo2'] : [];
  const chaves = chavesEditaveis(p.funcoesDoTipo, alvo).filter(c => !desligados.includes(c));
  /** O nome e a ajuda de cada linha: as chaves fixas estão nas mensagens; as funções vêm do tipo */
  const infoDe = chave => {
    if (CHAVES.includes(chave)) return { nome: texto(`chaves.${chave}.nome`), ajuda: texto(`chaves.${chave}.ajuda`) };
    const slug = chave.replace(/^funcao\./, '');
    return {
      nome: texto('funcao', { nome: termoDe(atuais, chave).singular }),
      ajuda: p.funcoesDoTipo.find(f => f.slug === slug)?.e_base ? texto('funcaoBase') : texto('funcaoDoTipo', { slug }),
    };
  };
  const sujo = linhasParaGuardar(edicoes, atuais, { alvo, idEntidade: p.entidade.id_entidade, idioma }).length > 0;
  useAvisoSaida(sujo);

  const valor = chave => ({ ...termoDe(atuais, chave), ...(edicoes[chave] ?? {}) });
  const mudar = (chave, campo) => e => {
    const v = e.target.value;
    setEdicoes(ed => ({ ...ed, [chave]: { ...valor(chave), [campo]: v } }));
    setErro('');
  };

  /** Mudar de idioma ou de alvo deita fora as alterações: com alterações, pede confirmação (Confirmar) */
  function mudarAlvo(fn) {
    return v => {
      const mudar = () => { setEdicoes({}); setErro(''); fn(v); };
      if (sujo) setSairSemGuardar(() => mudar);
      else mudar();
    };
  }

  async function guardar() {
    const linhasNovas = linhasParaGuardar(edicoes, atuais, { alvo, idEntidade: p.entidade.id_entidade, idioma });
    const problema = linhasNovas.map(l => erroDoTermo(l, validar) && `${infoDe(l.chave).nome}: ${erroDoTermo(l, validar)}`).find(Boolean);
    if (problema) { setErro(problema); return; }
    setAGuardar(true);
    setErro('');
    const { data, error } = await createSupabaseBrowser().from('terminologia')
      .upsert(linhasNovas, { onConflict: 'tipo_entidade,id_entidade,idioma,chave' }).select('chave');
    setAGuardar(false);
    if (error) { setErro(error.message); return; }
    if ((data?.length ?? 0) < linhasNovas.length) { setErro(texto('semPermissao')); return; }
    setEdicoes({});
    avisar(texto('guardados'));
    recarregar();
    p.recarregar();
  }

  async function repor(chave) {
    setErro('');
    let q = createSupabaseBrowser().from('terminologia').delete().eq('idioma', idioma).eq('chave', chave);
    q = alvo === 'entidade' ? q.eq('id_entidade', p.entidade.id_entidade) : q.is('id_entidade', null).is('tipo_entidade', null);
    const { data, error } = await q.select('chave');
    if (error || !data?.length) { setErro(error?.message ?? texto('semPermissaoRepor')); return; }
    setEdicoes(({ [chave]: _, ...resto }) => resto);
    avisar(texto('reposto'));
    recarregar();
    p.recarregar();
  }

  const descricao = alvo === 'entidade'
    ? texto('descricaoEntidade', { entidade: p.entidade.nome })
    : texto('descricaoPredefinicao');

  return (
    <Pagina largura="max-w-5xl">
      {aviso}
      <Cabecalho titulo={menu('termos')} descricao={descricao} />

      <div className="mt-6 flex flex-wrap gap-2">
        <Escolha valor={idioma} onChange={mudarAlvo(setIdioma)} rotulo={texto('idioma')}>
          {IDIOMAS.map(i => <option key={i} value={i}>{NOMES_IDIOMAS[i]}</option>)}
        </Escolha>
        {p.superadmin && (
          <Escolha valor={alvo} onChange={mudarAlvo(setAlvo)} rotulo={texto('oQueMudar')}>
            <option value="entidade">{texto('so', { entidade: p.entidade.nome })}</option>
            <option value="predefinicao">{texto('predefinicao')}</option>
          </Escolha>
        )}
      </div>

      <EstadoDados dados={dados}>
        <div className="mt-6 overflow-x-auto rounded-xl border border-linha bg-superficie">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-linha text-left text-xs text-cinza">
                <th className="px-4 py-2.5 font-medium">{texto('termo')}</th>
                <th className="px-2 py-2.5 font-medium">{texto('singular')}</th>
                <th className="px-2 py-2.5 font-medium">{texto('plural')}</th>
                <th className="px-2 py-2.5 font-medium">{texto('genero')}</th>
                <th className="px-4 py-2.5 font-medium">{texto('exemplo')}</th>
              </tr>
            </thead>
            <tbody>
              {chaves.map(chave => {
                const v = valor(chave);
                const origem = origemDoTermo(linhas, chave, ctx);
                const info = infoDe(chave);
                const h = termoDe(herdados, chave);
                const exemplo = { ...v, idioma };
                return (
                  <tr key={chave} className="border-b border-linha last:border-0 align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-tinta">{info.nome}</p>
                      <p className="text-xs text-cinza">{info.ajuda}</p>
                      <p className="mt-1 flex items-center gap-2 text-xs">
                        <span className={`rounded-full px-2 py-0.5 ${origem === 'proprio' ? 'bg-acao/10 text-acao' : 'bg-mosaico text-cinza'}`}>{texto(`origens.${origem}`)}</span>
                        {origem === 'proprio' && alvo === 'entidade' && (
                          <button type="button" onClick={() => repor(chave)} className="text-acao hover:underline" title={texto('voltaA', { singular: h.singular, plural: h.plural })}>{texto('repor')}</button>
                        )}
                        {origem === 'proprio' && alvo === 'predefinicao' && (
                          <button type="button" onClick={() => repor(chave)} className="text-acao hover:underline">{texto('reporOriginal')}</button>
                        )}
                      </p>
                    </td>
                    <td className="px-2 py-3">
                      <input value={v.singular} onChange={mudar(chave, 'singular')} aria-label={texto('ariaSingular', { nome: info.nome })} className={inputCls} maxLength={60} />
                    </td>
                    <td className="px-2 py-3">
                      <input value={v.plural} onChange={mudar(chave, 'plural')} aria-label={texto('ariaPlural', { nome: info.nome })} className={inputCls} maxLength={60} />
                    </td>
                    <td className="px-2 py-3">
                      {idioma === 'pt' ? (
                        <select value={v.genero === 'f' ? 'f' : 'm'} onChange={mudar(chave, 'genero')} aria-label={texto('ariaGenero', { nome: info.nome })} className={`${inputCls} min-w-[7.5rem]`}>
                          <option value="m">{texto('masculino')}</option>
                          <option value="f">{texto('feminino')}</option>
                        </select>
                      ) : <span className="text-xs text-cinza">—</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-cinza">
                      {v.singular.trim() && v.plural.trim() ? <>{novo(exemplo)}<br />{contar(exemplo, 2)}</> : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {erro && <p className="mt-4 text-sm text-ecgm-r" role="alert">{erro}</p>}
        <div className="sticky bottom-0 mt-6 flex justify-end gap-2 bg-papel/90 py-3 backdrop-blur">
          <button type="button" onClick={() => { setEdicoes({}); setErro(''); }} disabled={!sujo || aGuardar} className="botao disabled:opacity-50">{geral('desfazer')}</button>
          <button type="button" onClick={guardar} disabled={!sujo || aGuardar} className="botao-acao disabled:opacity-60">{aGuardar ? geral('aGuardar') : geral('guardar')}</button>
        </div>
      </EstadoDados>

      {sairSemGuardar && (
        <Confirmar titulo={texto('sairSemGuardar')} botao={texto('sairSemGuardar')} onConfirmar={sairSemGuardar} onClose={() => setSairSemGuardar(null)}>
          <p>{texto('sairTexto')}</p>
        </Confirmar>
      )}
    </Pagina>
  );
}
