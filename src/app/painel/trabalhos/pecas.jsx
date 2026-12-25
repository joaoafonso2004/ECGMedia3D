'use client';

/*
 * Peças de "Os meus trabalhos": o formulário (novo trabalho ou editar) e o
 * detalhe de um trabalho, com o que se pode fazer em cada estado.
 */

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { minuscula } from '@/lib/terminologia';
import { anoSemestre } from '@/lib/rotulos';
import {
  acoesDoTrabalho, estadoAoEnviar, tipoDoFicheiro, erroDoFicheiro, erroDoOriginal, aceites, TIPOS_FICHEIRO, LIMITE_MB, LIMITE_ORIGINAL_MB, MAX_TITULO, MAX_DESCRICAO,
} from '@/lib/trabalhos';
import { acoesDoVideo, linkFazerVideo, situacaoDoVideo } from '@/lib/videoDoTrabalho';
import { enviarFicheiro, apagarFicheiro, EnvioCancelado } from '@/lib/envio';
import { pedirModeloLeve } from '@/lib/pedirModeloLeve';
import { Campo, inputCls } from '@/components/tipos/ui';
import { Estado, Previsualizacao, useData } from '@/components/painel/Trabalho';
import { ESTUDIOS, ESTUDIO_INICIAL, estudioDisponivel, textosDoPost } from '@/lib/estudios/lista';
import { usePainel } from '@/app/painel/PainelContexto';
import BotaoFalar from '@/components/mensagens/BotaoFalar';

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
      <span className="mt-1 text-xs text-cinza">{tipo === 'modelo3d' ? texto('ouClicaModelo', { mb: LIMITE_ORIGINAL_MB, final: LIMITE_MB }) : texto('ouClica', { mb: LIMITE_MB })}</span>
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

/**
 * O ficheiro escolhido: nome e tamanho, o progresso do envio, ou porque foi recusado.
 *   original: o modelo como a pessoa o escolheu, se o que vai seguir for a versão mais leve
 *   aAliviar: a versão mais leve ainda está a ser feita
 *   onTrocar: passar da versão mais leve para o original, ou voltar (null se não der)
 */
function LinhaFicheiro({ ficheiro, original, aAliviar, usaOriginal, erro, progresso, onTrocar, onTirar }) {
  const texto = useTranslations('painel.trabalhos.form');
  const tamanho = useTamanho();
  const aEnviar = progresso != null;
  const pct = Math.round((progresso ?? 0) * 100);
  return (
    <div className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm ${erro ? 'border-ecgm-r/40 bg-ecgm-r/5' : 'border-linha bg-papel'}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate font-medium text-tinta">{ficheiro.name} · {original && !usaOriginal
            ? <>{tamanho(original.size)} <span aria-hidden>→</span><span className="sr-only">{texto('passaA')}</span> {tamanho(ficheiro.size)}</>
            : tamanho(ficheiro.size)}</p>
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
        {aAliviar && <p role="status" className="mt-0.5 animate-pulse text-xs text-cinza">{texto('aAliviar')}</p>}
        {original && !aEnviar && (
          <p className="mt-0.5 text-xs text-cinza">
            {texto(usaOriginal ? 'vaiOriginal' : 'aliviado')}
            {onTrocar && (
              <button type="button" onClick={onTrocar} className="ml-2 font-medium text-acao underline underline-offset-2">
                {texto(usaOriginal ? 'usarLeve' : 'usarOriginal')}
              </button>
            )}
          </p>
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
 * A capa de um modelo 3D, tirada no browser no estúdio escolhido (src/lib/estudios/capa.js).
 * Sem modelo, null; enquanto se tira, { aTirar: true }; depois { blob, url } ou { erro: true }.
 * O motor 3D só é carregado quando é preciso.
 */
function useCapa(urlModelo, estudio) {
  // No Sai do post, o nome e o subtítulo são os da entidade
  const { entidade } = usePainel();
  const textoPost = useTranslations('painel.ficheiro.post');
  const post = useMemo(() => (estudio === 'post' ? textosDoPost(entidade, textoPost) : null), [estudio, entidade, textoPost]);
  const chave = urlModelo && estudioDisponivel(estudio) ? `${estudio}|${urlModelo}|${post?.nome ?? ''}` : null;
  const [capa, setCapa] = useState(null);

  useEffect(() => {
    if (!chave) return undefined;
    const controlo = new AbortController();
    const sinal = controlo.signal;
    import('@/lib/estudios/capa')
      .then(({ gerarCapa }) => gerarCapa({ url: urlModelo, estudio, post }, { sinal }))
      .then(r => { if (!sinal.aborted) setCapa({ chave, ...r }); else URL.revokeObjectURL(r.url); })
      .catch(() => { if (!sinal.aborted) setCapa({ chave, erro: true }); });
    return () => controlo.abort();
  }, [chave, urlModelo, estudio, post]);

  // O endereço local da capa é libertado quando muda ou o formulário fecha
  const urlCapa = capa?.url;
  useEffect(() => () => { if (urlCapa) URL.revokeObjectURL(urlCapa); }, [urlCapa]);

  if (!chave) return null;
  return capa?.chave === chave ? capa : { aTirar: true };
}

/** A amostra de cada estúdio (globals.css); os nomes inteiros, para o Tailwind os encontrar */
const AMOSTRA = { claro: 'estudio-claro', betao: 'estudio-betao', escuro: 'estudio-escuro', cor: 'estudio-cor', foco: 'estudio-foco', post: 'estudio-post' };

/** Escolha do estúdio onde se tira a capa (os de lista.js) */
function EscolhaEstudio({ valor, onChange, desligada }) {
  const texto = useTranslations('painel.trabalhos.form');
  const nomes = useTranslations('painel.ficheiro.estudios');
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-cinza">{texto('estudio')}</p>
      <div role="radiogroup" aria-label={texto('estudio')} className="flex flex-wrap gap-2">
        {ESTUDIOS.map(e => (
          <button
            key={e.id}
            type="button"
            role="radio"
            aria-checked={valor === e.id}
            disabled={desligada || e.porFazer}
            onClick={() => onChange(e.id)}
            className={`flex h-9 items-center gap-2 rounded-full border pl-1.5 pr-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-45
                        ${valor === e.id ? 'border-tinta bg-tinta text-superficie' : 'border-linha-2 text-tinta-2 hover:border-tinta/40'}`}
          >
            <span aria-hidden className={`size-6 rounded-full border border-white/40 ${AMOSTRA[e.id]}`} />
            {nomes(e.id)}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-cinza">{texto('estudioAjuda')}</p>
    </div>
  );
}

/**
 * Novo trabalho ou editar um (pessoal ou rejeitado), como na maquete B03:
 * tipo, ficheiro (arrastar ou escolher, até 50 MB), módulo, descrição e
 * pré-visualização. O ficheiro vai diretamente para o armazenamento, com a
 * barra de progresso, e o envio pode ser cancelado no "×".
 * "Guardar como pessoal" não avisa ninguém; "Enviar para aprovação" avisa
 * quem aprova no módulo. Num módulo onde a própria pessoa aprova, o botão
 * é "Publicar" e o trabalho fica logo aprovado.
 *   idsPublicar: os módulos onde a pessoa aprova
 *   semDescricao: a coluna ainda não existe (migração 20261206_armazenamento.sql por correr)
 *   semCapa: as colunas da capa ainda não existem (migração 20261215_capas_estudio.sql por correr)
 *   podeCriar: a pessoa pode usar o criador de vídeo
 * Num modelo 3D, escolhe-se o estúdio e a capa é tirada logo no browser; sobe ao guardar.
 * "Guardar e fazer vídeo" guarda-o como pessoal e abre o criador: assim, o trabalho e o
 * vídeo seguem depois no mesmo pedido.
 */
export function FormTrabalho({ item = null, termos: t, agrup, modulosEnvio, idsPublicar = [], semDescricao, semCapa, podeCriar = false, onGuardar, onFechar }) {
  const texto = useTranslations('painel.trabalhos.form');
  const geral = useTranslations('painel.geral');
  const textoFicheiro = useTranslations('painel.ficheiro');
  const ids = useId();
  const [titulo, setTitulo] = useState(item?.titulo ?? '');
  const [tipo, setTipo] = useState(TIPOS_FICHEIRO.some(x => x.tipo === item?.tipo) ? item.tipo : 'modelo3d');
  const [escolhido, setEscolhido] = useState(null); // { ficheiro, erro, url (para a pré-visualização), aAliviar, original, leve }
  const [modulo, setModulo] = useState(modulosEnvio.length === 1 ? String(modulosEnvio[0].id_modulo) : '');
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [aGuardar, setAGuardar] = useState(null); // o botão carregado: 'pessoal', 'video', 'enviar' ou 'guardar'
  const [progresso, setProgresso] = useState(null); // 0 a 1 enquanto o ficheiro sobe
  const [erro, setErro] = useState('');
  const [estudio, setEstudio] = useState(estudioDisponivel(item?.estudio) ? item.estudio : ESTUDIO_INICIAL);
  const [verModelo, setVerModelo] = useState(false); // na pré-visualização: a capa ou o modelo a rodar
  const controlo = useRef(null);

  // Fechar o formulário a meio do envio cancela-o
  useEffect(() => () => controlo.current?.abort(), []);

  // A versão mais leve que se está a fazer deixa de interessar se se escolher outro ficheiro ou fechar
  const alivio = useRef(null);
  useEffect(() => () => alivio.current?.abort(), []);

  // O endereço local da pré-visualização é libertado quando muda ou o formulário fecha
  const urlLocal = escolhido?.url;
  useEffect(() => () => { if (urlLocal) URL.revokeObjectURL(urlLocal); }, [urlLocal]);

  /** O ficheiro que vai seguir (e se pré-visualiza), com o que se sabe dele */
  function usar(f, resto = {}) {
    const problema = erroDoFicheiro(f, textoFicheiro);
    setEscolhido({ ficheiro: f, erro: problema, url: problema ? null : URL.createObjectURL(f), ...resto });
  }

  async function escolher(f) {
    setErro('');
    alivio.current?.abort();
    if (!f) { setEscolhido(null); return; }
    const doFicheiro = tipoDoFicheiro(f.name);
    if (doFicheiro) setTipo(doFicheiro); // largar um vídeo com "Modelo 3D" escolhido muda o tipo
    const problema = erroDoOriginal(f, textoFicheiro);
    if (problema || doFicheiro !== 'modelo3d') { usar(f, problema ? { erro: problema, url: null } : {}); return; }

    // A capa e a pré-visualização esperam pela versão mais leve: é essa que se vai publicar
    const pedido = new AbortController();
    alivio.current = pedido;
    setEscolhido({ ficheiro: f, erro: '', url: null, aAliviar: true });
    const leve = await pedirModeloLeve(f, { sinal: pedido.signal });
    if (pedido.signal.aborted) return;
    usar(leve ?? f, leve ? { original: f, leve } : {});
  }

  /** Entre a versão mais leve e o original, se o original couber no limite */
  function trocarVersao() {
    const { original, leve, ficheiro: atual } = escolhido;
    usar(atual === leve ? original : leve, { original, leve });
  }

  function mudarTipo(novoTipo) {
    setTipo(novoTipo);
    if (escolhido && tipoDoFicheiro(escolhido.ficheiro.name) !== novoTipo) { alivio.current?.abort(); setEscolhido(null); }
  }

  const ficheiro = escolhido && !escolhido.erro && !escolhido.aAliviar ? escolhido.ficheiro : null;
  // O modelo da capa: o ficheiro novo, ou o que já estava (sem capa, ou noutro estúdio)
  const modeloNovo = Boolean(escolhido && !escolhido.erro) && tipo === 'modelo3d';
  const modeloAntigo = !escolhido && item?.tipo === 'modelo3d' && item.url;
  const comCapa = !semCapa && (modeloNovo || modeloAntigo);
  const capaGuardada = modeloAntigo && item.capa_url && item.estudio === estudio ? item.capa_url : null;
  const capa = useCapa(comCapa && !capaGuardada ? (modeloNovo ? escolhido.url : item.url) : null, estudio);
  // Sem módulo escolhido, o botão diz "Publicar" só se for assim em todos
  const publica = modulo
    ? estadoAoEnviar(modulo, idsPublicar) === 'aprovado'
    : modulosEnvio.length > 0 && modulosEnvio.every(m => estadoAoEnviar(m.id_modulo, idsPublicar) === 'aprovado');
  const pronto = titulo.trim() && (item || ficheiro) && !escolhido?.erro && !escolhido?.aAliviar && !aGuardar && !capa?.aTirar;
  const previa = escolhido?.url ? { url: escolhido.url, tipo, titulo } : escolhido?.aAliviar ? null : item;

  function tirarFicheiro() {
    if (progresso != null) controlo.current?.abort();
    else escolher(null);
  }

  async function guardar(enviar, fazerVideo = false) {
    if (!pronto) return;
    setAGuardar(item ? 'guardar' : enviar ? 'enviar' : fazerVideo ? 'video' : 'pessoal');
    setErro('');
    let url = null, urlCapa = null;
    try {
      if (ficheiro) {
        controlo.current = new AbortController();
        setProgresso(0);
        ({ url } = await enviarFicheiro(ficheiro, {
          onProgresso: setProgresso, sinal: controlo.current.signal, texto: textoFicheiro,
        }));
        controlo.current = null;
      }
      // A capa sobe depois do modelo, com o nome dele (o JPEG é pequeno: não precisa de barra)
      if (comCapa && capa?.blob) {
        const nome = `${(ficheiro?.name ?? titulo).replace(/\.[^.]+$/, '')}-capa.jpg`;
        const ficheiroCapa = new File([capa.blob], nome, { type: 'image/jpeg' });
        ({ url: urlCapa } = await enviarFicheiro(ficheiroCapa, { texto: textoFicheiro }));
      }
      await onGuardar({
        titulo: titulo.trim(),
        ...(semDescricao ? {} : { descricao: descricao.trim() || null }),
        ...(url ? { url, tipo } : {}),
        ...(urlCapa ? { capa_url: urlCapa, estudio } : {}),
        // Um modelo novo precisa da sua própria capa, mesmo quando a captura falha.
        ...(!urlCapa && !semCapa && ficheiro ? { capa_url: null, estudio: modeloNovo ? estudio : null } : {}),
        ...(item ? {} : { status: enviar ? estadoAoEnviar(modulo, idsPublicar) : 'pessoal', id_modulo: modulo ? Number(modulo) : null }),
      }, { fazerVideo });
    } catch (e) {
      controlo.current = null;
      // O ficheiro já subiu, mas o trabalho não ficou guardado: não fica perdido no armazenamento
      if (url) apagarFicheiro(url).catch(() => {});
      if (urlCapa) apagarFicheiro(urlCapa).catch(() => {});
      setErro(e instanceof EnvioCancelado ? '' : e.message);
      setProgresso(null);
      setAGuardar(null);
    }
  }

  return (
    <form
      onSubmit={e => { e.preventDefault(); guardar(!item && Boolean(modulo)); }}
      className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-5 md:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]"
    >
      <div className="space-y-5">
        <Campo rotulo={texto('titulo')} htmlFor={`${ids}-titulo`}>
          <input
            id={`${ids}-titulo`}
            value={titulo}
            onChange={e => setTitulo(e.target.value)}
            maxLength={MAX_TITULO}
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
            <LinhaFicheiro
              ficheiro={escolhido.ficheiro}
              original={escolhido.original}
              aAliviar={escolhido.aAliviar}
              usaOriginal={Boolean(escolhido.original) && escolhido.ficheiro === escolhido.original}
              erro={escolhido.erro}
              progresso={progresso}
              onTrocar={!aGuardar && escolhido.original && !erroDoFicheiro(escolhido.original, textoFicheiro) ? trocarVersao : null}
              onTirar={tirarFicheiro}
            />
          )}
        </div>

        {comCapa && <EscolhaEstudio valor={estudio} onChange={setEstudio} desligada={Boolean(aGuardar)} />}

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
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-cinza">{texto('previsualizacao')}</p>
          {comCapa && (
            <div role="tablist" className="flex rounded-full border border-linha-2 p-0.5 text-xs font-medium">
              {[[false, 'verCapa'], [true, 'verModelo']].map(([modelo, chave]) => (
                <button
                  key={chave}
                  type="button"
                  role="tab"
                  aria-selected={verModelo === modelo}
                  onClick={() => setVerModelo(modelo)}
                  className={`h-7 rounded-full px-3 transition ${verModelo === modelo ? 'bg-tinta text-superficie' : 'text-tinta-2 hover:text-tinta'}`}
                >
                  {texto(chave)}
                </button>
              ))}
            </div>
          )}
        </div>
        {comCapa && !verModelo ? (
          <CapaDoModelo capa={capa} guardada={capaGuardada} titulo={titulo} />
        ) : previa?.url ? (
          <Previsualizacao item={previa} />
        ) : (
          <div className="grid aspect-[4/3] w-full place-items-center rounded-xl border border-dashed border-linha-2 bg-mosaico px-6 text-center text-sm text-cinza">
            {texto(escolhido?.aAliviar ? 'aAliviar' : 'escolheFicheiro')}
          </div>
        )}
        {/* O tipo da pré-visualização, e não o botão escolhido: ao editar, o ficheiro antigo fica até se escolher outro */}
        {previa?.url && previa.tipo === 'modelo3d' && (!comCapa || verModelo) && <p className="text-xs text-cinza">{texto('dicaRodar')}</p>}
        {!item && modulo && (
          <p className="rounded-lg border border-linha bg-papel px-4 py-3 text-xs text-tinta-2">
            {texto(publica ? 'aoPublicar' : 'aoEnviar', {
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
            {podeCriar && tipo === 'modelo3d' && (
              <button type="button" onClick={() => guardar(false, true)} disabled={!pronto} className="botao disabled:opacity-50">
                {aGuardar === 'video' ? geral('aGuardar') : texto('guardarFazerVideo')}
              </button>
            )}
            {modulosEnvio.length > 0 && (
              <button type="button" onClick={() => guardar(true)} disabled={!pronto || !modulo} className="botao-acao disabled:opacity-50">
                {aGuardar === 'enviar'
                  ? texto(publica ? 'aPublicar' : 'aEnviar')
                  : texto(publica ? 'publicar' : 'enviar')}
              </button>
            )}
          </>
        )}
      </div>
    </form>
  );
}

/** A capa na pré-visualização: a que já estava, a que se está a tirar, ou porque não saiu */
function CapaDoModelo({ capa, guardada, titulo }) {
  const texto = useTranslations('painel.trabalhos.form');
  const caixa = 'aspect-[16/10] w-full overflow-hidden rounded-xl border border-linha bg-mosaico';
  const src = guardada ?? capa?.url;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- endereço local (blob:) ou do Supabase
    return <img src={src} alt={titulo} className={`${caixa} object-cover`} />;
  }
  if (capa?.erro) {
    return <div role="alert" className={`${caixa} grid place-items-center px-6 text-center text-sm text-cinza`}>{texto('capaFalhou')}</div>;
  }
  return (
    <div role="status" className={`${caixa} grid animate-pulse place-items-center text-sm text-cinza`}>{texto('aTirarCapa')}</div>
  );
}

/**
 * O vídeo de um trabalho, no detalhe: como está, porque foi rejeitado e o que se pode fazer.
 * Sem vídeo, só aparece a quem o pode fazer (e se o trabalho tiver um modelo 3D).
 */
function VideoDoTrabalho({ item, termos: t, publica, podeCriar, aTratar, onEnviar, onCancelar, onApagar }) {
  const texto = useTranslations('painel.trabalhos.video');
  const doDetalhe = useTranslations('painel.trabalhos.detalhe');
  const ids = useId();
  const { video } = item;
  if (!video && !(podeCriar && item.tipo === 'modelo3d')) return null;
  const acoes = acoesDoVideo(item, { podeCriar });
  return (
    <section aria-labelledby={`${ids}-video`} className="space-y-3 rounded-xl border border-linha p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id={`${ids}-video`} className="font-semibold text-tinta">{texto('titulo')}</h3>
        {video && video.status !== item.status && <Estado estado={video.status} t={{ genero: 'm' }} />}
      </div>
      {video && (
        <video key={video.url} src={`${video.url}#t=0.001`} preload="metadata" controls playsInline
          aria-label={texto('titulo')} className="max-h-72 w-full rounded-lg bg-mosaico object-contain" />
      )}
      {video?.status === 'rejeitado' && video.motivo_rejeicao && (
        <p className="text-sm text-tinta-2"><b className="font-medium text-tinta">{doDetalhe('motivo')}</b> {video.motivo_rejeicao}</p>
      )}
      <p className="text-sm text-cinza">
        {texto(`explicacao.${situacaoDoVideo(item)}`, { trabalho: minuscula(t.trabalho.singular), genero: t.trabalho.genero })}
      </p>
      {acoes.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {acoes.includes('enviar') && (
            <button type="button" onClick={() => onEnviar(item)} disabled={aTratar} className="botao-acao disabled:opacity-50">
              {texto(publica ? 'publicar' : 'enviar')}
            </button>
          )}
          {acoes.includes('fazer') && <Link href={linkFazerVideo(item.id_media_items)} className="botao">{texto(video ? 'fazerOutro' : 'fazer')}</Link>}
          {acoes.includes('cancelar') && (
            <button type="button" onClick={() => onCancelar(item)} disabled={aTratar} className="botao disabled:opacity-50">{texto('cancelar')}</button>
          )}
          {acoes.includes('apagar') && (
            <button type="button" onClick={() => onApagar(item)} disabled={aTratar} className="botao ml-auto hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
              {texto('apagar')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** O detalhe de um dos meus trabalhos, com as ações do seu estado */
export function DetalheTrabalho({
  item, termos: t, agrup, modulo, linkSite, modulosEnvio, idsPublicar = [], semMigracao, aTratar, onEnviar, onEditar, onCancelar, onRetirar, onApagar,
  podeCriar, onEnviarVideo, onCancelarVideo, onApagarVideo,
}) {
  const texto = useTranslations('painel.trabalhos.detalhe');
  const doForm = useTranslations('painel.trabalhos.form');
  const doTrabalho = useTranslations('painel.trabalho');
  const geral = useTranslations('painel.geral');
  const comum = useTranslations('comum');
  const data = useData();
  const ids = useId();
  const acoes = acoesDoTrabalho(item, { podeSubmeter: modulosEnvio.length > 0 });
  const dasMensagens = useTranslations('site.mensagens');
  const [aEnviar, setAEnviar] = useState(false);
  const caixaEnvio = useRef(null);
  // A escolha do módulo abre no fim da janela, muitas vezes fora do ecrã: traz-se à vista
  useEffect(() => {
    if (!aEnviar) return;
    caixaEnvio.current?.scrollIntoView({ block: 'nearest' });
    caixaEnvio.current?.querySelector('select')?.focus({ preventScroll: true });
  }, [aEnviar]);
  const inicial = modulosEnvio.find(m => m.id_modulo === item.id_modulo) ?? (modulosEnvio.length === 1 ? modulosEnvio[0] : null);
  const [destino, setDestino] = useState(inicial ? String(inicial.id_modulo) : '');
  const publicaEm = id => estadoAoEnviar(id, idsPublicar) === 'aprovado';
  const publicaSempre = modulosEnvio.length > 0 && modulosEnvio.every(m => publicaEm(m.id_modulo));
  const publicaNoDestino = destino ? publicaEm(destino) : publicaSempre;

  const meta = [modulo?.nome, modulo && anoSemestre(modulo.ano, modulo.semestre, agrup), data(item.created_at)]
    .filter(Boolean).join(' · ');
  const moduloEmFrase = minuscula(t.modulo.singular);
  const explicacao = texto(`explicacao.${item.status === 'pessoal' && publicaSempre ? 'pessoalPublicar' : item.status}`, {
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

      <VideoDoTrabalho item={item} termos={t} publica={publicaEm(item.id_modulo)} podeCriar={podeCriar} aTratar={aTratar}
        onEnviar={onEnviarVideo} onCancelar={onCancelarVideo} onApagar={onApagarVideo} />

      {aEnviar ? (
        <div ref={caixaEnvio} className="scroll-m-5 rounded-xl border border-dashed border-linha-2 p-4">
          <Campo rotulo={texto(publicaSempre ? 'publicarEm' : 'enviarPara', { modulo: moduloEmFrase })} htmlFor={`${ids}-destino`}>
            <EscolhaModulo id={`${ids}-destino`} valor={destino} onChange={setDestino} modulos={modulosEnvio} termos={t} agrup={agrup} />
          </Campo>
          {destino && publicaNoDestino && (
            <p className="mt-2 text-xs text-cinza">
              {doForm('aoPublicar', {
                modulo: moduloEmFrase, trabalho: minuscula(t.trabalho.singular), genero: t.trabalho.genero, generoModulo: t.modulo.genero,
              })}
            </p>
          )}
          <div className="mt-3 flex items-center gap-3">
            <button type="button" onClick={() => onEnviar(item, Number(destino))} disabled={aTratar || !destino} className="botao-acao disabled:opacity-50">
              {publicaNoDestino ? doForm('publicar') : texto('confirmarEnvio')}
            </button>
            <button type="button" onClick={() => setAEnviar(false)} className="text-sm text-cinza hover:text-tinta">{geral('cancelar')}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {item.status !== 'pessoal' && modulo && (
            <BotaoFalar trabalho={{ id: item.id_media_items, titulo: item.titulo || comum('semTitulo'), estado: item.status, modulo: modulo.nome, capa: item.capa_url, meu: true }}>
              {dasMensagens('falarSobreEste', { trabalho: minuscula(t.trabalho.singular), genero: t.trabalho.genero })}
            </BotaoFalar>
          )}
          {acoes.includes('enviar') && (
            <button type="button" onClick={() => setAEnviar(true)} disabled={aTratar} className="botao-acao disabled:opacity-50">
              {publicaSempre ? doForm('publicar') : item.status === 'rejeitado' ? texto('enviarDeNovo') : doForm('enviar')}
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
