'use client';

/**
 * Os meus trabalhos (maquete B02).
 * Os trabalhos da pessoa nesta entidade (e os pessoais, ainda sem módulo),
 * com o filtro por estado, a ordem e o detalhe de cada um. Um trabalho
 * pessoal ou rejeitado edita-se e envia-se para aprovação; um pendente
 * pode deixar de estar enviado; um aprovado pode ser retirado. Num módulo
 * onde a própria pessoa aprova, o trabalho é publicado logo.
 * Um trabalho com modelo 3D pode ter um vídeo, feito no criador: aparece no
 * detalhe do trabalho, e não como um trabalho à parte.
 * Quem pode fazer o quê decide-o a base de dados (proteger_media e
 * bloquear_trabalho_em_decisao); a página só oferece o que faz sentido.
 */

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { contar, minuscula, novo, osMeus } from '@/lib/terminologia';
import { agrupamentos } from '@/lib/rotulos';
import { modulosOndePode } from '@/lib/painel';
import { ESTADOS, ORDENS, contarPorEstado, estadoAoEnviar, linkNoSite, ordenar, trabalhosDaEntidade } from '@/lib/trabalhos';
import { COLUNAS_VIDEO, ficheirosDoTrabalho, ficheirosDoVideo, idDoEndereco, juntarVideos, linkFazerVideo, semColunasDoVideo } from '@/lib/videoDoTrabalho';
import { EVENTO_NOTIFICACAO_NOVA } from '@/lib/notificacoes';
import { avisarTrabalhoMudou } from '@/lib/conversas';
import { apagarFicheiro } from '@/lib/envio';
import { erroDaBase } from '@/lib/erros';
import { Modal } from '@/components/tipos/ui';
import { Confirmar } from '@/components/painel/Pagina';
import { Capa, Estado, useData } from '@/components/painel/Trabalho';
import { usePainel } from '../PainelContexto';
import { DetalheTrabalho, FormTrabalho } from './pecas';

const COLUNAS = 'id_media_items, titulo, tipo, url, status, id_modulo, created_at';
/** Colunas de migrações que podem ainda não ter sido corridas: sem elas, a página funciona na mesma */
const OPCIONAIS = [
  { colunas: ', motivo_rejeicao, decidido_em', erro: /motivo_rejeicao|decidido_em/, falta: 'semMigracao' }, // 20261129_motivo_rejeicao.sql
  { colunas: ', descricao', erro: /descricao/, falta: 'semDescricao' },                                    // 20261206_armazenamento.sql
  { colunas: ', capa_url, estudio', erro: /capa_url|estudio/, falta: 'semCapa' },                           // 20261215_capas_estudio.sql
  { colunas: `, ${COLUNAS_VIDEO}`, erro: { test: message => semColunasDoVideo({ message }) }, falta: 'semVideo' }, // 20261224_video_do_trabalho.sql
];
const POR_PAGINA = 12;
/** Notificações que mudam o estado de um trabalho meu */
const AVISOS = ['conteudo_aprovado', 'conteudo_rejeitado', 'conteudo_removido'];

/* ─── Dados ───────────────────────────────────────────────────────── */

async function buscar({ idEntidade, idUtilizador, papel, superadmin }) {
  const sb = createSupabaseBrowser();
  const { data: programas } = await sb.from('programa').select('id_programa, codigo').eq('id_entidade', idEntidade);
  const idsProgramas = (programas ?? []).map(p => p.id_programa);
  const { data: modulos } = idsProgramas.length
    ? await sb.from('modulo').select('id_modulo, id_programa, nome, codigo, ano, semestre').in('id_programa', idsProgramas).order('nome')
    : { data: [] };

  const consulta = colunas => sb.from('media_items').select(colunas)
    .eq('id_autor', idUtilizador).in('status', ESTADOS)
    .order('created_at', { ascending: false });

  // Tira as colunas que ainda não existem, uma a uma, e lembra-se do que falta
  let opcionais = OPCIONAIS;
  const faltas = {};
  let r;
  for (;;) {
    r = await consulta(COLUNAS + opcionais.map(o => o.colunas).join(''));
    const mensagem = r.error?.message ?? '';
    const falta = mensagem && opcionais.find(o => o.erro.test(mensagem));
    if (!falta) break;
    faltas[falta.falta] = true;
    opcionais = opcionais.filter(o => o !== falta);
  }
  if (r.error) return { erro: r.error.message };

  const lista = modulos ?? [];
  return {
    programas: programas ?? [],
    modulos: lista,
    itens: trabalhosDaEntidade(juntarVideos(r.data ?? []), lista.map(m => m.id_modulo)),
    idsEnvio: modulosOndePode('submeter_trabalhos', papel, lista, superadmin),
    idsAprovar: modulosOndePode('aprovar_trabalhos', papel, lista, superadmin), // aqui, enviar é publicar
    semMigracao: Boolean(faltas.semMigracao),
    semDescricao: Boolean(faltas.semDescricao),
    semCapa: Boolean(faltas.semCapa),
    semVideo: Boolean(faltas.semVideo),
  };
}

/* ─── Página ──────────────────────────────────────────────────────── */

export default function PainelMeusTrabalhos({ searchParams }) {
  const { ver } = use(searchParams); // o trabalho a abrir (o criador de vídeo volta para aqui)
  const router = useRouter();
  const texto = useTranslations('painel.trabalhos');
  const doTrabalho = useTranslations('painel.trabalho');
  const doVideo = useTranslations('painel.trabalhos.video');
  const geral = useTranslations('painel.geral');
  const ordens = useTranslations('painel.ordens');
  const erros = useTranslations('painel.erros');
  const comum = useTranslations('comum');
  const data = useData();
  const p = usePainel();
  const t = p.termos;
  const agrup = useMemo(() => agrupamentos(p.termos, p.config), [p.termos, p.config]);

  const [dados, setDados] = useState(null);
  const [filtro, setFiltro] = useState('todos');
  const [ordem, setOrdem] = useState('recentes');
  const [mostrar, setMostrar] = useState(POR_PAGINA);
  const [aberto, setAberto] = useState(() => idDoEndereco(ver)); // id do trabalho no detalhe
  // Já nesta página, uma ligação para outro trabalho (a janela das mensagens) também o abre
  const [verVisto, setVerVisto] = useState(ver);
  if (verVisto !== ver) {
    setVerVisto(ver);
    if (ver) setAberto(idDoEndereco(ver));
  }
  const fecharDetalhe = useCallback(() => {
    setAberto(null);
    if (ver) router.replace('/painel/trabalhos', { scroll: false });
  }, [ver, router]);
  const [form, setForm] = useState(null);         // { item } (editar) ou { item: null } (novo)
  const [aTratar, setATratar] = useState(false);
  const [confirmar, setConfirmar] = useState(null); // { acao: 'apagar' | 'retirar' | 'apagarVideo', item }
  const [aviso, setAviso] = useState(null);

  const idEntidade = p.entidade?.id_entidade;
  const idUtilizador = p.utilizador?.id;
  const pedido = useCallback(
    () => buscar({ idEntidade, idUtilizador, papel: p.papel, superadmin: p.superadmin }),
    [idEntidade, idUtilizador, p.papel, p.superadmin],
  );

  useEffect(() => {
    if (!idEntidade || !idUtilizador) return;
    let ativo = true;
    pedido().then(r => { if (ativo) setDados(r); });
    return () => { ativo = false; };
  }, [idEntidade, idUtilizador, pedido]);

  // Uma decisão sobre um trabalho meu (notificação em tempo real) atualiza a lista e os contadores
  useEffect(() => {
    function aoNotificar(e) {
      if (AVISOS.includes(e.detail?.tipo)) pedido().then(setDados);
    }
    window.addEventListener(EVENTO_NOTIFICACAO_NOVA, aoNotificar);
    return () => window.removeEventListener(EVENTO_NOTIFICACAO_NOVA, aoNotificar);
  }, [pedido]);

  const contas = useMemo(() => contarPorEstado(dados?.itens), [dados]);
  const lista = useMemo(
    () => ordenar((dados?.itens ?? []).filter(i => filtro === 'todos' || i.status === filtro), ordem),
    [dados, filtro, ordem],
  );
  const visiveis = lista.slice(0, mostrar);
  const selecionado = dados?.itens.find(i => i.id_media_items === aberto) ?? null;

  const moduloDe = id => dados?.modulos.find(m => m.id_modulo === id);
  const modulosEnvio = useMemo(
    () => (dados?.modulos ?? []).filter(m => dados.idsEnvio.includes(m.id_modulo)),
    [dados],
  );
  // Fazer vídeos é para quem pode usar o criador (e com a migração do vídeo já corrida)
  const podeCriar = Boolean(dados) && !dados.semVideo && p.itens.some(i => i.id === 'criador');
  const linkSite = item => linkNoSite(item, { slugEntidade: p.entidade?.slug, modulos: dados?.modulos, programas: dados?.programas });

  /* ─── Ações ─── */

  // Os termos desta entidade, como as frases os pedem
  const trabalhos = minuscula(t.trabalho.plural);
  const genero = t.trabalho.genero;
  const daBiblioteca = { biblioteca: minuscula(t.biblioteca.singular), genero: t.biblioteca.genero };
  const tituloDe = item => item.titulo || comum('semTitulo');
  const mensagemDe = (chave, item, mais) => texto(`avisos.${chave}`, { titulo: tituloDe(item), genero, ...mais });

  async function alterar(item, alteracao, mensagem) {
    setATratar(true);
    setAviso(null);
    const { data: linhas, error } = await createSupabaseBrowser()
      .from('media_items').update(alteracao).eq('id_media_items', item.id_media_items).select('id_media_items');
    setATratar(false);
    if (error || !linhas?.length) {
      setAviso({ erro: true, texto: error ? erroDaBase(error, erros) : texto('erroAlterar') });
      return false;
    }
    setAviso({ texto: mensagem });
    avisarTrabalhoMudou();
    setDados(await pedido());
    return true;
  }

  const nomeDoModulo = id => moduloDe(id)?.nome ?? minuscula(t.modulo.singular);
  const onEnviar = (item, idModulo) => {
    const status = estadoAoEnviar(idModulo, dados.idsAprovar);
    return alterar(item, { status, id_modulo: idModulo },
      mensagemDe(status === 'aprovado' ? 'publicadoEm' : 'enviadoEm', item, { modulo: nomeDoModulo(idModulo) }));
  };
  const onCancelar = item => alterar(item, { status: 'pessoal' }, mensagemDe('cancelado', item));
  // Retirar e apagar pedem confirmação na janela do site (Confirmar), como nas outras páginas do painel
  const onRetirar = item => setConfirmar({ acao: 'retirar', item });
  const onApagar = item => setConfirmar({ acao: 'apagar', item });

  async function retirar(item) {
    const ok = await alterar(item, { status: 'pessoal' }, doTrabalho('retirado', { titulo: tituloDe(item), ...daBiblioteca }));
    if (!ok) throw new Error(doTrabalho('erroRetirar'));
  }

  async function apagar(item) {
    setAviso(null);
    const { data: linhas, error } = await createSupabaseBrowser()
      .from('media_items').delete().eq('id_media_items', item.id_media_items).select('id_media_items');
    if (error || !linhas?.length) throw new Error(error ? erroDaBase(error, erros) : texto('erroApagar'));
    setAberto(null);
    setAviso({ texto: mensagemDe('apagado', item) });
    avisarTrabalhoMudou();
    // Depois da linha: se o ficheiro falhar, só fica um ficheiro sem uso, e não um trabalho sem ficheiro
    ficheirosDoTrabalho(item).forEach(url => apagarFicheiro(url).catch(() => {}));
    setDados(await pedido());
  }

  // O vídeo: num trabalho já público, pede a sua aprovação (ou publica-se logo, se a pessoa aprova no módulo)
  const avisoDoVideo = (chave, item) => doVideo(`avisos.${chave}`, { titulo: tituloDe(item) });
  function onEnviarVideo(item) {
    const status = estadoAoEnviar(item.id_modulo, dados.idsAprovar);
    return alterar(item.video, { status }, avisoDoVideo(status === 'aprovado' ? 'publicado' : 'enviado', item));
  }
  const onCancelarVideo = item => alterar(item.video, { status: 'pessoal' }, avisoDoVideo('cancelado', item));
  const onApagarVideo = item => setConfirmar({ acao: 'apagarVideo', item });

  async function apagarVideo(item) {
    setAviso(null);
    const { data: linhas, error } = await createSupabaseBrowser()
      .from('media_items').delete().eq('id_media_items', item.video.id_media_items).select('id_media_items');
    if (error || !linhas?.length) throw new Error(error ? erroDaBase(error, erros) : texto('erroApagar'));
    setAviso({ texto: avisoDoVideo('apagado', item) });
    ficheirosDoVideo(item.video).forEach(url => apagarFicheiro(url).catch(() => {}));
    setDados(await pedido());
  }

  async function onGuardar(valores, { fazerVideo = false } = {}) {
    const sb = createSupabaseBrowser();
    if (form.item) {
      const { url: antigo, capa_url: capaAntiga } = form.item;
      const ok = await alterar(form.item, valores, mensagemDe('alterado', valores));
      if (!ok) throw new Error(texto('erroGuardar'));
      if (valores.url && antigo && valores.url !== antigo) apagarFicheiro(antigo).catch(() => {}); // o ficheiro trocado
      if ('capa_url' in valores && capaAntiga && valores.capa_url !== capaAntiga) apagarFicheiro(capaAntiga).catch(() => {});
      setForm(null);
      return;
    }
    const { data: criado, error } = await sb.from('media_items')
      .insert({ ...valores, id_autor: idUtilizador }).select('id_media_items').single();
    if (error) throw new Error(erroDaBase(error, erros));
    if (fazerVideo) {
      router.push(linkFazerVideo(criado.id_media_items));
      return;
    }
    setForm(null);
    setFiltro('todos');
    setAviso({ texto: valores.status === 'aprovado'
      ? mensagemDe('publicadoEm', valores, { modulo: nomeDoModulo(valores.id_modulo) })
      : mensagemDe(valores.status === 'pendente' ? 'enviado' : 'guardado', valores) });
    setDados(await pedido());
    setAberto(criado.id_media_items);
  }

  const FILTROS = [{ id: 'todos', titulo: texto('todos', { genero }) }, ...ESTADOS.map(e => ({ id: e, titulo: doTrabalho(`estados.${e}`, { genero }) }))];

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-tinta">{osMeus(t.trabalho)}</h1>
          <p className="mt-1 text-sm text-cinza">{texto('descricao', { genero })}</p>
        </div>
        {dados && !dados.erro && (
          <button type="button" onClick={() => setForm({ item: null })} className="botao-acao">+ {novo(t.trabalho)}</button>
        )}
      </div>

      {aviso && (
        <div role="status" className={`mt-4 rounded-lg border px-4 py-2.5 text-sm ${aviso.erro ? 'border-ecgm-r/30 bg-ecgm-r/5 text-ecgm-r' : 'border-ecgm-g/30 bg-ecgm-g/5 text-tinta'}`}>
          {aviso.texto}
        </div>
      )}

      {!dados ? (
        <p className="mt-8 text-sm text-cinza">{geral('aCarregar')}</p>
      ) : dados.erro ? (
        <p className="mt-8 text-sm text-ecgm-r">{geral('erroCarregar', { erro: dados.erro })}</p>
      ) : contas.todos === 0 ? (
        <div className="mt-8 rounded-xl border border-linha bg-superficie p-8 text-center">
          <p className="font-medium text-tinta">{texto('vazio', { trabalhos })}</p>
          <p className="mt-1 text-sm text-cinza">{texto('vazioTexto')}</p>
          <button type="button" onClick={() => setForm({ item: null })} className="botao-acao mt-4">+ {novo(t.trabalho)}</button>
        </div>
      ) : (
        <>
          {/* Filtro por estado e ordem */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 max-w-full gap-2 overflow-x-auto pb-1" role="group" aria-label={texto('filtrar')}>
              {FILTROS.map(f => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filtro === f.id}
                  onClick={() => { setFiltro(f.id); setMostrar(POR_PAGINA); }}
                  className={`h-9 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm transition
                    ${filtro === f.id ? 'border-tinta bg-tinta font-semibold text-papel' : 'border-linha-2 text-tinta-2 hover:border-tinta'}`}
                >
                  {f.titulo} ({contas[f.id]})
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-cinza">
              {texto('ordenar')}
              <select
                value={ordem}
                onChange={e => setOrdem(e.target.value)}
                className="h-9 rounded-[10px] border border-linha-2 bg-superficie pl-3 pr-8 text-[14px] text-tinta focus:border-acao focus:outline-none"
              >
                {Object.keys(ORDENS).map(id => <option key={id} value={id}>{ordens(id)}</option>)}
              </select>
            </label>
          </div>

          {lista.length === 0 ? (
            <div className="mt-6 rounded-xl border border-linha bg-superficie p-8 text-center text-sm text-cinza">
              {texto('nenhumNesteEstado', { trabalhos })}
            </div>
          ) : (
            <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visiveis.map(item => {
                const modulo = moduloDe(item.id_modulo);
                return (
                  <li key={item.id_media_items}>
                    <button
                      type="button"
                      onClick={() => setAberto(item.id_media_items)}
                      className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-linha bg-superficie text-left transition hover:border-linha-2 hover:shadow-md"
                    >
                      <span className="block aspect-video w-full overflow-hidden border-b border-linha bg-mosaico">
                        <Capa item={item} />
                      </span>
                      <span className="flex flex-1 flex-col gap-1 p-4">
                        <span className="truncate font-semibold text-tinta">{tituloDe(item)}</span>
                        <span className="truncate text-sm text-cinza">
                          {[modulo?.nome, data(item.created_at)].filter(Boolean).join(' · ')}
                        </span>
                        <span className="mt-2 flex items-center justify-between gap-2">
                          <Estado estado={item.status} t={t.trabalho} />
                          {item.video && <span className="ml-auto truncate text-xs text-cinza">{doVideo('noCartao', { estado: item.video.status })}</span>}
                          <span aria-hidden="true" className="text-lg leading-none text-cinza group-hover:text-tinta">⋯</span>
                        </span>
                        {item.status === 'rejeitado' && (
                          <span className="mt-1 line-clamp-2 text-xs text-cinza">
                            {texto('motivoNoCartao', { motivo: item.motivo_rejeicao ?? texto('veANotificacao') })}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {lista.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-cinza">
                {visiveis.length === lista.length
                  ? contar(t.trabalho, lista.length)
                  : geral('aMostrar', { n: visiveis.length, total: lista.length, trabalhos })}
              </p>
              {visiveis.length < lista.length && (
                <button type="button" onClick={() => setMostrar(n => n + POR_PAGINA)} className="botao">{geral('carregarMais')}</button>
              )}
            </div>
          )}

          {dados.idsEnvio.length === 0 && (
            <p className="mt-6 text-xs text-cinza">
              {texto('semModulos', {
                trabalhos, modulo: minuscula(t.modulo.singular), entidade: minuscula(t.entidade.singular),
                genero, generoModulo: t.modulo.genero, generoEntidade: t.entidade.genero,
              })}
            </p>
          )}
        </>
      )}

      {/* Enquanto a confirmação está aberta, o detalhe sai (volta se se cancelar): uma janela de cada vez */}
      {selecionado && !form && !confirmar && (
        <Modal titulo={t.trabalho.singular} onClose={fecharDetalhe} largura="max-w-2xl">
          <DetalheTrabalho
            key={selecionado.id_media_items + selecionado.status}
            item={selecionado}
            termos={t}
            agrup={agrup}
            modulo={moduloDe(selecionado.id_modulo)}
            linkSite={linkSite(selecionado)}
            modulosEnvio={modulosEnvio}
            idsPublicar={dados.idsAprovar}
            semMigracao={dados?.semMigracao}
            aTratar={aTratar}
            onEnviar={onEnviar}
            onEditar={item => setForm({ item })}
            onCancelar={onCancelar}
            onRetirar={onRetirar}
            onApagar={onApagar}
            podeCriar={podeCriar}
            onEnviarVideo={onEnviarVideo}
            onCancelarVideo={onCancelarVideo}
            onApagarVideo={onApagarVideo}
          />
        </Modal>
      )}

      {form && (
        <Modal titulo={form.item ? texto('editarTitulo', { trabalho: minuscula(t.trabalho.singular) }) : novo(t.trabalho)} onClose={() => setForm(null)} largura="max-w-4xl">
          <FormTrabalho
            item={form.item}
            termos={t}
            agrup={agrup}
            modulosEnvio={modulosEnvio}
            idsPublicar={dados.idsAprovar}
            semDescricao={dados?.semDescricao}
            semCapa={dados?.semCapa}
            podeCriar={podeCriar}
            onGuardar={onGuardar}
            onFechar={() => setForm(null)}
          />
        </Modal>
      )}

      {confirmar?.acao === 'retirar' && (
        <Confirmar
          titulo={doTrabalho('retirarTitulo', daBiblioteca)}
          botao={geral('retirar')}
          onConfirmar={() => retirar(confirmar.item)}
          onClose={() => setConfirmar(null)}
        >
          <p>{doTrabalho.rich('retirarPergunta', { titulo: tituloDe(confirmar.item), ...daBiblioteca, b: partes => <b>{partes}</b> })}</p>
          <p>{texto('retirarTexto', { genero })}</p>
        </Confirmar>
      )}
      {confirmar?.acao === 'apagar' && (
        <Confirmar
          titulo={texto('apagarTitulo', { trabalho: minuscula(t.trabalho.singular) })}
          onConfirmar={() => apagar(confirmar.item)}
          onClose={() => setConfirmar(null)}
        >
          <p>{texto.rich('apagarPergunta', { titulo: tituloDe(confirmar.item), b: partes => <b>{partes}</b> })}</p>
          <p>{texto('apagarTexto')}</p>
        </Confirmar>
      )}
      {confirmar?.acao === 'apagarVideo' && (
        <Confirmar
          titulo={doVideo('apagar')}
          onConfirmar={() => apagarVideo(confirmar.item)}
          onClose={() => setConfirmar(null)}
        >
          <p>{doVideo.rich('apagarPergunta', { titulo: tituloDe(confirmar.item), b: partes => <b>{partes}</b> })}</p>
          <p>{doVideo('apagarTexto', { trabalho: minuscula(t.trabalho.singular), genero })}</p>
        </Confirmar>
      )}
    </div>
  );
}
