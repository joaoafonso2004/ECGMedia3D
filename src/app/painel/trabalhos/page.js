'use client';

/**
 * Os meus trabalhos (maquete B02).
 * Os trabalhos da pessoa nesta entidade (e os pessoais, ainda sem módulo),
 * com o filtro por estado, a ordem e o detalhe de cada um. Um trabalho
 * pessoal ou rejeitado edita-se e envia-se para aprovação; um pendente
 * pode deixar de estar enviado; um aprovado pode ser retirado.
 * Quem pode fazer o quê decide-o a base de dados (proteger_media e
 * bloquear_trabalho_em_decisao); a página só oferece o que faz sentido.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { minuscula, novo, osMeus } from '@/lib/terminologia';
import { agrupamentos } from '@/lib/rotulos';
import { modulosOndePode } from '@/lib/painel';
import { ESTADOS, ORDENS, contarPorEstado, linkNoSite, ordenar, trabalhosDaEntidade } from '@/lib/trabalhos';
import { EVENTO_NOTIFICACAO_NOVA } from '@/lib/notificacoes';
import { apagarFicheiro } from '@/lib/envio';
import { Modal } from '@/components/tipos/ui';
import { Confirmar } from '@/components/painel/Pagina';
import { Capa, Estado, g, data, nomeEstado } from '@/components/painel/Trabalho';
import { usePainel } from '../PainelContexto';
import { DetalheTrabalho, FormTrabalho, tituloForm } from './pecas';

const COLUNAS = 'id_media_items, titulo, tipo, url, status, id_modulo, created_at';
/** Colunas de migrações que podem ainda não ter sido corridas: sem elas, a página funciona na mesma */
const OPCIONAIS = [
  { colunas: ', motivo_rejeicao, decidido_em', erro: /motivo_rejeicao|decidido_em/, falta: 'semMigracao' }, // 20261129_motivo_rejeicao.sql
  { colunas: ', descricao', erro: /descricao/, falta: 'semDescricao' },                                    // 20261206_armazenamento.sql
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
    itens: trabalhosDaEntidade(r.data ?? [], lista.map(m => m.id_modulo)),
    idsEnvio: modulosOndePode('submeter_trabalhos', papel, lista, superadmin),
    semMigracao: Boolean(faltas.semMigracao),
    semDescricao: Boolean(faltas.semDescricao),
  };
}

/* ─── Página ──────────────────────────────────────────────────────── */

export default function PainelMeusTrabalhos() {
  const p = usePainel();
  const t = p.termos;
  const agrup = useMemo(() => agrupamentos(p.termos, p.config), [p.termos, p.config]);

  const [dados, setDados] = useState(null);
  const [filtro, setFiltro] = useState('todos');
  const [ordem, setOrdem] = useState('recentes');
  const [mostrar, setMostrar] = useState(POR_PAGINA);
  const [aberto, setAberto] = useState(null);     // id do trabalho no detalhe
  const [form, setForm] = useState(null);         // { item } (editar) ou { item: null } (novo)
  const [aTratar, setATratar] = useState(false);
  const [confirmar, setConfirmar] = useState(null); // { acao: 'apagar' | 'retirar', item }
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
  const linkSite = item => linkNoSite(item, { slugEntidade: p.entidade?.slug, modulos: dados?.modulos, programas: dados?.programas });

  /* ─── Ações ─── */

  const nome = item => `«${item.titulo || 'Sem título'}»`;
  const trabalhos = minuscula(t.trabalho.plural);

  async function alterar(item, alteracao, texto, { fechar = false } = {}) {
    setATratar(true);
    setAviso(null);
    const { data: linhas, error } = await createSupabaseBrowser()
      .from('media_items').update(alteracao).eq('id_media_items', item.id_media_items).select('id_media_items');
    setATratar(false);
    if (error || !linhas?.length) {
      setAviso({ erro: true, texto: error?.message ?? 'Não foi possível guardar a alteração.' });
      return false;
    }
    setAviso({ texto });
    if (fechar) setAberto(null);
    setDados(await pedido());
    return true;
  }

  const onEnviar = (item, idModulo) => alterar(item, { status: 'pendente', id_modulo: idModulo },
    `${nome(item)} ${g(t.trabalho, 'foi enviado', 'foi enviada')} para aprovação em ${moduloDe(idModulo)?.nome ?? minuscula(t.modulo.singular)}.`);
  const onCancelar = item => alterar(item, { status: 'pessoal' },
    `${nome(item)} já não está à espera de aprovação: voltou a ser pessoal.`);
  // Retirar e apagar pedem confirmação na janela do site (Confirmar), como nas outras páginas do painel
  const onRetirar = item => setConfirmar({ acao: 'retirar', item });
  const onApagar = item => setConfirmar({ acao: 'apagar', item });

  async function retirar(item) {
    const ok = await alterar(item, { status: 'pessoal' }, `${nome(item)} saiu ${g(t.biblioteca, 'do', 'da')} ${minuscula(t.biblioteca.singular)}.`);
    if (!ok) throw new Error('Não foi possível retirar. Vê a mensagem por cima da lista.');
  }

  async function apagar(item) {
    setAviso(null);
    const { data: linhas, error } = await createSupabaseBrowser()
      .from('media_items').delete().eq('id_media_items', item.id_media_items).select('id_media_items');
    if (error || !linhas?.length) throw new Error(error?.message ?? 'Não foi possível apagar.');
    setAberto(null);
    setAviso({ texto: `${nome(item)} ${g(t.trabalho, 'foi apagado', 'foi apagada')}.` });
    // Depois da linha: se o ficheiro falhar, só fica um ficheiro sem uso, e não um trabalho sem ficheiro
    apagarFicheiro(item.url).catch(() => {});
    setDados(await pedido());
  }

  async function onGuardar(valores) {
    const sb = createSupabaseBrowser();
    if (form.item) {
      const antigo = form.item.url;
      const ok = await alterar(form.item, valores, `${nome({ titulo: valores.titulo })}: alterações guardadas.`);
      if (!ok) throw new Error('Não foi possível guardar. Vê a mensagem por cima da lista.');
      if (valores.url && antigo && valores.url !== antigo) apagarFicheiro(antigo).catch(() => {}); // o ficheiro trocado
      setForm(null);
      return;
    }
    const { data: criado, error } = await sb.from('media_items')
      .insert({ ...valores, id_autor: idUtilizador }).select('id_media_items').single();
    if (error) throw new Error(error.message);
    setForm(null);
    setFiltro('todos');
    setAviso({
      texto: valores.status === 'pendente'
        ? `${nome(valores)} ${g(t.trabalho, 'foi enviado', 'foi enviada')} para aprovação.`
        : `${nome(valores)} ${g(t.trabalho, 'ficou guardado', 'ficou guardada')} como pessoal.`,
    });
    setDados(await pedido());
    setAberto(criado.id_media_items);
  }

  const FILTROS = [{ id: 'todos', titulo: g(t.trabalho, 'Todos', 'Todas') }, ...ESTADOS.map(e => ({ id: e, titulo: nomeEstado(e, t.trabalho) }))];

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-tinta">{osMeus(t.trabalho)}</h1>
          <p className="mt-1 text-sm text-cinza">
            Só {g(t.trabalho, 'os aprovados', 'as aprovadas')} aparecem no site. {g(t.trabalho, 'Os pessoais', 'As pessoais')} só tu vês.
          </p>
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
        <p className="mt-8 text-sm text-cinza">A carregar…</p>
      ) : dados.erro ? (
        <p className="mt-8 text-sm text-ecgm-r">Não foi possível carregar: {dados.erro}</p>
      ) : contas.todos === 0 ? (
        <div className="mt-8 rounded-xl border border-linha bg-superficie p-8 text-center">
          <p className="font-medium text-tinta">Ainda não tens {trabalhos}.</p>
          <p className="mt-1 text-sm text-cinza">
            Envia um modelo 3D, uma imagem ou um vídeo. Podes guardá-lo só para ti ou enviá-lo logo para aprovação.
          </p>
          <button type="button" onClick={() => setForm({ item: null })} className="botao-acao mt-4">+ {novo(t.trabalho)}</button>
        </div>
      ) : (
        <>
          {/* Filtro por estado e ordem */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 max-w-full gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar por estado">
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
              Ordenar:
              <select
                value={ordem}
                onChange={e => setOrdem(e.target.value)}
                className="h-9 rounded-[10px] border border-linha-2 bg-superficie pl-3 pr-8 text-[14px] text-tinta focus:border-acao focus:outline-none"
              >
                {Object.entries(ORDENS).map(([id, o]) => <option key={id} value={id}>{o.rotulo}</option>)}
              </select>
            </label>
          </div>

          {lista.length === 0 ? (
            <div className="mt-6 rounded-xl border border-linha bg-superficie p-8 text-center text-sm text-cinza">
              Não tens {trabalhos} neste estado.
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
                        <span className="truncate font-semibold text-tinta">{item.titulo || 'Sem título'}</span>
                        <span className="truncate text-sm text-cinza">
                          {[modulo?.nome, data(item.created_at)].filter(Boolean).join(' · ')}
                        </span>
                        <span className="mt-2 flex items-center justify-between gap-2">
                          <Estado estado={item.status} t={t.trabalho} />
                          <span aria-hidden="true" className="text-lg leading-none text-cinza group-hover:text-tinta">⋯</span>
                        </span>
                        {item.status === 'rejeitado' && (
                          <span className="mt-1 line-clamp-2 text-xs text-cinza">
                            Motivo: {item.motivo_rejeicao ?? 'vê a notificação'}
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
                  ? `${lista.length} ${minuscula(lista.length === 1 ? t.trabalho.singular : t.trabalho.plural)}`
                  : `A mostrar ${visiveis.length} de ${lista.length} ${trabalhos}`}
              </p>
              {visiveis.length < lista.length && (
                <button type="button" onClick={() => setMostrar(n => n + POR_PAGINA)} className="botao">Carregar mais</button>
              )}
            </div>
          )}

          {dados.idsEnvio.length === 0 && (
            <p className="mt-6 text-xs text-cinza">
              Não podes enviar {trabalhos} para aprovação em {g(t.modulo, 'nenhum', 'nenhuma')} {minuscula(t.modulo.singular)}{' '}
              {g(t.entidade, 'deste', 'desta')} {minuscula(t.entidade.singular)}. Podes guardá-{g(t.trabalho, 'los', 'las')} como pessoais.
            </p>
          )}
        </>
      )}

      {/* Enquanto a confirmação está aberta, o detalhe sai (volta se se cancelar): uma janela de cada vez */}
      {selecionado && !form && !confirmar && (
        <Modal titulo={t.trabalho.singular} onClose={() => setAberto(null)} largura="max-w-2xl">
          <DetalheTrabalho
            key={selecionado.id_media_items + selecionado.status}
            item={selecionado}
            termos={t}
            agrup={agrup}
            modulo={moduloDe(selecionado.id_modulo)}
            linkSite={linkSite(selecionado)}
            modulosEnvio={modulosEnvio}
            semMigracao={dados?.semMigracao}
            aTratar={aTratar}
            onEnviar={onEnviar}
            onEditar={item => setForm({ item })}
            onCancelar={onCancelar}
            onRetirar={onRetirar}
            onApagar={onApagar}
          />
        </Modal>
      )}

      {form && (
        <Modal titulo={tituloForm(form.item, t)} onClose={() => setForm(null)} largura="max-w-4xl">
          <FormTrabalho
            item={form.item}
            termos={t}
            agrup={agrup}
            modulosEnvio={modulosEnvio}
            semDescricao={dados?.semDescricao}
            onGuardar={onGuardar}
            onFechar={() => setForm(null)}
          />
        </Modal>
      )}

      {confirmar?.acao === 'retirar' && (
        <Confirmar
          titulo={`Retirar ${g(t.biblioteca, 'do', 'da')} ${minuscula(t.biblioteca.singular)}`}
          botao="Retirar"
          onConfirmar={() => retirar(confirmar.item)}
          onClose={() => setConfirmar(null)}
        >
          <p>Retirar <b>{confirmar.item.titulo || 'Sem título'}</b> {g(t.biblioteca, 'do', 'da')} {minuscula(t.biblioteca.singular)}?</p>
          <p>Deixa de ser públic{g(t.trabalho, 'o', 'a')} e volta a ser pessoal. Podes enviá-l{g(t.trabalho, 'o', 'a')} de novo para aprovação.</p>
        </Confirmar>
      )}
      {confirmar?.acao === 'apagar' && (
        <Confirmar
          titulo={`Apagar ${minuscula(t.trabalho.singular)}`}
          onConfirmar={() => apagar(confirmar.item)}
          onClose={() => setConfirmar(null)}
        >
          <p>Apagar <b>{confirmar.item.titulo || 'Sem título'}</b>?</p>
          <p>O ficheiro também se apaga. Não se pode desfazer.</p>
        </Confirmar>
      )}
    </div>
  );
}
