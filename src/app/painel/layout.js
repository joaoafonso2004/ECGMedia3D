'use client';

/**
 * Painel único: o mesmo para escolas, hospitais, empresas…
 * O menu sai das permissões da pessoa na entidade escolhida e das partes
 * ligadas no tipo da entidade, com os termos desse tipo (menuPainel.js).
 * As páginas passam do painel antigo (/admin, /gestor, /utilizador) para
 * aqui uma a uma; as que ainda não passaram abrem [...resto]/page.js.
 */

import EstruturaPainel from './EstruturaPainel';
import { PainelProvider } from './PainelContexto';

export default function PainelLayout({ children }) {
  return (
    <PainelProvider>
      <EstruturaPainel>{children}</EstruturaPainel>
    </PainelProvider>
  );
}
