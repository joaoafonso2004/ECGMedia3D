'use client';

/*
 * Peças comuns das páginas de gestão do painel (programas, módulos,
 * projetos, membros, modelos 3D, vídeos, entidade e termos).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { usePainel } from '@/app/painel/PainelContexto';
import { Modal } from '@/components/tipos/ui';
import { IconeCubo } from '@/components/Icones';
import { tipoMedia } from '@/lib/media';

/** Título, descrição e os botões da página */
export function Cabecalho({ titulo, descricao, children }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-tinta">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-cinza">{descricao}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/**
 * Só mostra a página a quem a tem no menu (ou ao administrador da
 * plataforma). A base de dados confirma tudo na mesma; isto evita uma
 * página vazia a quem não a pode usar.
 */
export function Restrito({ item, children }) {
  const texto = useTranslations('painel.estrutura');
  const p = usePainel();
  if (!p.entidade) {
    return <Pagina><Cabecalho titulo={texto('titulo')} descricao={texto('semEntidade')} /></Pagina>;
  }
  if (!p.superadmin && !p.itens.some(i => i.id === item)) {
    return (
      <Pagina>
        <Cabecalho titulo={texto('semAcesso')} descricao={texto('semAcessoEm', { entidade: p.entidade.nome })} />
      </Pagina>
    );
  }
  return children;
}

export function Pagina({ children, largura = 'max-w-6xl' }) {
  return <div className={`mx-auto ${largura} p-4 sm:p-8`}>{children}</div>;
}

/** A carregar, o erro, ou a lista vazia */
export function EstadoDados({ dados, vazio = null, children }) {
  const texto = useTranslations('painel.geral');
  if (!dados) return <p className="mt-8 text-sm text-cinza">{texto('aCarregar')}</p>;
  if (dados.erro) return <p className="mt-8 text-sm text-ecgm-r">{texto('erroCarregar', { erro: dados.erro })}</p>;
  if (vazio) return <div className="mt-8 rounded-xl border border-linha bg-superficie p-8 text-center">{vazio}</div>;
  return children;
}

/**
 * Carrega os dados da página para a entidade escolhida e volta a carregar
 * quando ela muda. Devolve [dados, recarregar].
 */
export function useDados(buscar, deps) {
  const [dados, setDados] = useState(null);
  const [versao, setVersao] = useState(0);
  const buscarAgora = useRef(buscar);
  const chave = JSON.stringify(deps);

  useEffect(() => { buscarAgora.current = buscar; });

  useEffect(() => {
    let ativo = true;
    buscarAgora.current()
      .then(d => { if (ativo) setDados(d); })
      .catch(e => { if (ativo) setDados({ erro: e.message }); });
    return () => { ativo = false; };
  }, [chave, versao]);

  const recarregar = useCallback(() => setVersao(v => v + 1), []);
  return [dados, recarregar];
}

/** Pergunta antes de apagar */
export function Confirmar({ titulo, children, botao, onConfirmar, onClose }) {
  const texto = useTranslations('painel.geral');
  const [aFazer, setAFazer] = useState(false);
  const [erro, setErro] = useState('');

  async function confirmar() {
    setAFazer(true);
    setErro('');
    try {
      await onConfirmar();
      onClose();
    } catch (e) {
      setErro(e.message);
      setAFazer(false);
    }
  }

  return (
    <Modal titulo={titulo} onClose={aFazer ? () => {} : onClose}>
      <div className="space-y-3 text-sm text-tinta-2">{children}</div>
      {erro && <p className="mt-3 text-sm text-ecgm-r" role="alert">{erro}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={aFazer} className="botao">{texto('cancelar')}</button>
        <button
          type="button"
          onClick={confirmar}
          disabled={aFazer}
          className="botao-acao border-ecgm-r bg-ecgm-r hover:border-ecgm-r hover:bg-ecgm-r/90 disabled:opacity-60"
        >
          {aFazer ? texto('umMomento') : botao ?? texto('apagar')}
        </button>
      </div>
    </Modal>
  );
}

/** Botões do fundo de um formulário */
export function BotoesForm({ onCancelar, aGuardar, rotulo, erro }) {
  const texto = useTranslations('painel.geral');
  return (
    <>
      {erro && <p className="mt-4 text-sm text-ecgm-r" role="alert">{erro}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onCancelar} disabled={aGuardar} className="botao">{texto('cancelar')}</button>
        <button type="submit" disabled={aGuardar} className="botao-acao disabled:opacity-60">{aGuardar ? texto('aGuardar') : rotulo ?? texto('guardar')}</button>
      </div>
    </>
  );
}

/** Lança o erro de uma resposta do Supabase (para os try/catch das páginas) */
export function semErro({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

/** Caixa de procura */
export function Procura({ valor, onChange, rotulo }) {
  return (
    <input
      type="search"
      value={valor}
      onChange={e => onChange(e.target.value)}
      placeholder={rotulo}
      aria-label={rotulo}
      className="h-9 w-full max-w-xs rounded-[10px] border border-linha-2 bg-superficie px-3 text-[14px] text-tinta placeholder:text-cinza focus:border-acao focus:outline-none"
    />
  );
}

/**
 * Escolher um ficheiro (só os formatos de `aceita`), com o nome, o
 * tamanho e a barra de progresso enquanto é enviado.
 */
export function CampoFicheiro({ id, aceita, ficheiro, onEscolher, progresso = null, ajuda }) {
  const formato = useFormatter();
  const mb = f => `${formato.number(f.size / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
  return (
    <div>
      <input
        id={id}
        type="file"
        accept={aceita}
        onChange={e => onEscolher(e.target.files?.[0] ?? null)}
        disabled={progresso != null}
        className="block w-full text-sm text-tinta-2 file:mr-3 file:rounded-lg file:border file:border-linha-2 file:bg-superficie file:px-3 file:py-1.5 file:text-sm file:text-tinta hover:file:border-tinta"
      />
      {ficheiro && <p className="mt-1.5 text-xs text-cinza">{ficheiro.name} · {mb(ficheiro)}</p>}
      {progresso != null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mosaico" role="progressbar" aria-valuenow={Math.round(progresso * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-acao transition-[width]" style={{ width: `${Math.round(progresso * 100)}%` }} />
        </div>
      )}
      {ajuda && <p className="mt-1.5 text-xs text-cinza/80">{ajuda}</p>}
    </div>
  );
}

/** Lista de escolha com o estilo do painel */
export function Escolha({ valor, onChange, rotulo, children }) {
  return (
    <select
      value={valor}
      onChange={e => onChange(e.target.value)}
      aria-label={rotulo}
      className="h-9 rounded-[10px] border border-linha-2 bg-superficie pl-3 pr-8 text-[14px] text-tinta focus:border-acao focus:outline-none"
    >
      {children}
    </select>
  );
}

/** Miniatura de um ficheiro: a imagem, o primeiro fotograma do vídeo, ou um cubo para os modelos 3D */
export function Miniatura({ item, className = 'size-full' }) {
  const tipo = item ? tipoMedia(item) : null;
  if (!tipo) return <div className={`${className} bg-mosaico`} />;
  if (tipo === 'modelo' || tipo === 'outro') {
    return <div className={`${className} grid place-items-center bg-mosaico text-cinza`}><IconeCubo tamanho={28} /></div>;
  }
  if (tipo === 'video') {
    return <video src={`${item.url}#t=0.1`} preload="metadata" muted playsInline className={`${className} bg-mosaico object-cover`} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={item.url} alt="" loading="lazy" className={`${className} bg-mosaico object-cover`} />;
}
