'use client';

/**
 * Biblioteca (o nome é o termo do tipo: "Arquivo" num hospital,
 * "Repositório" numa empresa). Os trabalhos aprovados nos módulos da
 * entidade, os mesmos que aparecem no site, na página de cada módulo.
 * Começa pelos módulos da pessoa ("as tuas disciplinas"), e pode ver-se
 * a entidade toda, procurar por título ou autor e filtrar por tipo.
 * Substitui as duas páginas do painel antigo (/utilizador/biblioteca e
 * /utilizador/biblioteca/[id]).
 */

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { contar, maiuscula, minuscula } from '@/lib/terminologia';
import { agrupamentos, anoSemestre } from '@/lib/rotulos';
import { modulosDaPessoa } from '@/lib/painel';
import { ORDENS, filtrarBiblioteca, linkNoSite, ordenar } from '@/lib/trabalhos';
import { NOME_TIPO, tipoMedia } from '@/lib/media';
import { Modal } from '@/components/tipos/ui';
import { Capa, Previsualizacao, g, data } from '@/components/painel/Trabalho';
import { usePainel } from '../PainelContexto';

const POR_PAGINA = 12;
const TIPOS = [
  { id: 'modelo', rotulo: 'Modelos 3D' },
  { id: 'imagem', rotulo: 'Imagens' },
  { id: 'video', rotulo: 'Vídeos' },
];
const selectCls = 'h-10 rounded-[10px] border border-linha-2 bg-superficie pl-3 pr-8 text-[14px] text-tinta focus:border-acao focus:outline-none';

/* ─── Dados ───────────────────────────────────────────────────────── */

async function buscar(idEntidade) {
  const sb = createSupabaseBrowser();
  const { data: programas } = await sb.from('programa').select('id_programa, codigo').eq('id_entidade', idEntidade);
  const idsProgramas = (programas ?? []).map(p => p.id_programa);
  const { data: modulos } = idsProgramas.length
    ? await sb.from('modulo').select('id_modulo, id_programa, nome, codigo, ano, semestre').in('id_programa', idsProgramas).order('nome')
    : { data: [] };
  const ids = (modulos ?? []).map(m => m.id_modulo);
  if (ids.length === 0) return { programas: programas ?? [], modulos: [], itens: [] };

  const { data: itens, error } = await sb.from('media_items')
    .select('id_media_items, titulo, tipo, url, id_modulo, id_autor, created_at, autor:id_autor (nome)')
    .in('id_modulo', ids).eq('status', 'aprovado')
    .order('created_at', { ascending: false });
  if (error) return { erro: error.message };
  return { programas: programas ?? [], modulos: modulos ?? [], itens: itens ?? [] };
}

/* ─── Peças ───────────────────────────────────────────────────────── */

function Iniciais({ nome }) {
  const letras = String(nome ?? '?').trim().split(/\s+/).filter(Boolean);
  const texto = ((letras[0]?.[0] ?? '?') + (letras.length > 1 ? letras.at(-1)[0] : '')).toUpperCase();
  return (
    <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-acao/10 text-[11px] font-semibold text-acao">
      {texto}
    </span>
  );
}

/* ─── Página ──────────────────────────────────────────────────────── */

export default function PainelBiblioteca() {
  const p = usePainel();
  const t = p.termos;
  const agrup = useMemo(() => agrupamentos(p.termos, p.config), [p.termos, p.config]);

  const [dados, setDados] = useState(null);
  const [escolhaModulo, setEscolhaModulo] = useState(null); // null: a escolha inicial (as minhas, se houver)
  const [tipo, setTipo] = useState('');
  const [texto, setTexto] = useState('');
  const [ordem, setOrdem] = useState('recentes');
  const [mostrar, setMostrar] = useState(POR_PAGINA);
  const [aberto, setAberto] = useState(null);

  const idEntidade = p.entidade?.id_entidade;
  useEffect(() => {
    if (!idEntidade) return;
    let ativo = true;
    buscar(idEntidade).then(r => { if (ativo) setDados(r); });
    return () => { ativo = false; };
  }, [idEntidade]);

  const modulos = useMemo(() => dados?.modulos ?? [], [dados]);
  const meus = useMemo(() => modulosDaPessoa(p.papel, modulos), [p.papel, modulos]);
  const temMeus = meus.length > 0 && meus.length < modulos.length;
  const modulo = escolhaModulo ?? (temMeus ? 'meus' : 'todos');

  const idsModulos = useMemo(
    () => (modulo === 'todos' ? null : modulo === 'meus' ? meus : [Number(modulo)]),
    [modulo, meus],
  );
  const lista = useMemo(
    () => ordenar(filtrarBiblioteca(dados?.itens, { idsModulos, tipo, texto, tipoDe: tipoMedia }), ordem),
    [dados, idsModulos, tipo, texto, ordem],
  );
  const visiveis = lista.slice(0, mostrar);
  const selecionado = dados?.itens?.find(i => i.id_media_items === aberto) ?? null;
  const moduloDe = id => modulos.find(m => m.id_modulo === id);
  const comFiltros = Boolean(tipo || texto.trim() || (escolhaModulo && escolhaModulo !== (temMeus ? 'meus' : 'todos')));

  const mudar = f => v => { f(v); setMostrar(POR_PAGINA); };
  const limpar = () => { setEscolhaModulo(null); setTipo(''); setTexto(''); setMostrar(POR_PAGINA); };

  const trabalhos = minuscula(t.trabalho.plural);
  const biblioteca = minuscula(t.biblioteca.singular);
  const aprovados = g(t.trabalho, 'aprovados', 'aprovadas');

  if (p.config && p.config.biblioteca === false) {
    return (
      <div className="mx-auto max-w-3xl p-4 sm:p-8">
        <h1 className="text-2xl font-bold text-tinta">{t.biblioteca.singular}</h1>
        <p className="mt-2 text-sm text-cinza">
          {maiuscula(g(t.biblioteca, 'o', 'a'))} {biblioteca} está {g(t.biblioteca, 'desligado', 'desligada')} neste tipo de {minuscula(t.entidade.singular)}.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-tinta">{t.biblioteca.singular}</h1>
      <p className="mt-1 text-sm text-cinza">
        {maiuscula(g(t.trabalho, 'os', 'as'))} {trabalhos} {aprovados} {g(t.modulo, 'nos', 'nas')} {minuscula(t.modulo.plural)}{' '}
        {g(t.entidade, 'deste', 'desta')} {minuscula(t.entidade.singular)}. São {g(t.trabalho, 'os mesmos', 'as mesmas')} que aparecem no site,
        na página de cada {minuscula(t.modulo.singular)}.
      </p>

      {!dados ? (
        <p className="mt-8 text-sm text-cinza">A carregar…</p>
      ) : dados.erro ? (
        <p className="mt-8 text-sm text-ecgm-r">Não foi possível carregar: {dados.erro}</p>
      ) : dados.itens.length === 0 ? (
        <div className="mt-8 rounded-xl border border-linha bg-superficie p-8 text-center">
          <p className="font-medium text-tinta">Ainda não há {trabalhos} {aprovados} {g(t.biblioteca, 'no', 'na')} {biblioteca}.</p>
          {p.tem?.('submeter_trabalhos') && (
            <Link href="/painel/trabalhos" className="botao-acao mt-4">Enviar {g(t.trabalho, 'o primeiro', 'a primeira')}</Link>
          )}
        </div>
      ) : (
        <>
          {/* Procura e filtros */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_repeat(2,minmax(0,1fr))_minmax(0,1.1fr)]">
            <label className="block">
              <span className="sr-only">Procurar</span>
              <input
                type="search"
                value={texto}
                onChange={e => mudar(setTexto)(e.target.value)}
                placeholder="Procurar por título ou autor"
                className={`${selectCls} w-full pr-3`}
              />
            </label>
            <label className="block">
              <span className="sr-only">{t.modulo.singular}</span>
              <select value={modulo} onChange={e => mudar(setEscolhaModulo)(e.target.value)} className={`${selectCls} w-full`}>
                {temMeus && <option value="meus">{g(t.modulo, 'Os teus', 'As tuas')} {minuscula(t.modulo.plural)}</option>}
                <option value="todos">{g(t.modulo, 'Todos os', 'Todas as')} {minuscula(t.modulo.plural)}</option>
                <optgroup label={t.modulo.plural}>
                  {modulos.map(m => {
                    const grupo = anoSemestre(m.ano, m.semestre, agrup);
                    return <option key={m.id_modulo} value={m.id_modulo}>{m.nome}{grupo ? ` · ${grupo}` : ''}</option>;
                  })}
                </optgroup>
              </select>
            </label>
            <label className="block">
              <span className="sr-only">Tipo</span>
              <select value={tipo} onChange={e => mudar(setTipo)(e.target.value)} className={`${selectCls} w-full`}>
                <option value="">Todos os tipos</option>
                {TIPOS.map(o => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="sr-only">Ordenar</span>
              <select value={ordem} onChange={e => setOrdem(e.target.value)} className={`${selectCls} w-full`}>
                {Object.entries(ORDENS).map(([id, o]) => <option key={id} value={id}>Ordenar: {o.rotulo}</option>)}
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-cinza">
            <span role="status">{lista.length > 0 && contar(t.trabalho, lista.length)}</span>
            {comFiltros && <button type="button" onClick={limpar} className="text-acao hover:underline">Limpar filtros</button>}
          </div>

          {lista.length === 0 ? (
            <div className="mt-4 rounded-xl border border-linha bg-superficie p-8 text-center text-sm text-cinza">
              {modulo === 'meus' && !tipo && !texto.trim()
                ? <>Ainda não há {trabalhos} {aprovados} {g(t.modulo, 'nos teus', 'nas tuas')} {minuscula(t.modulo.plural)}.{' '}
                    <button type="button" onClick={() => mudar(setEscolhaModulo)('todos')} className="text-acao hover:underline">
                      Ver {g(t.modulo, 'todos os', 'todas as')} {minuscula(t.modulo.plural)}
                    </button></>
                : 'Nada encontrado com estes filtros.'}
            </div>
          ) : (
            <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visiveis.map(item => {
                const meu = item.id_autor && item.id_autor === p.utilizador?.id;
                return (
                  <li key={item.id_media_items}>
                    <button
                      type="button"
                      onClick={() => setAberto(item.id_media_items)}
                      className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-linha bg-superficie text-left transition hover:border-linha-2 hover:shadow-md"
                    >
                      <span className="relative block aspect-video w-full overflow-hidden border-b border-linha bg-mosaico">
                        <Capa item={item} />
                        <span className="absolute right-2 top-2 rounded-md bg-superficie/90 px-2 py-0.5 text-[11px] font-medium text-tinta-2">
                          {NOME_TIPO[tipoMedia(item)]}
                        </span>
                      </span>
                      <span className="flex flex-1 flex-col gap-1 p-4">
                        <span className="truncate font-semibold text-tinta">{item.titulo || 'Sem título'}</span>
                        <span className="truncate text-sm text-cinza">
                          {[moduloDe(item.id_modulo)?.nome, data(item.created_at)].filter(Boolean).join(' · ')}
                        </span>
                        <span className="mt-2 flex items-center gap-2 border-t border-linha pt-3">
                          <Iniciais nome={item.autor?.nome} />
                          <span className="min-w-0 truncate text-sm text-tinta-2">{item.autor?.nome ?? 'Autor desconhecido'}</span>
                          {meu && <span className="ml-auto shrink-0 rounded-full bg-acao/10 px-2 py-0.5 text-[11px] font-semibold text-acao">{g(t.trabalho, 'Teu', 'Tua')}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {visiveis.length < lista.length && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-cinza">A mostrar {visiveis.length} de {lista.length} {trabalhos}</p>
              <button type="button" onClick={() => setMostrar(n => n + POR_PAGINA)} className="botao">Carregar mais</button>
            </div>
          )}
        </>
      )}

      {selecionado && (
        <Modal titulo={t.trabalho.singular} onClose={() => setAberto(null)} largura="max-w-2xl">
          <div className="space-y-4">
            <Previsualizacao item={selecionado} />
            <div>
              <h2 className="text-xl font-semibold text-tinta">{selecionado.titulo || 'Sem título'}</h2>
              <p className="mt-1 flex items-center gap-2 text-sm text-tinta-2">
                <Iniciais nome={selecionado.autor?.nome} />
                {selecionado.autor?.nome ?? 'Autor desconhecido'}
              </p>
              <p className="mt-2 text-sm text-cinza">
                {(() => {
                  const m = moduloDe(selecionado.id_modulo);
                  return [m?.nome, m && anoSemestre(m.ano, m.semestre, agrup), NOME_TIPO[tipoMedia(selecionado)], data(selecionado.created_at)]
                    .filter(Boolean).join(' · ');
                })()}
              </p>
            </div>
            {(() => {
              const link = linkNoSite(selecionado, { slugEntidade: p.entidade?.slug, modulos, programas: dados?.programas });
              return link && <Link href={link} className="botao">Ver no site ↗</Link>;
            })()}
          </div>
        </Modal>
      )}
    </div>
  );
}
