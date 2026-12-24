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
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { contar, minuscula } from '@/lib/terminologia';
import { agrupamentos, anoSemestre } from '@/lib/rotulos';
import { modulosDaPessoa } from '@/lib/painel';
import { ORDENS, filtrarBiblioteca, linkNoSite, ordenar } from '@/lib/trabalhos';
import { tipoMedia } from '@/lib/media';
import { Modal } from '@/components/tipos/ui';
import { Capa, Previsualizacao, useData } from '@/components/painel/Trabalho';
import { juntarCapas } from '@/lib/capas';
import { consultarComVideos } from '@/lib/videoDoTrabalho';
import VideoDoCartao, { useVideoDoCartao } from '@/components/VideoDoCartao';
import { usePainel } from '../PainelContexto';

const POR_PAGINA = 12;
const TIPOS = ['modelo', 'imagem', 'video'];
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

  const { data: itens, error } = await consultarComVideos(colunas => sb.from('media_items')
    .select(colunas)
    .in('id_modulo', ids).eq('status', 'aprovado')
    .order('created_at', { ascending: false }),
  'id_media_items, titulo, tipo, url, id_modulo, id_autor, created_at, autor:id_autor (nome)');
  if (error) return { erro: error.message };
  return { programas: programas ?? [], modulos: modulos ?? [], itens: (await juntarCapas(sb, itens)).itens };
}

/* ─── Peças ───────────────────────────────────────────────────────── */

function Iniciais({ nome }) {
  const letras = String(nome ?? '?').trim().split(/\s+/).filter(Boolean);
  const iniciais = ((letras[0]?.[0] ?? '?') + (letras.length > 1 ? letras.at(-1)[0] : '')).toUpperCase();
  return (
    <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-acao/10 text-[11px] font-semibold text-acao">
      {iniciais}
    </span>
  );
}

/** O cartão de um trabalho; se tiver vídeo, toca ao passar o rato */
function Cartao({ item, meta, autor, etiqueta, onAbrir }) {
  const comum = useTranslations('comum');
  const { aTocar, eventos } = useVideoDoCartao(item.video);
  return (
    <button
      type="button"
      onClick={onAbrir}
      {...eventos}
      className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-linha bg-superficie text-left transition hover:border-linha-2 hover:shadow-md"
    >
      <span className="relative block aspect-video w-full overflow-hidden border-b border-linha bg-mosaico">
        <Capa item={item} />
        {aTocar && <VideoDoCartao key={aTocar} url={aTocar} />}
        <span className="absolute right-2 top-2 rounded-md bg-superficie/90 px-2 py-0.5 text-[11px] font-medium text-tinta-2">
          {[tipoMedia(item), item.video && 'video'].filter(Boolean).map(tipo => comum(`tipos.${tipo}`)).join(' + ')}
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-1 p-4">
        <span className="truncate font-semibold text-tinta">{item.titulo || comum('semTitulo')}</span>
        <span className="truncate text-sm text-cinza">{meta}</span>
        <span className="mt-2 flex items-center gap-2 border-t border-linha pt-3">
          <Iniciais nome={item.autor?.nome} />
          <span className="min-w-0 truncate text-sm text-tinta-2">{autor}</span>
          {etiqueta && <span className="ml-auto shrink-0 rounded-full bg-acao/10 px-2 py-0.5 text-[11px] font-semibold text-acao">{etiqueta}</span>}
        </span>
      </span>
    </button>
  );
}

/* ─── Página ──────────────────────────────────────────────────────── */

export default function PainelBiblioteca() {
  const texto = useTranslations('painel.biblioteca');
  const geral = useTranslations('painel.geral');
  const ordens = useTranslations('painel.ordens');
  const comum = useTranslations('comum');
  const data = useData();
  const p = usePainel();
  const t = p.termos;
  const agrup = useMemo(() => agrupamentos(p.termos, p.config), [p.termos, p.config]);

  const [dados, setDados] = useState(null);
  const [escolhaModulo, setEscolhaModulo] = useState(null); // null: a escolha inicial (as minhas, se houver)
  const [tipo, setTipo] = useState('');
  const [procura, setProcura] = useState('');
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
    () => ordenar(filtrarBiblioteca(dados?.itens, { idsModulos, tipo, texto: procura, tipoDe: tipoMedia }), ordem),
    [dados, idsModulos, tipo, procura, ordem],
  );
  const visiveis = lista.slice(0, mostrar);
  const selecionado = dados?.itens?.find(i => i.id_media_items === aberto) ?? null;
  const moduloDe = id => modulos.find(m => m.id_modulo === id);
  const comFiltros = Boolean(tipo || procura.trim() || (escolhaModulo && escolhaModulo !== (temMeus ? 'meus' : 'todos')));

  const mudar = f => v => { f(v); setMostrar(POR_PAGINA); };
  const limpar = () => { setEscolhaModulo(null); setTipo(''); setProcura(''); setMostrar(POR_PAGINA); };

  // Os termos desta entidade, como as frases os pedem
  const trabalhos = minuscula(t.trabalho.plural);
  const biblioteca = minuscula(t.biblioteca.singular);
  const modulosEmFrase = minuscula(t.modulo.plural);
  const entidade = minuscula(t.entidade.singular);
  const genero = t.trabalho.genero;
  const generoModulo = t.modulo.genero;
  const generoBiblioteca = t.biblioteca.genero;
  const autorDe = item => item.autor?.nome ?? geral('autorDesconhecido');

  if (p.config && p.config.biblioteca === false) {
    return (
      <div className="mx-auto max-w-3xl p-4 sm:p-8">
        <h1 className="text-2xl font-bold text-tinta">{t.biblioteca.singular}</h1>
        <p className="mt-2 text-sm text-cinza">
          {texto('desligada', { biblioteca, entidade, genero: generoBiblioteca })}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-tinta">{t.biblioteca.singular}</h1>
      <p className="mt-1 text-sm text-cinza">
        {texto('descricao', {
          trabalhos, modulos: modulosEmFrase, modulo: minuscula(t.modulo.singular), entidade,
          genero, generoModulo, generoEntidade: t.entidade.genero,
        })}
      </p>

      {!dados ? (
        <p className="mt-8 text-sm text-cinza">{geral('aCarregar')}</p>
      ) : dados.erro ? (
        <p className="mt-8 text-sm text-ecgm-r">{geral('erroCarregar', { erro: dados.erro })}</p>
      ) : dados.itens.length === 0 ? (
        <div className="mt-8 rounded-xl border border-linha bg-superficie p-8 text-center">
          <p className="font-medium text-tinta">{texto('vazio', { trabalhos, biblioteca, genero, generoBiblioteca })}</p>
          {p.tem?.('submeter_trabalhos') && (
            <Link href="/painel/trabalhos" className="botao-acao mt-4">{texto('enviarPrimeiro', { genero })}</Link>
          )}
        </div>
      ) : (
        <>
          {/* Procura e filtros */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_repeat(2,minmax(0,1fr))_minmax(0,1.1fr)]">
            <label className="block">
              <span className="sr-only">{texto('procurar')}</span>
              <input
                type="search"
                value={procura}
                onChange={e => mudar(setProcura)(e.target.value)}
                placeholder={texto('procurarPor')}
                className={`${selectCls} w-full pr-3`}
              />
            </label>
            <label className="block">
              <span className="sr-only">{t.modulo.singular}</span>
              <select value={modulo} onChange={e => mudar(setEscolhaModulo)(e.target.value)} className={`${selectCls} w-full`}>
                {temMeus && <option value="meus">{texto('osTeus', { modulos: modulosEmFrase, genero: generoModulo })}</option>}
                <option value="todos">{texto('todosOs', { modulos: modulosEmFrase, genero: generoModulo })}</option>
                <optgroup label={t.modulo.plural}>
                  {modulos.map(m => {
                    const grupo = anoSemestre(m.ano, m.semestre, agrup);
                    return <option key={m.id_modulo} value={m.id_modulo}>{m.nome}{grupo ? ` · ${grupo}` : ''}</option>;
                  })}
                </optgroup>
              </select>
            </label>
            <label className="block">
              <span className="sr-only">{texto('tipo')}</span>
              <select value={tipo} onChange={e => mudar(setTipo)(e.target.value)} className={`${selectCls} w-full`}>
                <option value="">{texto('todosOsTipos')}</option>
                {TIPOS.map(id => <option key={id} value={id}>{texto(`tipos.${id}`)}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="sr-only">{texto('ordenar')}</span>
              <select value={ordem} onChange={e => setOrdem(e.target.value)} className={`${selectCls} w-full`}>
                {Object.keys(ORDENS).map(id => <option key={id} value={id}>{texto('ordenarPor', { ordem: ordens(id) })}</option>)}
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-cinza">
            <span role="status">{lista.length > 0 && contar(t.trabalho, lista.length)}</span>
            {comFiltros && <button type="button" onClick={limpar} className="text-acao hover:underline">{texto('limparFiltros')}</button>}
          </div>

          {lista.length === 0 ? (
            <div className="mt-4 rounded-xl border border-linha bg-superficie p-8 text-center text-sm text-cinza">
              {modulo === 'meus' && !tipo && !procura.trim()
                ? <>{texto('vazioNosTeus', { trabalhos, modulos: modulosEmFrase, genero, generoModulo })}{' '}
                    <button type="button" onClick={() => mudar(setEscolhaModulo)('todos')} className="text-acao hover:underline">
                      {texto('verTodosOs', { modulos: modulosEmFrase, genero: generoModulo })}
                    </button></>
                : texto('nadaEncontrado')}
            </div>
          ) : (
            <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visiveis.map(item => {
                const meu = item.id_autor && item.id_autor === p.utilizador?.id;
                return (
                  <li key={item.id_media_items}>
                    <Cartao
                      item={item}
                      meta={[moduloDe(item.id_modulo)?.nome, data(item.created_at)].filter(Boolean).join(' · ')}
                      autor={autorDe(item)}
                      etiqueta={meu && texto('teu', { genero })}
                      onAbrir={() => setAberto(item.id_media_items)}
                    />
                  </li>
                );
              })}
            </ul>
          )}

          {visiveis.length < lista.length && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-cinza">{geral('aMostrar', { n: visiveis.length, total: lista.length, trabalhos })}</p>
              <button type="button" onClick={() => setMostrar(n => n + POR_PAGINA)} className="botao">{geral('carregarMais')}</button>
            </div>
          )}
        </>
      )}

      {selecionado && (
        <Modal titulo={t.trabalho.singular} onClose={() => setAberto(null)} largura="max-w-2xl">
          <div className="space-y-4">
            <Previsualizacao item={selecionado} />
            {selecionado.video && <Previsualizacao item={selecionado.video} />}
            <div>
              <h2 className="text-xl font-semibold text-tinta">{selecionado.titulo || comum('semTitulo')}</h2>
              <p className="mt-1 flex items-center gap-2 text-sm text-tinta-2">
                <Iniciais nome={selecionado.autor?.nome} />
                {autorDe(selecionado)}
              </p>
              <p className="mt-2 text-sm text-cinza">
                {(() => {
                  const m = moduloDe(selecionado.id_modulo);
                  return [m?.nome, m && anoSemestre(m.ano, m.semestre, agrup), comum(`tipos.${tipoMedia(selecionado)}`), data(selecionado.created_at)]
                    .filter(Boolean).join(' · ');
                })()}
              </p>
            </div>
            {(() => {
              const link = linkNoSite(selecionado, { slugEntidade: p.entidade?.slug, modulos, programas: dados?.programas });
              return link && <Link href={link} className="botao">{geral('verNoSite')} ↗</Link>;
            })()}
          </div>
        </Modal>
      )}
    </div>
  );
}
