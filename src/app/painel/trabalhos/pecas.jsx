'use client';

/*
 * Peças de "Os meus trabalhos": o formulário (novo trabalho ou editar) e o
 * detalhe de um trabalho, com o que se pode fazer em cada estado.
 */

import Link from 'next/link';
import { useId, useState } from 'react';
import { minuscula, oTermo, doTermo, novo } from '@/lib/terminologia';
import { anoSemestre } from '@/lib/rotulos';
import { acoesDoTrabalho, tipoDoFicheiro, ACEITES } from '@/lib/trabalhos';
import { Campo, inputCls } from '@/components/tipos/ui';
import { Estado, Previsualizacao, g, data } from '@/components/painel/Trabalho';

/** Envia o ficheiro para o armazenamento e devolve o endereço público */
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

/**
 * Novo trabalho ou editar um (pessoal ou rejeitado).
 * Novo: "Guardar como pessoal" não avisa ninguém; "Enviar para aprovação"
 * avisa quem aprova no módulo (maquete B03).
 */
export function FormTrabalho({ item = null, termos: t, agrup, modulosEnvio, onGuardar, onFechar }) {
  const ids = useId();
  const [titulo, setTitulo] = useState(item?.titulo ?? '');
  const [ficheiro, setFicheiro] = useState(null);
  const [modulo, setModulo] = useState(modulosEnvio.length === 1 ? String(modulosEnvio[0].id_modulo) : '');
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState('');

  const tipo = ficheiro ? tipoDoFicheiro(ficheiro.name) : null;
  const erroFicheiro = ficheiro && !tipo ? 'Este formato não é aceite. Usa GLB, PNG, JPG, GIF, MP4, WEBM ou MOV.' : '';
  const pronto = titulo.trim() && (item || ficheiro) && !erroFicheiro && !aGuardar;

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
    <form onSubmit={e => { e.preventDefault(); guardar(!item && Boolean(modulo)); }} className="space-y-5">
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

      <Campo
        rotulo={item ? 'Trocar o ficheiro (opcional)' : 'Ficheiro'}
        htmlFor={`${ids}-ficheiro`}
        ajuda="Modelo 3D (GLB), imagem (PNG, JPG, GIF) ou vídeo (MP4, WEBM, MOV)."
      >
        <input
          id={`${ids}-ficheiro`}
          type="file"
          accept={ACEITES}
          required={!item}
          onChange={e => { setFicheiro(e.target.files?.[0] ?? null); setErro(''); }}
          className="w-full cursor-pointer text-sm text-tinta-2 file:mr-3 file:h-9 file:cursor-pointer file:rounded-lg file:border-0 file:bg-papel file:px-4 file:text-xs file:font-semibold file:text-tinta hover:file:bg-mosaico"
        />
        {ficheiro && !erroFicheiro && <p className="mt-1.5 text-xs text-cinza">{ficheiro.name} · {tamanho(ficheiro.size)}</p>}
        {erroFicheiro && <p className="mt-1.5 text-xs text-ecgm-r">{erroFicheiro}</p>}
      </Campo>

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

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-linha pt-4">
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
      {!item && modulo && (
        <p className="text-xs text-cinza">
          Ao enviar, quem aprova {g(t.modulo, 'nesse', 'nessa')} {minuscula(t.modulo.singular)} recebe uma notificação,
          e {oTermo(t.trabalho)} fica pendente até haver decisão.
        </p>
      )}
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
