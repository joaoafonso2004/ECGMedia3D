'use client';

/*
 * Peças de "Os meus trabalhos": o formulário (novo trabalho ou editar) e o
 * detalhe de um trabalho, com o que se pode fazer em cada estado.
 */

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { minuscula, oTermo, doTermo, novo } from '@/lib/terminologia';
import { anoSemestre } from '@/lib/rotulos';
import { acoesDoTrabalho, tipoDoFicheiro, erroDoFicheiro, aceites, TIPOS_FICHEIRO, LIMITE_MB } from '@/lib/trabalhos';
import { Campo, inputCls } from '@/components/tipos/ui';
import { Estado, Previsualizacao, g, data } from '@/components/painel/Trabalho';

/**
 * Envia o ficheiro para o armazenamento e devolve o endereço público.
 * Por fazer: ainda usa a rota antiga do R2, que não está configurada. Passa
 * para o Supabase Storage, com o envio direto do browser e a barra de progresso.
 */
export async function enviarFicheiro(ficheiro) {
  const corpo = new FormData();
  corpo.append('file', ficheiro);
  const res = await fetch('/api/upload', { method: 'POST', body: corpo });
  const resposta = await res.json().catch(() => null);
  if (res.status === 413) throw new Error('O ficheiro é grande demais para enviar.');
  if (!res.ok || !resposta?.url) throw new Error(resposta?.error ?? 'Não foi possível enviar o ficheiro.');
  return resposta.url;
}

const tamanho = bytes => (bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} KB`
  : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

/** Escolha do módulo para onde se envia (só os módulos onde a pessoa pode submeter) */
function EscolhaModulo({ id, valor, onChange, modulos, termos: t, agrup, opcional }) {
  return (
    <select id={id} value={valor} onChange={e => onChange(e.target.value)} className={`${inputCls} h-10`}>
      <option value="">{opcional ? `Sem ${minuscula(t.modulo.singular)} (fica pessoal)` : `Escolhe ${oTermo(t.modulo)}…`}</option>
      {modulos.map(m => {
        const grupo = anoSemestre(m.ano, m.semestre, agrup);
        return <option key={m.id_modulo} value={m.id_modulo}>{m.nome}{grupo ? ` · ${grupo}` : ''}</option>;
      })}
    </select>
  );
}

/** Zona onde se larga o ficheiro ou se clica para o escolher (maquete B03) */
function ZonaFicheiro({ id, tipo, onEscolher }) {
  const [porCima, setPorCima] = useState(false);
  const oQue = tipo === 'modelo3d' ? 'o ficheiro .glb' : TIPOS_FICHEIRO.find(x => x.tipo === tipo)?.oQue;
  return (
    <label
      htmlFor={id}
      onDragOver={e => { e.preventDefault(); setPorCima(true); }}
      onDragLeave={() => setPorCima(false)}
      onDrop={e => { e.preventDefault(); setPorCima(false); onEscolher(e.dataTransfer.files?.[0] ?? null); }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition
                  ${porCima ? 'border-acao bg-acao/5' : 'border-linha-2 hover:border-acao/50'}`}
    >
      <span className="text-sm font-semibold text-tinta">Arrasta {oQue} para aqui</span>
      <span className="mt-1 text-xs text-cinza">ou clica para escolher (máx. {LIMITE_MB} MB)</span>
      <input
        id={id}
        type="file"
        accept={aceites(tipo)}
        className="sr-only"
        onChange={e => { onEscolher(e.target.files?.[0] ?? null); e.target.value = ''; }}
      />
    </label>
  );
}

/** O ficheiro escolhido: nome e tamanho, ou porque foi recusado */
function LinhaFicheiro({ ficheiro, erro, onTirar }) {
  return (
    <div className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm ${erro ? 'border-ecgm-r/40 bg-ecgm-r/5' : 'border-linha bg-papel'}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-tinta">{ficheiro.name} · {tamanho(ficheiro.size)}</p>
        {erro && <p className="mt-0.5 text-xs text-ecgm-r">{erro}</p>}
      </div>
      <button type="button" onClick={onTirar} aria-label="Tirar o ficheiro" className="text-lg leading-none text-cinza hover:text-tinta">×</button>
    </div>
  );
}

/**
 * Novo trabalho ou editar um (pessoal ou rejeitado), como na maquete B03:
 * tipo, ficheiro (arrastar ou escolher, até 50 MB), módulo e pré-visualização.
 * "Guardar como pessoal" não avisa ninguém; "Enviar para aprovação" avisa
 * quem aprova no módulo.
 * Por fazer: a barra de progresso e a descrição (falta a coluna na base de dados).
 */
export function FormTrabalho({ item = null, termos: t, agrup, modulosEnvio, onGuardar, onFechar }) {
  const ids = useId();
  const [titulo, setTitulo] = useState(item?.titulo ?? '');
  const [tipo, setTipo] = useState(TIPOS_FICHEIRO.some(x => x.tipo === item?.tipo) ? item.tipo : 'modelo3d');
  const [escolhido, setEscolhido] = useState(null); // { ficheiro, erro, url (para a pré-visualização) }
  const [modulo, setModulo] = useState(modulosEnvio.length === 1 ? String(modulosEnvio[0].id_modulo) : '');
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState('');

  // O endereço local da pré-visualização é libertado quando muda ou o formulário fecha
  const urlLocal = escolhido?.url;
  useEffect(() => () => { if (urlLocal) URL.revokeObjectURL(urlLocal); }, [urlLocal]);

  function escolher(f) {
    setErro('');
    if (!f) { setEscolhido(null); return; }
    const doFicheiro = tipoDoFicheiro(f.name);
    if (doFicheiro) setTipo(doFicheiro); // largar um vídeo com "Modelo 3D" escolhido muda o tipo
    const problema = erroDoFicheiro(f);
    setEscolhido({ ficheiro: f, erro: problema, url: problema ? null : URL.createObjectURL(f) });
  }

  function mudarTipo(novoTipo) {
    setTipo(novoTipo);
    if (escolhido && tipoDoFicheiro(escolhido.ficheiro.name) !== novoTipo) setEscolhido(null);
  }

  const ficheiro = escolhido && !escolhido.erro ? escolhido.ficheiro : null;
  const pronto = titulo.trim() && (item || ficheiro) && !escolhido?.erro && !aGuardar;
  const previa = escolhido?.url ? { url: escolhido.url, tipo, titulo } : item;

  async function guardar(enviar) {
    if (!pronto) return;
    setAGuardar(true);
    setErro('');
    try {
      const url = ficheiro ? await enviarFicheiro(ficheiro) : null;
      await onGuardar({
        titulo: titulo.trim(),
        ...(url ? { url, tipo } : {}),
        ...(item ? {} : { status: enviar ? 'pendente' : 'pessoal', id_modulo: modulo ? Number(modulo) : null }),
      });
    } catch (e) {
      setErro(e.message);
      setAGuardar(false);
    }
  }

  return (
    <form
      onSubmit={e => { e.preventDefault(); guardar(!item && Boolean(modulo)); }}
      className="grid gap-x-8 gap-y-5 md:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]"
    >
      <div className="space-y-5">
        <Campo rotulo="Título" htmlFor={`${ids}-titulo`}>
          <input
            id={`${ids}-titulo`}
            value={titulo}
            onChange={e => setTitulo(e.target.value)}
            maxLength={120}
            required
            autoFocus
            placeholder="Ex.: Personagem low-poly"
            className={`${inputCls} h-10`}
          />
        </Campo>

        <div>
          <p className="mb-1.5 text-xs font-medium text-cinza">Tipo</p>
          <div role="radiogroup" aria-label="Tipo" className="flex flex-wrap gap-2">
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
                {x.rotulo}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-cinza">{item ? 'Trocar o ficheiro (opcional)' : 'Ficheiro'}</p>
          <ZonaFicheiro id={`${ids}-ficheiro`} tipo={tipo} onEscolher={escolher} />
          {escolhido && <LinhaFicheiro ficheiro={escolhido.ficheiro} erro={escolhido.erro} onTirar={() => escolher(null)} />}
        </div>

        {!item && modulosEnvio.length > 0 && (
          <Campo
            rotulo={t.modulo.singular}
            htmlFor={`${ids}-modulo`}
            ajuda={`Só aparecem ${g(t.modulo, 'os', 'as')} ${minuscula(t.modulo.plural)} onde podes enviar ${minuscula(t.trabalho.plural)}.`}
          >
            <EscolhaModulo id={`${ids}-modulo`} valor={modulo} onChange={setModulo} modulos={modulosEnvio} termos={t} agrup={agrup} opcional />
          </Campo>
        )}

        {erro && <p role="alert" className="rounded-lg border border-ecgm-r/30 bg-ecgm-r/5 px-3 py-2 text-sm text-ecgm-r">{erro}</p>}
      </div>

      <div className="space-y-3">
        <p className="text-xs font-medium text-cinza">Pré-visualização</p>
        {previa?.url ? (
          <Previsualizacao item={previa} />
        ) : (
          <div className="grid aspect-[4/3] w-full place-items-center rounded-xl border border-dashed border-linha-2 bg-mosaico px-6 text-center text-sm text-cinza">
            Escolhe um ficheiro para o veres aqui antes de enviar.
          </div>
        )}
        {previa?.url && tipo === 'modelo3d' && <p className="text-xs text-cinza">Roda com o rato para rodar o modelo.</p>}
        {!item && modulo && (
          <p className="rounded-lg border border-linha bg-papel px-4 py-3 text-xs text-tinta-2">
            Ao enviar, quem aprova {g(t.modulo, 'nesse', 'nessa')} {minuscula(t.modulo.singular)} recebe uma notificação,
            e {oTermo(t.trabalho)} fica pendente até haver decisão.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-linha pt-4 md:col-span-2">
        <button type="button" onClick={onFechar} className="mr-auto text-sm text-cinza hover:text-tinta">Cancelar</button>
        {item ? (
          <button type="submit" disabled={!pronto} className="botao-acao disabled:opacity-50">
            {aGuardar ? 'A guardar…' : 'Guardar'}
          </button>
        ) : (
          <>
            <button type="button" onClick={() => guardar(false)} disabled={!pronto} className="botao disabled:opacity-50">
              Guardar como pessoal
            </button>
            {modulosEnvio.length > 0 && (
              <button type="button" onClick={() => guardar(true)} disabled={!pronto || !modulo} className="botao-acao disabled:opacity-50">
                {aGuardar ? 'A enviar…' : 'Enviar para aprovação'}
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
  const ids = useId();
  const acoes = acoesDoTrabalho(item, { podeSubmeter: modulosEnvio.length > 0 });
  const [aEnviar, setAEnviar] = useState(false);
  const inicial = modulosEnvio.find(m => m.id_modulo === item.id_modulo) ?? (modulosEnvio.length === 1 ? modulosEnvio[0] : null);
  const [destino, setDestino] = useState(inicial ? String(inicial.id_modulo) : '');

  const meta = [modulo?.nome, modulo && anoSemestre(modulo.ano, modulo.semestre, agrup), data(item.created_at)]
    .filter(Boolean).join(' · ');
  const trabalho = oTermo(t.trabalho);
  const explicacao = {
    pessoal: `Só tu vês ${trabalho}. Quando estiver pront${g(t.trabalho, 'o', 'a')}, envia-${g(t.trabalho, 'o', 'a')} para aprovação.`,
    pendente: `Está à espera da decisão de quem aprova ${g(t.modulo, 'no', 'na')} ${minuscula(t.modulo.singular)}. Enquanto espera, não se pode mudar; se precisares, cancela o envio.`,
    aprovado: `Está públic${g(t.trabalho, 'o', 'a')} na página ${doTermo(t.modulo)}. Para ${g(t.trabalho, 'o', 'a')} mudares, retira-${g(t.trabalho, 'o', 'a')} primeiro.`,
    rejeitado: `Corrige o que falta e envia de novo.`,
  }[item.status];

  return (
    <div className="space-y-4">
      <Previsualizacao item={item} />

      <div>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold text-tinta">{item.titulo || 'Sem título'}</h2>
          <Estado estado={item.status} t={t.trabalho} />
        </div>
        {meta && <p className="mt-1 text-sm text-cinza">{meta}</p>}
      </div>

      {item.status === 'rejeitado' && (
        <div className="rounded-lg border border-ecgm-r/25 bg-ecgm-r/5 px-4 py-3 text-sm text-tinta-2">
          <b className="font-medium text-tinta">Motivo:</b>{' '}
          {item.motivo_rejeicao ?? (semMigracao ? 'vê a notificação que recebeste.' : 'não foi indicado.')}
          {item.decidido_em && <span className="text-cinza"> ({data(item.decidido_em)})</span>}
        </div>
      )}

      <p className="text-sm text-cinza">{explicacao}</p>

      {aEnviar ? (
        <div className="rounded-xl border border-dashed border-linha-2 p-4">
          <Campo rotulo={`Enviar para ${minuscula(t.modulo.singular)}`} htmlFor={`${ids}-destino`}>
            <EscolhaModulo id={`${ids}-destino`} valor={destino} onChange={setDestino} modulos={modulosEnvio} termos={t} agrup={agrup} />
          </Campo>
          <div className="mt-3 flex items-center gap-3">
            <button type="button" onClick={() => onEnviar(item, Number(destino))} disabled={aTratar || !destino} className="botao-acao disabled:opacity-50">
              Confirmar envio
            </button>
            <button type="button" onClick={() => setAEnviar(false)} className="text-sm text-cinza hover:text-tinta">Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {acoes.includes('enviar') && (
            <button type="button" onClick={() => setAEnviar(true)} disabled={aTratar} className="botao-acao disabled:opacity-50">
              {item.status === 'rejeitado' ? 'Enviar de novo' : 'Enviar para aprovação'}
            </button>
          )}
          {acoes.includes('editar') && (
            <button type="button" onClick={() => onEditar(item)} disabled={aTratar} className="botao disabled:opacity-50">Editar</button>
          )}
          {acoes.includes('cancelar') && (
            <button type="button" onClick={() => onCancelar(item)} disabled={aTratar} className="botao disabled:opacity-50">Cancelar o envio</button>
          )}
          {item.status === 'aprovado' && linkSite && (
            <Link href={linkSite} className="botao">Ver no site ↗</Link>
          )}
          {acoes.includes('retirar') && (
            <button type="button" onClick={() => onRetirar(item)} disabled={aTratar} className="botao hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
              Retirar {g(t.biblioteca, 'do', 'da')} {minuscula(t.biblioteca.singular)}
            </button>
          )}
          {acoes.includes('apagar') && (
            <button type="button" onClick={() => onApagar(item)} disabled={aTratar} className="botao ml-auto hover:!border-ecgm-r hover:text-ecgm-r disabled:opacity-50">
              Apagar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** O título do formulário: "Nova submissão" / "Editar trabalho" */
export const tituloForm = (item, t) => (item ? `Editar ${minuscula(t.trabalho.singular)}` : novo(t.trabalho));
