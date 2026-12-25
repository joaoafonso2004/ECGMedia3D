/**
 * Predefinições do criador de vídeo guardadas na conta da pessoa.
 * Cada uma é um ficheiro JSON na pasta dela, num bucket privado: só o servidor lhe
 * mexe, depois de confirmar a sessão.
 */

import { clienteServico, sessaoDoPedido } from '@/lib/servidor';
import { nomeDoPreset, opcoesDoPreset, TIPOS_PRESET } from '@/lib/estudios/presets';

const PAGINA = 100;
const LIMITE_PEDIDO = 64 * 1024;
const responder = (dados, status = 200) =>
  Response.json(dados, { status, headers: { 'Cache-Control': 'private, no-store' } });

const nomeDoFicheiro = nome => `${Buffer.from(nome).toString('base64url')}.json`;

function nomeDoObjeto(ficheiro) {
  if (!ficheiro.endsWith('.json')) return null;
  const nome = nomeDoPreset(Buffer.from(ficheiro.slice(0, -5), 'base64url').toString('utf8'));
  return nome && nomeDoFicheiro(nome) === ficheiro ? nome : null;
}

async function pedido(request, operar) {
  try {
    const url = new URL(request.url);
    const origem = request.headers.get('origin');
    if (request.method !== 'GET' && origem && origem !== url.origin) return responder({ erro: 'origem' }, 403);
    const { user } = await sessaoDoPedido();
    const params = url.searchParams;
    if (!user || params.get('conta') !== user.id) return responder({ erro: 'sessao' }, 401);
    const tipo = params.get('tipo');
    if (!TIPOS_PRESET.includes(tipo)) return responder({ erro: 'invalido' }, 400);
    const nome = nomeDoPreset(params.get('nome'));
    if (!nome && params.has('nome')) return responder({ erro: 'invalido' }, 400);
    const pasta = `${user.id}/${tipo}`;
    const caminho = nome ? `${pasta}/${nomeDoFicheiro(nome)}` : null;
    const loja = clienteServico().storage.from('presets-video');
    return await operar({ loja, tipo, pasta, caminho });
  } catch {
    return responder({ erro: 'indisponivel' }, 503);
  }
}

export function GET(request) {
  return pedido(request, async ({ loja, tipo, pasta, caminho }) => {
    if (caminho) {
      const { data, error } = await loja.download(caminho);
      if (error) return responder({ erro: 'indisponivel' }, 503);
      const opcoes = opcoesDoPreset(tipo, JSON.parse(await data.text()));
      return opcoes ? responder({ opcoes }) : responder({ erro: 'invalido' }, 400);
    }

    const nomes = [];
    for (let offset = 0; ; offset += PAGINA) {
      const { data, error } = await loja.list(pasta, {
        limit: PAGINA, offset, sortBy: { column: 'name', order: 'asc' },
      });
      if (error) return responder({ erro: 'indisponivel' }, 503);
      nomes.push(...data.map(objeto => nomeDoObjeto(objeto.name)).filter(Boolean));
      if (data.length < PAGINA) break;
    }
    return responder({ nomes: [...new Set(nomes)].sort((a, b) => a.localeCompare(b, 'pt')) });
  });
}

async function lerOpcoes(request, tipo) {
  if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')) return null;
  const leitor = request.body.getReader();
  const partes = [];
  let tamanho = 0;
  try {
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      tamanho += value.byteLength;
      if (tamanho > LIMITE_PEDIDO) {
        await leitor.cancel();
        return null;
      }
      partes.push(value);
    }
    return opcoesDoPreset(tipo, JSON.parse(Buffer.concat(partes).toString('utf8')));
  } catch {
    return null;
  } finally {
    leitor.releaseLock();
  }
}

function escrever(request, atualizar) {
  return pedido(request, async ({ loja, tipo, caminho }) => {
    const opcoes = caminho && await lerOpcoes(request, tipo);
    if (!opcoes) return responder({ erro: 'invalido' }, 400);
    const dados = new Blob([JSON.stringify(opcoes)], { type: 'application/json' });
    const envio = { contentType: 'application/json', cacheControl: '0', upsert: false };
    const { error } = atualizar ? await loja.update(caminho, dados, envio) : await loja.upload(caminho, dados, envio);
    if (error) {
      if (!atualizar && (error.statusCode === '409' || error.status === 409 || /already exists/i.test(error.message))) {
        return responder({ erro: 'duplicado' }, 409);
      }
      return responder({ erro: 'indisponivel' }, 503);
    }
    return responder({ ok: true });
  });
}

export const POST = request => escrever(request, false);
export const PUT = request => escrever(request, true);

export function DELETE(request) {
  return pedido(request, async ({ loja, caminho }) => {
    if (!caminho) return responder({ erro: 'invalido' }, 400);
    const { error } = await loja.remove([caminho]);
    return error ? responder({ erro: 'indisponivel' }, 503) : responder({ ok: true });
  });
}
