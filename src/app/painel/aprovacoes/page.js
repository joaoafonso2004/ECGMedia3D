'use client';

/**
 * Aprovações (maquete B05 e, no telemóvel, MB05).
 * Os trabalhos enviados nos módulos onde a pessoa aprova, em três
 * separadores: pendentes, aprovados e rejeitados. No computador, o detalhe
 * abre à direita; no telemóvel, dentro do próprio cartão.
 * Rejeitar pede um motivo (obrigatório), que segue na notificação.
 * O modelo, a capa e o vídeo de um trabalho são um só pedido. O vídeo junto a
 * um trabalho já público é um pedido à parte, que não mexe no trabalho.
 * Quem pode aprovar decide-o a base de dados (tem_permissao); a página só
 * mostra os módulos onde a pessoa aprova (modulosOndePode).
 */

import Link from 'next/link';
import { use, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { minuscula, maiuscula } from '@/lib/terminologia';
import { agrupamentos } from '@/lib/rotulos';
import { modulosOndePode } from '@/lib/painel';
import { ordenar } from '@/lib/trabalhos';
import { EVENTO_NOTIFICACAO_NOVA } from '@/lib/notificacoes';
import { avisarTrabalhoMudou } from '@/lib/conversas';
import { erroDaBase } from '@/lib/erros';
import { juntarCapas } from '@/lib/capas';
import { chaveDoPedido, consultarComVideos, idDoEndereco, pedidosDeAprovacao, videoDoPedido } from '@/lib/videoDoTrabalho';
import { usePainel } from '../PainelContexto';
import { Estado, Miniatura, useData } from '@/components/painel/Trabalho';
import { Confirmar } from '@/components/painel/Pagina';
import { Detalhe } from './pecas';

const COLUNAS = 'id_media_items, titulo, tipo, url, status, id_modulo, created_at, id_autor, autor:id_autor (nome)';
const COLUNAS_DECISAO = ', motivo_rejeicao, decidido_em';
/** O estado de um vídeo escreve-se no masculino, seja qual for o termo do trabalho */
const VIDEO = { genero: 'm' };
const SEPARADORES = ['pendente', 'aprovado', 'rejeitado'];

/* ─── Ecrã largo (computador) ou estreito (telemóvel) ─────────────── */
const LARGO = '(min-width: 1024px)';
function useEcraLargo() {
  return useSyncExternalStore(
    aviso => {
      const mq = window.matchMedia(LARGO);
      mq.addEventListener('change', aviso);
      return () => mq.removeEventListener('change', aviso);
    },
    () => window.matchMedia(LARGO).matches,
    () => true,
  );
}

/* ─── Dados ───────────────────────────────────────────────────────── */

async function buscar({ idEntidade, papel, superadmin }) {
  const sb = createSupabaseBrowser();
  const { data: programas } = await sb.from('programa').select('id_programa').eq('id_entidade', idEntidade);
  const idsProgramas = (programas ?? []).map(p => p.id_programa);
  const { data: modulos } = idsProgramas.length
    ? await sb.from('modulo').select('id_modulo, id_programa, nome, codigo, ano, semestre').in('id_programa', idsProgramas).order('nome')
    : { data: [] };

  const ids = modulosOndePode('aprovar_trabalhos', papel, modulos ?? [], superadmin);
  if (ids.length === 0) return { modulos: modulos ?? [], ids, itens: [], numeros: {}, semMigracao: false };

  const consulta = colunas => sb.from('media_items').select(colunas)
    .in('id_modulo', ids).in('status', ['pendente', 'aprovado', 'rejeitado'])
    .order('created_at', { ascending: false });

  // Sem a migração 20261129_motivo_rejeicao.sql, as colunas da decisão ainda não existem
  let semMigracao = false;
  let r = await consultarComVideos(consulta, COLUNAS + COLUNAS_DECISAO);
  if (r.error && /motivo_rejeicao|decidido_em/.test(r.error.message)) {
    semMigracao = true;
    r = await consultarComVideos(consulta, COLUNAS);
  }
  if (r.error) return { erro: r.error.message };

  // O número de cada autor nesta entidade (número de aluno, mecanográfico…), se a pessoa o puder ver
  const autores = [...new Set((r.data ?? []).map(i => i.id_autor).filter(Boolean))];
  const { data: membros } = autores.length
    ? await sb.from('membros_entidade').select('id_utilizador, identificador').eq('id_entidade', idEntidade).in('id_utilizador', autores)
    : { data: [] };
  const numeros = Object.fromEntries((membros ?? []).filter(m => m.identificador).map(m => [m.id_utilizador, m.identificador]));

  // A descrição de cada trabalho (sem a migração 20261206_armazenamento.sql, a coluna ainda não existe e fica sem ela)
  const { itens } = await juntarCapas(sb, r.data); // as capas dos modelos 3D (migração 20261215_capas_estudio.sql)
  const { data: descricoes } = itens.length
    ? await sb.from('media_items').select('id_media_items, descricao').in('id_media_items', itens.map(i => i.id_media_items))
    : { data: [] };
  const descricaoDe = new Map((descricoes ?? []).map(d => [d.id_media_items, d.descricao]));

  return {
    modulos: modulos ?? [], ids, numeros, semMigracao,
    itens: ordenar(pedidosDeAprovacao(itens.map(i => ({ ...i, descricao: descricaoDe.get(i.id_media_items) ?? null }))), 'recentes'),
  };
}

/* ─── Página ──────────────────────────────────────────────────────── */

export default function PainelAprovacoes({ searchParams }) {
  const router = useRouter();
  const { ver } = use(searchParams); // o trabalho a abrir (a janela das mensagens liga para aqui)
  const texto = useTranslations('painel.aprovacoes');
  const doTrabalho = useTranslations('painel.trabalho');
  const geral = useTranslations('painel.geral');
  const erros = useTranslations('painel.erros');
  const comum = useTranslations('comum');
  const doSite = useTranslations('site.modulo');
  const data = useData();
  const p = usePainel();
  const largo = useEcraLargo();
  const t = p.termos;
  const agrup = useMemo(() => agrupamentos(p.termos, p.config), [p.termos, p.config]);

  const [dados, setDados] = useState(null);
  const [separador, setSeparador] = useState('pendente');
  const [filtroModulo, setFiltroModulo] = useState('');
  const [aberto, setAberto] = useState(null);
  const [aTratar, setATratar] = useState(false);
  const [retirar, setRetirar] = useState(null); // o trabalho aprovado à espera de confirmação para sair
  const [aviso, setAviso] = useState(null);
  const [novos, setNovos] = useState([]);

  // Abre o separador do estado em que o trabalho está; escolher outro à mão volta a mandar
  const [verVisto, setVerVisto] = useState(null);
  if (dados && ver !== verVisto) {
    setVerVisto(ver);
    const item = dados.itens?.find(i => i.id_media_items === idDoEndereco(ver));
    if (item) {
      setSeparador(item.status);
      setFiltroModulo('');
      setAberto(chaveDoPedido(item));
    }
  }
  // Aberto o trabalho, o endereço volta ao normal: a mesma ligação volta a funcionar
  useEffect(() => {
    if (ver && ver === verVisto) router.replace('/painel/aprovacoes', { scroll: false });
  }, [ver, verVisto, router]);

  const idEntidade = p.entidade?.id_entidade;
  const pedido = useCallback(
    () => buscar({ idEntidade, papel: p.papel, superadmin: p.superadmin }),
    [idEntidade, p.papel, p.superadmin],
  );

  useEffect(() => {
    if (!idEntidade) return;
    let ativo = true;
    pedido().then(r => { if (ativo) setDados(r); });
    return () => { ativo = false; };
  }, [idEntidade, pedido]);

  // Um pedido novo (notificação em tempo real) atualiza a lista sem recarregar a página
  useEffect(() => {
    function aoNotificar(e) {
      const n = e.detail;
      if (n?.tipo !== 'submissao_pendente') return;
      if (n.id_media_items) setNovos(prev => [...new Set([...prev, n.id_media_items])]);
      pedido().then(setDados);
    }
    window.addEventListener(EVENTO_NOTIFICACAO_NOVA, aoNotificar);
    return () => window.removeEventListener(EVENTO_NOTIFICACAO_NOVA, aoNotificar);
  }, [pedido]);

  const porEstado = useMemo(() => {
    const itens = (dados?.itens ?? []).filter(i => !filtroModulo || String(i.id_modulo) === filtroModulo);
    return {
      pendente: itens.filter(i => i.status === 'pendente'),
      aprovado: itens.filter(i => i.status === 'aprovado'),
      rejeitado: itens.filter(i => i.status === 'rejeitado'),
    };
  }, [dados, filtroModulo]);

  const lista = porEstado[separador];
  // No computador, há sempre um aberto (o primeiro, se nenhum foi escolhido)
  const selecionado = lista.find(i => chaveDoPedido(i) === aberto) ?? (largo ? lista[0] : null);
  const moduloDe = id => dados?.modulos.find(m => m.id_modulo === id);

  // fechar: aprovar, rejeitar e retirar fecham o detalhe; corrigir o texto deixa-o aberto
  // item: a linha que muda, que pode ser a do trabalho ou a do seu vídeo
  async function decidir(item, alteracao, mensagem, fechar = true) {
    setATratar(true);
    setAviso(null);
    const { data: linhas, error } = await createSupabaseBrowser()
      .from('media_items').update(alteracao).eq('id_media_items', item.id_media_items).select('id_media_items');
    setATratar(false);
    if (error || !linhas?.length) {
      setAviso({ erro: true, texto: error ? erroDaBase(error, erros) : texto('jaNaoPodes') });
      return false;
    }
    setAviso({ texto: mensagem });
    avisarTrabalhoMudou();
    if (fechar) setAberto(null);
    setDados(await pedido());
    return true;
  }

  // Os termos desta entidade, como as frases os pedem
  const trabalhos = minuscula(t.trabalho.plural);
  const modulo = minuscula(t.modulo.singular);
  const modulos = minuscula(t.modulo.plural);
  const biblioteca = minuscula(t.biblioteca.singular);
  const genero = t.trabalho.genero;
  const generoModulo = t.modulo.genero;
  const naBiblioteca = { biblioteca, genero: t.biblioteca.genero };
  const tituloDe = item => item.titulo || comum('semTitulo');

  const autorDe = item => item.autor?.nome ?? texto('oAutor');
  const alvoDe = item => (item.soVideo ? item.video : item);
  const frase = (chave, item, soVideo = item.soVideo) =>
    texto(soVideo ? `video.${chave}` : chave, { titulo: tituloDe(item), autor: autorDe(item), genero });
  const onAprovar = item => decidir(alvoDe(item), { status: 'aprovado' }, frase('aprovado', item));
  const rejeicao = motivo => (dados?.semMigracao ? { status: 'rejeitado' } : { status: 'rejeitado', motivo_rejeicao: motivo });
  const onRejeitar = (item, motivo) => decidir(alvoDe(item), rejeicao(motivo), frase('rejeitado', item));
  // Só o vídeo de um pedido com os dois: o trabalho continua à espera de decisão
  const onRejeitarVideo = (item, motivo) => decidir(item.video, rejeicao(motivo), frase('rejeitado', item, true), false);
  // Corrigir o título e a descrição não decide nada: o estado fica como estava
  const onGuardarTexto = (item, mudanca) => decidir(item, mudanca,
    texto('textoGuardado', { titulo: mudanca.titulo ?? tituloDe(item) }), false);
  // Retirar pede confirmação na janela do site (Confirmar), como nas outras páginas do painel
  const onRetirar = (item, soVideo = false) => setRetirar({ ...item, soVideo });
  async function confirmarRetirar(item) {
    if (item.soVideo) {
      if (!(await decidir(item.video, { status: 'pessoal' }, frase('retirado', item), false))) throw new Error(doTrabalho('erroRetirar'));
      return;
    }
    const ok = await decidir(item, { status: 'pessoal' }, doTrabalho('retirado', { titulo: tituloDe(item), ...naBiblioteca }));
    if (!ok) throw new Error(doTrabalho('erroRetirar'));
  }

  const detalhe = item => (
    <Detalhe
      key={chaveDoPedido(item)}
      item={item}
      video={videoDoPedido(item)}
      termos={t}
      agrup={agrup}
      modulo={moduloDe(item.id_modulo)}
      numero={dados?.numeros?.[item.id_autor]}
      meu={item.id_autor === p.utilizador?.id}
      aTratar={aTratar}
      semMigracao={dados?.semMigracao}
      onAprovar={onAprovar}
      onRejeitar={onRejeitar}
      onRejeitarVideo={onRejeitarVideo}
      onRetirar={onRetirar}
      onGuardarTexto={onGuardarTexto}
    />
  );

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-tinta">{texto('titulo')}</h1>
      <p className="mt-1 text-sm text-cinza">
        {texto('descricao', {
          trabalhos: maiuscula(trabalhos), modulos, biblioteca, genero, generoModulo, generoBiblioteca: t.biblioteca.genero,
        })}
      </p>

      {aviso && (
        <div role="status" className={`mt-4 rounded-lg border px-4 py-2.5 text-sm ${aviso.erro ? 'border-ecgm-r/30 bg-ecgm-r/5 text-ecgm-r' : 'border-ecgm-g/30 bg-ecgm-g/5 text-tinta'}`}>
          {aviso.texto}
        </div>
      )}

      {!dados ? (
        <p className="mt-8 text-sm text-cinza">{geral('aCarregar')}</p>
      ) : dados.erro ? (
        <p className="mt-8 text-sm text-ecgm-r">{geral('erroCarregar', { erro: dados.erro })}</p>
      ) : dados.ids.length === 0 ? (
        <div className="mt-8 rounded-xl border border-linha bg-superficie p-6 text-sm text-cinza">
          {texto('semModulos', { trabalhos, modulo, entidade: minuscula(t.entidade.singular), genero: t.entidade.genero, generoModulo })}
        </div>
      ) : (
        <>
          {/* Separadores e filtro */}
          <div className="mt-6 flex flex-wrap items-end justify-between gap-3 shadow-[inset_0_-1px_0_var(--color-linha)]">
            <div role="tablist" aria-label={texto('estado')} className="flex min-w-0 max-w-full gap-1 overflow-x-auto">
              {SEPARADORES.map(s => (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={separador === s}
                  onClick={() => { setSeparador(s); setAberto(null); }}
                  className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition sm:px-4
                    ${separador === s ? 'border-acao text-tinta' : 'border-transparent text-cinza hover:text-tinta'}`}
                >
                  {texto(`separadores.${s}`, { genero })} ({porEstado[s].length})
                </button>
              ))}
            </div>
            {dados.ids.length > 1 && (
              <div className="pb-2">
                <label htmlFor="filtro-modulo" className="sr-only">{t.modulo.singular}</label>
                <select
                  id="filtro-modulo"
                  value={filtroModulo}
                  onChange={e => { setFiltroModulo(e.target.value); setAberto(null); }}
                  className="h-9 rounded-[10px] border border-linha-2 bg-superficie pl-3 pr-8 text-[14px] text-tinta focus:border-acao focus:outline-none"
                >
                  <option value="">{texto('todos', { modulo: t.modulo.singular, genero: generoModulo })}</option>
                  {dados.modulos.filter(m => dados.ids.includes(m.id_modulo)).map(m => (
                    <option key={m.id_modulo} value={m.id_modulo}>{m.nome}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {lista.length === 0 ? (
            <div className="mt-6 rounded-xl border border-linha bg-superficie p-8 text-center text-sm text-cinza">
              {texto(`vazio.${separador}`, { trabalhos, genero })}
            </div>
          ) : (
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
              <ul className="min-w-0 space-y-3">
                {lista.map(item => {
                  const chave = chaveDoPedido(item);
                  const ativo = Boolean(selecionado) && chaveDoPedido(selecionado) === chave;
                  return (
                    <li key={chave}>
                      <button
                        type="button"
                        aria-expanded={ativo}
                        onClick={() => setAberto(ativo && !largo ? -1 : chave)}
                        className={`flex w-full items-start gap-4 rounded-xl border bg-superficie p-3 text-left transition
                          ${ativo ? 'border-tinta' : 'border-linha hover:border-linha-2'}`}
                      >
                        <Miniatura item={item} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className="truncate font-medium text-tinta">{item.soVideo ? texto('video.de', { titulo: tituloDe(item) }) : tituloDe(item)}</span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              {novos.includes(chave) && (
                                <span className="rounded-full bg-acao px-2 py-0.5 text-[11px] font-semibold text-white">{texto('novo')}</span>
                              )}
                              <Estado estado={item.status} t={item.soVideo ? VIDEO : t.trabalho} />
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-sm text-cinza">{texto('autor', { nome: item.autor?.nome ?? '—' })}</span>
                          <span className="block truncate text-sm text-cinza">{moduloDe(item.id_modulo)?.nome}</span>
                          <span className="block text-xs text-cinza/90">
                            {[data(item.created_at), !item.soVideo && videoDoPedido(item) && texto('video.com')].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </button>
                      {/* Telemóvel: o detalhe abre dentro da lista, por baixo do cartão */}
                      {!largo && ativo && <div className="mt-3 rounded-xl border border-linha bg-superficie p-4">{detalhe(item)}</div>}
                    </li>
                  );
                })}
                {separador === 'pendente' && (
                  <li className="pt-1 text-sm text-cinza">
                    {texto('pendentes', {
                      n: porEstado.pendente.length, modulos, genero: generoModulo,
                      trabalhos: porEstado.pendente.length === 1 ? minuscula(t.trabalho.singular) : trabalhos,
                    })}
                  </li>
                )}
              </ul>

              {/* Computador: o detalhe fica à direita */}
              {largo && selecionado && (
                <aside className="rounded-xl border border-linha bg-superficie p-5 lg:sticky lg:top-24" aria-label={texto('detalhe')}>
                  {detalhe(selecionado)}
                </aside>
              )}
            </div>
          )}

          <p className="mt-8 text-xs text-cinza">
            {texto.rich('nota', {
              trabalhos, modulo, genero, generoModulo,
              comunidade: maiuscula(doSite('daComunidade', { biblioteca })),
              ligacao: partes => <Link href={`/${p.entidade.slug}`} className="text-acao hover:underline">{partes}</Link>,
            })}
          </p>
        </>
      )}

      {retirar && (
        <Confirmar
          titulo={retirar.soVideo ? texto('video.retirar') : doTrabalho('retirarTitulo', naBiblioteca)}
          botao={geral('retirar')}
          onConfirmar={() => confirmarRetirar(retirar)}
          onClose={() => setRetirar(null)}
        >
          {retirar.soVideo ? (
            <p>{texto('video.retirarTexto', { titulo: tituloDe(retirar), trabalho: minuscula(t.trabalho.singular), genero })}</p>
          ) : (
            <>
              <p>{doTrabalho.rich('retirarPergunta', { titulo: tituloDe(retirar), ...naBiblioteca, b: partes => <b>{partes}</b> })}</p>
              <p>{texto('retirarTexto', { genero })}</p>
            </>
          )}
        </Confirmar>
      )}
    </div>
  );
}
