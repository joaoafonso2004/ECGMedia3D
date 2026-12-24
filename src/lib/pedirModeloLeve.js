/** Passado este tempo fica o original: quem envia não pode ficar preso à espera */
const LIMITE_MS = 90_000;

/**
 * O modelo mais leve (File, com o mesmo nome), ou null se for melhor enviar o original. Nunca falha
 * por causa do modelo: um ficheiro que não se consiga aliviar segue como está.
 *   sinal: AbortSignal para desistir (a pessoa escolheu outro ficheiro ou fechou o formulário)
 */
export async function pedirModeloLeve(ficheiro, { sinal } = {}) {
  if (typeof Worker === 'undefined') return null;
  let trabalhador = null, limite;
  try {
    const bytes = await ficheiro.arrayBuffer();
    if (sinal?.aborted) return null;
    trabalhador = new Worker(new URL('./modeloLeve.worker.js', import.meta.url), { type: 'module' });
    const leve = await new Promise((resolver, falhar) => {
      trabalhador.onmessage = ({ data }) => (data.erro ? falhar(new Error(data.erro)) : resolver(data.leve));
      trabalhador.onerror = e => falhar(new Error(e.message));
      sinal?.addEventListener('abort', () => resolver(null), { once: true });
      limite = setTimeout(() => resolver(null), LIMITE_MS);
      trabalhador.postMessage(bytes, [bytes]);
    });
    return leve ? new File([leve], ficheiro.name, { type: 'model/gltf-binary' }) : null;
  } catch (e) {
    console.warn('O modelo segue sem ser aliviado:', e.message);
    return null;
  } finally {
    clearTimeout(limite);
    trabalhador?.terminate();
  }
}
