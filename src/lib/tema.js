/**
 * Modo claro / escuro.
 * A escolha fica guardada no browser (localStorage, chave "tema": "claro" | "escuro").
 * Sem escolha guardada, o site abre no modo claro.
 */

/** Script do <head>: repõe a escolha guardada antes de a página ser pintada (não pisca) */
export const SCRIPT_TEMA =
  "try{if(localStorage.getItem('tema')==='escuro')document.documentElement.classList.add('dark')}catch(e){}";

/**
 * O mesmo, já com a página aberta. Numa página 404 o React volta a escrever o <html> no browser
 * e perde-se a classe que o script pôs.
 */
export function reporTema() {
  try {
    if (localStorage.getItem('tema') === 'escuro') document.documentElement.classList.add('dark');
  } catch { /* sem localStorage fica o modo claro */ }
}
