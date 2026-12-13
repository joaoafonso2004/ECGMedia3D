'use client';

/**
 * Aprovações (maquete B05 e, no telemóvel, MB05).
 * Os trabalhos enviados nos módulos onde a pessoa aprova, em três
 * separadores: pendentes, aprovados e rejeitados. No computador, o detalhe
 * abre à direita; no telemóvel, dentro do próprio cartão.
 * Rejeitar pede um motivo (obrigatório), que segue na notificação.
 * Quem pode aprovar decide-o a base de dados (tem_permissao); a página só
 * mostra os módulos onde a pessoa aprova (modulosOndePode).
 */

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { contar, minuscula, maiuscula } from '@/lib/terminologia';
import { agrupamentos } from '@/lib/rotulos';
import { modulosOndePode } from '@/lib/painel';
import { EVENTO_NOTIFICACAO_NOVA } from '@/lib/notificacoes';
import { usePainel } from '../PainelContexto';
import { Estado, Miniatura, g, data } from '@/components/painel/Trabalho';
import { Confirmar } from '@/components/painel/Pagina';
import { Detalhe } from './pecas';

const COLUNAS = 'id_media_items, titulo, tipo, url, status, id_modulo, created_at, id_autor, autor:id_autor (nome)';
const COLUNAS_DECISAO = ', motivo_rejeicao, decidido_em';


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
  let r = await consulta(COLUNAS + COLUNAS_DECISAO);
  if (r.error && /motivo_rejeicao|decidido_em/.test(r.error.message)) {
    semMigracao = true;
    r = await consulta(COLUNAS);
  }
  if (r.error) return { erro: r.error.message };

  // O número de cada autor nesta entidade (número de aluno, mecanográfico…), se a pessoa o puder ver
  const autores = [...new Set((r.data ?? []).map(i => i.id_autor).filter(Boolean))];
  const { data: membros } = autores.length
    ? await sb.from('membros_entidade').select('id_utilizador, identificador').eq('id_entidade', idEntidade).in('id_utilizador', autores)
    : { data: [] };
  const numeros = Object.fromEntries((membros ?? []).filter(m => m.identificador).map(m => [m.id_utilizador, m.identificador]));

  // A descrição de cada trabalho (sem a migração 20261206_armazenamento.sql, a coluna ainda não existe e fica sem ela)
  const itens = r.data ?? [];
  const { data: descricoes } = itens.length
    ? await sb.from('media_items').select('id_media_items, descricao').in('id_media_items', itens.map(i => i.id_media_items))
    : { data: [] };
  const descricaoDe = new Map((descricoes ?? []).map(d => [d.id_media_items, d.descricao]));

  return {
    modulos: modulos ?? [], ids, numeros, semMigracao,
    itens: itens.map(i => ({ ...i, descricao: descricaoDe.get(i.id_media_items) ?? null })),
  };
}

/* ─── Página ──────────────────────────────────────────────────────── */

export default function PainelAprovacoes() {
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
  const selecionado = lista.find(i => i.id_media_items === aberto) ?? (largo ? lista[0] : null);
  const moduloDe = id => dados?.modulos.find(m => m.id_modulo === id);

  async function decidir(item, alteracao, texto) {
    setATratar(true);
    setAviso(null);
    const { data: linhas, error } = await createSupabaseBrowser()
      .from('media_items').update(alteracao).eq('id_media_items', item.id_media_items).select('id_media_items');
    setATratar(false);
    if (error || !linhas?.length) {
      setAviso({ erro: true, texto: error?.message ?? 'Não foi possível guardar: talvez já não possas decidir este pedido.' });
      return false;
    }
    setAviso({ texto });
    setAberto(null);
    setDados(await pedido());
    return true;
  }

  const nome = item => `«${item.titulo || 'Sem título'}»`;
  const onAprovar = item => decidir(item, { status: 'aprovado' },
    `${nome(item)} ${g(t.trabalho, 'foi aprovado', 'foi aprovada')}. ${item.autor?.nome ?? 'O autor'} já foi avisado.`);
  const onRejeitar = (item, motivo) => decidir(item,
    dados?.semMigracao ? { status: 'rejeitado' } : { status: 'rejeitado', motivo_rejeicao: motivo },
    `${nome(item)} ${g(t.trabalho, 'foi rejeitado', 'foi rejeitada')}. ${item.autor?.nome ?? 'O autor'} recebe o motivo.`);
  // Retirar pede confirmação na janela do site (Confirmar), como nas outras páginas do painel
  const onRetirar = item => setRetirar(item);
  async function confirmarRetirar(item) {
    const ok = await decidir(item, { status: 'pessoal' }, `${nome(item)} saiu ${g(t.biblioteca, 'do', 'da')} ${minuscula(t.biblioteca.singular)}.`);
    if (!ok) throw new Error('Não foi possível retirar. Vê a mensagem por cima da lista.');
  }

  const trabalhos = minuscula(t.trabalho.plural);
  const SEPARADORES = [
    { id: 'pendente', titulo: 'Pendentes' },
    { id: 'aprovado', titulo: g(t.trabalho, 'Aprovados', 'Aprovadas') },
    { id: 'rejeitado', titulo: g(t.trabalho, 'Rejeitados', 'Rejeitadas') },
  ];

  const detalhe = item => (
    <Detalhe
      key={item.id_media_items}
      item={item}
      termos={t}
      agrup={agrup}
      modulo={moduloDe(item.id_modulo)}
      numero={dados?.numeros?.[item.id_autor]}
      aTratar={aTratar}
      semMigracao={dados?.semMigracao}
      onAprovar={onAprovar}
      onRejeitar={onRejeitar}
      onRetirar={onRetirar}
    />
  );

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-tinta">Aprovações</h1>
      <p className="mt-1 text-sm text-cinza">
        {maiuscula(trabalhos)} {g(t.trabalho, 'enviados', 'enviadas')} {g(t.modulo, 'nos', 'nas')} {minuscula(t.modulo.plural)} onde aprovas.
        Aprovar publica-{g(t.trabalho, 'o', 'a')} {g(t.biblioteca, 'no', 'na')} {minuscula(t.biblioteca.singular)}; rejeitar pede um motivo.
      </p>

      {aviso && (
        <div role="status" className={`mt-4 rounded-lg border px-4 py-2.5 text-sm ${aviso.erro ? 'border-ecgm-r/30 bg-ecgm-r/5 text-ecgm-r' : 'border-ecgm-g/30 bg-ecgm-g/5 text-tinta'}`}>
          {aviso.texto}
        </div>
      )}

      {!dados ? (
        <p className="mt-8 text-sm text-cinza">A carregar…</p>
      ) : dados.erro ? (
        <p className="mt-8 text-sm text-ecgm-r">Não foi possível carregar: {dados.erro}</p>
      ) : dados.ids.length === 0 ? (
        <div className="mt-8 rounded-xl border border-linha bg-superficie p-6 text-sm text-cinza">
          Não aprovas {trabalhos} em {g(t.modulo, 'nenhum', 'nenhuma')} {minuscula(t.modulo.singular)} {g(t.entidade, 'deste', 'desta')} {minuscula(t.entidade.singular)}.
        </div>
      ) : (
        <>
          {/* Separadores e filtro */}
          <div className="mt-6 flex flex-wrap items-end justify-between gap-3 shadow-[inset_0_-1px_0_var(--color-linha)]">
            <div role="tablist" aria-label="Estado" className="flex min-w-0 max-w-full gap-1 overflow-x-auto">
              {SEPARADORES.map(s => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={separador === s.id}
                  onClick={() => { setSeparador(s.id); setAberto(null); }}
                  className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition sm:px-4
                    ${separador === s.id ? 'border-acao text-tinta' : 'border-transparent text-cinza hover:text-tinta'}`}
                >
                  {s.titulo} ({porEstado[s.id].length})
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
                  <option value="">{t.modulo.singular}: {g(t.modulo, 'todos', 'todas')}</option>
                  {dados.modulos.filter(m => dados.ids.includes(m.id_modulo)).map(m => (
                    <option key={m.id_modulo} value={m.id_modulo}>{m.nome}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {lista.length === 0 ? (
            <div className="mt-6 rounded-xl border border-linha bg-superficie p-8 text-center text-sm text-cinza">
              {separador === 'pendente'
                ? `Não há ${trabalhos} por aprovar. Quando alguém enviar, aparece aqui.`
                : `Ainda não há ${trabalhos} ${minuscula(SEPARADORES.find(s => s.id === separador).titulo)}.`}
            </div>
          ) : (
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
              <ul className="space-y-3">
                {lista.map(item => {
                  const ativo = selecionado?.id_media_items === item.id_media_items;
                  const modulo = moduloDe(item.id_modulo);
                  return (
                    <li key={item.id_media_items}>
                      <button
                        type="button"
                        aria-expanded={ativo}
                        onClick={() => setAberto(ativo && !largo ? -1 : item.id_media_items)}
                        className={`flex w-full items-start gap-4 rounded-xl border bg-superficie p-3 text-left transition
                          ${ativo ? 'border-tinta' : 'border-linha hover:border-linha-2'}`}
                      >
                        <Miniatura item={item} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className="truncate font-medium text-tinta">{item.titulo || 'Sem título'}</span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              {novos.includes(item.id_media_items) && (
                                <span className="rounded-full bg-acao px-2 py-0.5 text-[11px] font-semibold text-white">Novo</span>
                              )}
                              <Estado estado={item.status} t={t.trabalho} />
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-sm text-cinza">Autor: {item.autor?.nome ?? '—'}</span>
                          <span className="block truncate text-sm text-cinza">{modulo?.nome}</span>
                          <span className="block text-xs text-cinza/90">{data(item.created_at)}</span>
                        </span>
                      </button>
                      {/* Telemóvel: o detalhe abre dentro da lista, por baixo do cartão */}
                      {!largo && ativo && <div className="mt-3 rounded-xl border border-linha bg-superficie p-4">{detalhe(item)}</div>}
                    </li>
                  );
                })}
                {separador === 'pendente' && (
                  <li className="pt-1 text-sm text-cinza">
                    {contar(t.trabalho, porEstado.pendente.length)} {porEstado.pendente.length === 1 ? 'pendente' : 'pendentes'}{' '}
                    {g(t.modulo, 'nos teus', 'nas tuas')} {minuscula(t.modulo.plural)}
                  </li>
                )}
              </ul>

              {/* Computador: o detalhe fica à direita */}
              {largo && selecionado && (
                <aside className="rounded-xl border border-linha bg-superficie p-5 lg:sticky lg:top-24" aria-label="Detalhe">
                  {detalhe(selecionado)}
                </aside>
              )}
            </div>
          )}

          <p className="mt-8 text-xs text-cinza">
            {maiuscula(g(t.trabalho, 'os', 'as'))} {trabalhos} {g(t.trabalho, 'aprovados', 'aprovadas')} aparecem na página{' '}
            {g(t.modulo, 'do', 'da')} {minuscula(t.modulo.singular)}, em «{t.biblioteca.singular} da comunidade».{' '}
            <Link href={`/${p.entidade.slug}`} className="text-acao hover:underline">Ver no site</Link>
          </p>
        </>
      )}

      {retirar && (
        <Confirmar
          titulo={`Retirar ${g(t.biblioteca, 'do', 'da')} ${minuscula(t.biblioteca.singular)}`}
          botao="Retirar"
          onConfirmar={() => confirmarRetirar(retirar)}
          onClose={() => setRetirar(null)}
        >
          <p>Retirar <b>{retirar.titulo || 'Sem título'}</b> {g(t.biblioteca, 'do', 'da')} {minuscula(t.biblioteca.singular)}?</p>
          <p>Deixa de ser públic{g(t.trabalho, 'o', 'a')} e volta para quem {g(t.trabalho, 'o', 'a')} enviou, que recebe uma notificação.</p>
        </Confirmar>
      )}
    </div>
  );
}
