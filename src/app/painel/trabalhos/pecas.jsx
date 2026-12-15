'use client';

/*
 * Peças de "Os meus trabalhos": o formulário (novo trabalho ou editar) e o
 * detalhe de um trabalho, com o que se pode fazer em cada estado.
 */

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { minuscula } from '@/lib/terminologia';
import { anoSemestre } from '@/lib/rotulos';
import { acoesDoTrabalho, tipoDoFicheiro, erroDoFicheiro, aceites, TIPOS_FICHEIRO, LIMITE_MB } from '@/lib/trabalhos';
import { enviarFicheiro, apagarFicheiro, EnvioCancelado } from '@/lib/envio';
import { Campo, inputCls } from '@/components/tipos/ui';
import { Estado, Previsualizacao, useData } from '@/components/painel/Trabalho';

/** tamanho(bytes) → "820 KB", "18,4 MB" */
function useTamanho() {
  const formato = useFormatter();
  return bytes => (bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${formato.number(bytes / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`);
}

/** Escolha do módulo para onde se envia (só os módulos onde a pessoa pode submeter) */
function EscolhaModulo({ id, valor, onChange, modulos, termos: t, agrup, opcional }) {
  const texto = useTranslations('painel.trabalhos.form');
  const modulo = { modulo: minuscula(t.modulo.singular), genero: t.modulo.genero };
  return (
    <select id={id} value={valor} onChange={e => onChange(e.target.value)} className={`${inputCls} h-10`}>
      <option value="">{opcional ? texto('semModulo', modulo) : texto('escolheModulo', modulo)}</option>
      {modulos.map(m => {
        const grupo = anoSemestre(m.ano, m.semestre, agrup);
        return <option key={m.id_modulo} value={m.id_modulo}>{m.nome}{grupo ? ` · ${grupo}` : ''}</option>;
      })}
    </select>
  );
}

/** Tamanho máximo da descrição (o mesmo da base de dados) */
const MAX_DESCRICAO = 1000;

/** Zona onde se larga o ficheiro ou se clica para o escolher (maquete B03) */
function ZonaFicheiro({ id, tipo, desligada, onEscolher }) {
  const texto = useTranslations('painel.trabalhos.form');
  const [porCima, setPorCima] = useState(false);
  return (
    <label
      htmlFor={id}
      onDragOver={e => { e.preventDefault(); setPorCima(true); }}
      onDragLeave={() => setPorCima(false)}
      onDrop={e => { e.preventDefault(); setPorCima(false); if (!desligada) onEscolher(e.dataTransfer.files?.[0] ?? null); }}
      aria-disabled={desligada || undefined}
      className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition
                  ${desligada ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                  ${porCima ? 'border-acao bg-acao/5' : 'border-linha-2 hover:border-acao/50'}`}
    >
      <span className="text-sm font-semibold text-tinta">{texto('arrasta', { tipo })}</span>
      <span className="mt-1 text-xs text-cinza">{texto('ouClica', { mb: LIMITE_MB })}</span>
      <input
        id={id}
        type="file"
        accept={aceites(tipo)}
        disabled={desligada}
        className="sr-only"
        onChange={e => { onEscolher(e.target.files?.[0] ?? null); e.target.value = ''; }}
      />
    </label>
  );
}

/** O ficheiro escolhido: nome e tamanho, o progresso do envio, ou porque foi recusado */
function LinhaFicheiro({ ficheiro, erro, progresso, onTirar }) {
  const texto = useTranslations('painel.trabalhos.form');
  const tamanho = useTamanho();
  const aEnviar = progresso != null;
  const pct = Math.round((progresso ?? 0) * 100);
  return (
    <div className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm ${erro ? 'border-ecgm-r/40 bg-ecgm-r/5' : 'border-linha bg-papel'}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate font-medium text-tinta">{ficheiro.name} · {tamanho(ficheiro.size)}</p>
          {aEnviar && <span className="shrink-0 text-xs tabular-nums text-cinza">{pct} %</span>}
        </div>
        {aEnviar && (
          <div
            role="progressbar"
            aria-label={texto('envio')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-linha"
          >
            <div className="h-full rounded-full bg-acao transition-[width] duration-200" style={{ width: `${pct}%` }} />
          </div>
        )}
        {erro && <p className="mt-0.5 text-xs text-ecgm-r">{erro}</p>}
      </div>
      <button
        type="button"
        onClick={onTirar}
        aria-label={aEnviar ? texto('cancelarEnvio') : texto('tirar')}
        title={aEnviar ? texto('cancelarEnvio') : undefined}
        className="text-lg leading-none text-cinza hover:text-tinta"
      >
        ×
      </button>
    </div>
  );
}

/**
 * Novo trabalho ou editar um (pessoal ou rejeitado), como na maquete B03:
 * tipo, ficheiro (arrastar ou escolher, até 50 MB), módulo, descrição e
 * pré-visualização. O ficheiro vai diretamente para o armazenamento, com a
 * barra de progresso, e o envio pode ser cancelado no "×".
 * "Guardar como pessoal" não avisa ninguém; "Enviar para aprovação" avisa
 * quem aprova no módulo.
 *   semDescricao: a coluna ainda não existe (migração 20261206_armazenamento.sql por correr)
 */
export function FormTrabalho({ item = null, termos: t, agrup, modulosEnvio, semDescricao, onGuardar, onFechar }) {
  const texto = useTranslations('painel.trabalhos.form');
  const geral = useTranslations('painel.geral');
  const textoFicheiro = useTranslations('painel.ficheiro');
  const ids = useId();
  const [titulo, setTitulo] = useState(item?.titulo ?? '');
  const [tipo, setTipo] = useState(TIPOS_FICHEIRO.some(x => x.tipo === item?.tipo) ? item.tipo : 'modelo3d');
  const [escolhido, setEscolhido] = useState(null); // { ficheiro, erro, url (para a pré-visualização) }
  const [modulo, setModulo] = useState(modulosEnvio.length === 1 ? String(modulosEnvio[0].id_modulo) : '');
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [aGuardar, setAGuardar] = useState(null); // o botão carregado: 'pessoal', 'enviar' ou 'guardar'
  const [progresso, setProgresso] = useState(null); // 0 a 1 enquanto o ficheiro sobe
  const [erro, setErro] = useState('');
  const controlo = useRef(null);

  // Fechar o formulário a meio do envio cancela-o
  useEffect(() => () => controlo.current?.abort(), []);

  // O endereço local da pré-visualização é libertado quando muda ou o formulário fecha
  const urlLocal = escolhido?.url;
  useEffect(() => () => { if (urlLocal) URL.revokeObjectURL(urlLocal); }, [urlLocal]);

  function escolher(f) {
    setErro('');
    if (!f) { setEscolhido(null); return; }
    const doFicheiro = tipoDoFicheiro(f.name);
    if (doFicheiro) setTipo(doFicheiro); // largar um vídeo com "Modelo 3D" escolhido muda o tipo
    const problema = erroDoFicheiro(f, textoFicheiro);
    setEscolhido({ ficheiro: f, erro: problema, url: problema ? null : URL.createObjectURL(f) });
  }

  function mudarTipo(novoTipo) {
    setTipo(novoTipo);
    if (escolhido && tipoDoFicheiro(escolhido.ficheiro.name) !== novoTipo) setEscolhido(null);
  }

  const ficheiro = escolhido && !escolhido.erro ? escolhido.ficheiro : null;
  const pronto = titulo.trim() && (item || ficheiro) && !escolhido?.erro && !aGuardar;
  const previa = escolhido?.url ? { url: escolhido.url, tipo, titulo } : item;

  function tirarFicheiro() {
    if (progresso != null) controlo.current?.abort();
    else escolher(null);
  }

  async function guardar(enviar) {
    if (!pronto) return;
    setAGuardar(item ? 'guardar' : enviar ? 'enviar' : 'pessoal');
    setErro('');
    let url = null;
    try {
      if (ficheiro) {
        controlo.current = new AbortController();
        setProgresso(0);
        ({ url } = await enviarFicheiro(ficheiro, {
          onProgresso: setProgresso, sinal: controlo.current.signal, texto: textoFicheiro,
        }));
        controlo.current = null;
      }
      await onGuardar({
        titulo: titulo.trim(),
        ...(semDescricao ? {} : { descricao: descricao.trim() || null }),
        ...(url ? { url, tipo } : {}),
        ...(item ? {} : { status: enviar ? 'pendente' : 'pessoal', id_modulo: modulo ? Number(modulo) : null }),
      });
    } catch (e) {
      controlo.current = null;
      // O ficheiro já subiu, mas o trabalho não ficou guardado: não fica perdido no armazenamento
      if (url) apagarFicheiro(url).catch(() => {});
      setErro(e instanceof EnvioCancelado ? '' : e.message);
      setProgresso(null);
      setAGuardar(null);
    }
  }

  return (
    <form
      onSubmit={e => { e.preventDefault(); guardar(!item && Boolean(modulo)); }}
      className="grid gap-x-8 gap-y-5 md:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]"
    >
      <div className="space-y-5">
        <Campo rotulo={texto('titulo')} htmlFor={`${ids}-titulo`}>
          <input
            id={`${ids}-titulo`}
            value={titulo}
            onChange={e => setTitulo(e.target.value)}
            maxLength={120}
            required
            autoFocus
            placeholder={texto('tituloExemplo')}
            className={`${inputCls} h-10`}
          />
        </Campo>

        <div>
          <p className="mb-1.5 text-xs font-medium text-cinza">{texto('tipo')}</p>
          <div role="radiogroup" aria-label={texto('tipo')} className="flex flex-wrap gap-2">
            {TIPOS_FICHEIRO.map(x => (
              <button
                key={x.tipo}
                type="button"
                role="radio"
                aria-checked={tipo === x.tipo}
                onClick={() => mudarTipo(x.tipo)}
                className={`h-9 rounded-full border px-4 text-sm font-medium transition
                            ${tipo === x.tipo ? 'border-tinta bg-tinta text-superficie' : 'border-linha-2 text-tinta-2 hover:border-tinta/40'}`}
              >
                {textoFicheiro(`tipos.${x.tipo}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-cinza">{item ? texto('trocarFicheiro') : texto('ficheiro')}</p>
          <ZonaFicheiro id={`${ids}-ficheiro`} tipo={tipo} desligada={Boolean(aGuardar)} onEscolher={escolher} />
          {escolhido && (
            <LinhaFicheiro ficheiro={escolhido.ficheiro} erro={escolhido.erro} progresso={progresso} onTirar={tirarFicheiro} />
          )}
        </div>

        {!item && modulosEnvio.length > 0 && (
          <Campo
            rotulo={t.modulo.singular}
            htmlFor={`${ids}-modulo`}
            ajuda={texto('soAparecem', {
              modulos: minuscula(t.modulo.plural), trabalhos: minuscula(t.trabalho.plural), generoModulo: t.modulo.genero,
            })}
          >
            <EscolhaModulo id={`${ids}-modulo`} valor={modulo} onChange={setModulo} modulos={modulosEnvio} termos={t} agrup={agrup} opcional />
          </Campo>
        )}

        {!semDescricao && (
          <Campo rotulo={texto('descricao')} htmlFor={`${ids}-descricao`}>
            <textarea
              id={`${ids}-descricao`}
              value={descricao}
              onChange={e => setDescricao(e.target.value)}
              maxLength={MAX_DESCRICAO}
              rows={3}
              placeholder={texto('descricaoExemplo')}
              className={`${inputCls} resize-y`}
            />
            {descricao.length > MAX_DESCRICAO - 100 && (
              <p className="mt-1 text-right text-xs text-cinza">{descricao.length} / {MAX_DESCRICAO}</p>
            )}
          </Campo>
        )}

        {erro && <p role="alert" className="rounded-lg border border-ecgm-r/30 bg-ecgm-r/5 px-3 py-2 text-sm text-ecgm-r">{erro}</p>}
      </div>

      <div className="space-y-3">
        <p className="text-xs font-medium text-cinza">{texto('previsualizacao')}</p>
        {previa?.url ? (
          <Previsualizacao item={previa} />
        ) : (
          <div className="grid aspect-[4/3] w-full place-items-center rounded-xl border border-dashed border-linha-2 bg-mosaico px-6 text-center text-sm text-cinza">
            {texto('escolheFicheiro')}
          </div>
        )}
        {/* O tipo da pré-visualização, e não o botão escolhido: ao editar, o ficheiro antigo fica até se escolher outro */}
        {previa?.url && previa.tipo === 'modelo3d' && <p className="text-xs text-cinza">{texto('dicaRodar')}</p>}
        {!item && modulo && (
          <p className="rounded-lg border border-linha bg-papel px-4 py-3 text-xs text-tinta-2">
            {texto('aoEnviar', {
              modulo: minuscula(t.modulo.singular), trabalho: minuscula(t.trabalho.singular),
              genero: t.trabalho.genero, generoModulo: t.modulo.genero,
            })}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-linha pt-4 md:col-span-2">
        <button type="button" onClick={onFechar} className="mr-auto text-sm text-cinza hover:text-tinta">{geral('cancelar')}</button>
        {item ? (
          <button type="submit" disabled={!pronto} className="botao-acao disabled:opacity-50">
            {aGuardar === 'guardar' ? geral('aGuardar') : geral('guardar')}
          </button>
        ) : (
          <>
            <button type="button" onClick={() => guardar(false)} disabled={!pronto} className="botao disabled:opacity-50">
              {aGuardar === 'pessoal' ? geral('aGuardar') : texto('guardarPessoal')}
            </button>
            {modulosEnvio.length > 0 && (
              <button type="button" onClick={() => guardar(true)} disabled={!pronto || !modulo} className="botao-acao disabled:opacity-50">
                {aGuardar === 'enviar' ? texto('aEnviar') : texto('enviar')}
              </button>
            )}
          </>
        )}
      </div>
    </form>
  );
}

/** O detalhe de um dos meus trabalhos, com as ações do seu estado */
export function DetalheTrabalho({
  item, termos: t, agrup, modulo, linkSite, modulosEnvio, semMigracao, aTratar, onEnviar, onEditar, onCancelar, onRetirar, onApagar,
}) {
  const texto = useTranslations('painel.trabalhos.detalhe');
  const doForm = useTranslations('painel.trabalhos.form');
  const doTrabalho = useTranslations('painel.trabalho');
  const geral = useTranslations('painel.geral');
  const comum = useTranslations('comum');
  const data = useData();
  const ids = useId();
  const acoes = acoesDoTrabalho(item, { podeSubmeter: modulosEnvio.length > 0 });
  const [aEnviar, setAEnviar] = useState(false);
  const inicial = modulosEnvio.find(m => m.id_modulo === item.id_modulo) ?? (modulosEnvio.length === 1 ? modulosEnvio[0] : null);
  const [destino, setDestino] = useState(inicial ? String(inicial.id_modulo) : '');

  const meta = [modulo?.nome, modulo && anoSemestre(modulo.ano, modulo.semestre, agrup), data(item.created_at)]
    .filter(Boolean).join(' · ');
  const moduloEmFrase = minuscula(t.modulo.singular);
  const explicacao = texto(`explicacao.${item.status}`, {
    trabalho: minuscula(t.trabalho.singular), modulo: moduloEmFrase, genero: t.trabalho.genero, generoModulo: t.modulo.genero,
  });

  return (
    <div className="space-y-4">
      <Previsualizacao item={item} />

      <div>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold text-tinta">{item.titulo || comum('semTitulo')}</h2>
          <Estado estado={item.status} t={t.trabalho} />
        </div>
        {meta && <p className="mt-1 text-sm text-cinza">{meta}</p>}
        {item.descricao && <p className="mt-3 whitespace-pre-line text-sm text-tinta-2">{item.descricao}</p>}
      </div>

      {item.status === 'rejeitado' && (
        <div className="rounded-lg border border-ecgm-r/25 bg-ecgm-r/5 px-4 py-3 text-sm text-tinta-2">
          <b className="font-medium text-tinta">{texto('motivo')}</b>{' '}
          {item.motivo_rejeicao ?? (semMigracao ? texto('motivoNaNotificacao') : texto('semMotivo'))}
          {item.decidido_em && <span className="text-cinza"> ({data(item.decidido_em)})</span>}
        </div>
      )}

      <p className="text-sm text-cinza">{explicacao}</p>

      {aEnviar ? (
        <div className="rounded-xl border border-dashed border-linha-2 p-4">
          <Campo rotulo={texto('enviarPara', { modulo: moduloEmFrase })} htmlFor={`${ids}-destino`}>
            <EscolhaModulo id={`${ids}-destino`} valor={destino} onChange={setDestino} modulos={modulosEnvio} termos={t} agrup={agrup} />
          </Campo>
          <div className="mt-3 flex items-center gap-3">
            <button type="button" onClick={() => onEnviar(item, Number(destino))} disabled={aTratar || !destino} className="botao-acao disabled:opacity-50">
              {texto('confirmarEnvio')}
            </button>
            <button type="button" onClick={() => setAEnviar(false)} className="text-sm text-cinza hover:text-tinta">{geral('cancelar')}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {acoes.includes('enviar') && (
            <button type="button" onClick={() => setAEnviar(true)} disabled={aTratar} className="botao-acao disabled:opacity-50">
              {item.status === 'rejeitado' ? texto('enviarDeNovo') : doForm('enviar')}
            </button>
          )}
          {acoes.includes('editar') && (
            <button type="button" onClick={() => onEditar(item)} disabled={aTratar} className="botao disabled:opacity-50">{geral('editar')}</button>
          )}
          {acoes.includes('cancelar') && (
            <button type="button" onClick={() => onCancelar(item)} disabled={aTratar} className="botao disabled:opacity-50">{texto('cancelarPedido')}</button>
          )}
          {item.status === 'aprovado' && linkSite && (
            <Link href={linkSite} className="botao">{geral('verNoSite')} ↗</Link>
          )}
          {acoes.includes('retirar') && (
            <button type="button" onClick={() => onRetirar(item)} disabled={aTratar} className="botao hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
              {doTrabalho('retirarTitulo', { biblioteca: minuscula(t.biblioteca.singular), genero: t.biblioteca.genero })}
            </button>
          )}
          {acoes.includes('apagar') && (
            <button type="button" onClick={() => onApagar(item)} disabled={aTratar} className="botao ml-auto hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
              {geral('apagar')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
