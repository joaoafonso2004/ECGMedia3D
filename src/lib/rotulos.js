/**
 * Rótulos dos agrupamentos dos módulos nas páginas públicas.
 *
 * Os módulos têm duas colunas para se arrumarem (ano e semestre). O que
 * elas querem dizer depende do tipo de entidade: numa escola são o ano e o
 * semestre ("1.º ano · 2.º semestre"), num hospital o piso ("Piso 2"), e
 * numa empresa podem estar desligadas. O tipo diz os nomes (termos grupo1
 * e grupo2), o formato e se cada agrupamento está ligado.
 *
 * Aceitam números (1 → "1.º ano", "Piso 1") ou texto livre, mostrado tal como está.
 */

import { PADRAO, minuscula, rotuloGrupo } from './terminologia.js';
import { normalizarConfig } from './tipos.js';

const numero = v => v !== null && v !== '' && !isNaN(Number(v));
const vazio = v => v == null || v === '';

/**
 * Os dois agrupamentos de uma entidade, a partir dos termos e da configuração do tipo:
 * { g1: { termo, formato, ligado }, g2: { … } }. Sem configuração (entidade sem tipo),
 * ficam como sempre foram: Ano e Semestre, ligados.
 */
export function agrupamentos(termos = null, config = null) {
  const termo = chave => termos?.[chave] ?? PADRAO.pt[chave];
  if (!config) {
    return {
      g1: { termo: termo('grupo1'), formato: 'ordinal', ligado: true },
      g2: { termo: termo('grupo2'), formato: 'ordinal', ligado: true },
    };
  }
  const c = normalizarConfig(config);
  return {
    g1: { termo: termo('grupo1'), formato: c.grupo1.formato, ligado: c.grupo1.ligado },
    g2: { termo: termo('grupo2'), formato: c.grupo2.formato, ligado: c.grupo1.ligado && c.grupo2.ligado },
  };
}

/** Os de uma escola, quando a página não diz outros */
export const AGRUPAMENTOS_PADRAO = agrupamentos();

const emIngles = g => g.termo.idioma === 'en';

/** "2.º ano", "Piso 2"; sem valor: "Sem ano", "Sem piso" · "2nd year", "No year" */
export function rotuloAno(ano, g = AGRUPAMENTOS_PADRAO.g1) {
  if (vazio(ano)) return `${emIngles(g) ? 'No' : 'Sem'} ${minuscula(g.termo.singular)}`;
  return numero(ano) ? rotuloGrupo(g.termo, Number(ano), g.formato) : String(ano);
}

/** "1.º semestre", "Sala 1"; sem valor: "Sem semestre" */
export function rotuloSemestre(semestre, g = AGRUPAMENTOS_PADRAO.g2) {
  return rotuloAno(semestre, g);
}

/** Versão curta para os filtros: "1.º sem." · "1st sem." (os outros nomes ficam inteiros) */
export function rotuloSemestreCurto(semestre, g = AGRUPAMENTOS_PADRAO.g2) {
  const semestres = g.termo.singular === (emIngles(g) ? 'Semester' : 'Semestre') && g.formato === 'ordinal';
  if (!semestres || !numero(semestre)) return rotuloSemestre(semestre, g);
  return rotuloGrupo({ ...g.termo, singular: 'sem.' }, Number(semestre));
}

/** "2.º ano · 1.º semestre", "Piso 2": só com os valores que existem e os agrupamentos ligados */
export function anoSemestre(ano, semestre, grupos = AGRUPAMENTOS_PADRAO) {
  return [
    grupos.g1.ligado && !vazio(ano) ? rotuloAno(ano, grupos.g1) : null,
    grupos.g2.ligado && !vazio(semestre) ? rotuloSemestre(semestre, grupos.g2) : null,
  ].filter(Boolean).join(' · ');
}
