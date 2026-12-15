'use client';

/**
 * Contexto do painel único: quem tem sessão, as entidades onde está, a
 * entidade escolhida (com o tipo, os termos e a configuração) e o que a
 * pessoa pode fazer lá. As páginas do painel leem tudo daqui (usePainel).
 *
 * A entidade escolhida fica guardada no browser. O administrador da
 * plataforma vê todas as entidades e pode ver o painel como uma função
 * do tipo (só o menu muda; o que pode fazer continua a ser tudo).
 *
 * Os termos leem-se nos dois idiomas: mudar de PT para EN muda logo o
 * painel, sem voltar à base de dados nem perder o que se está a fazer.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { createSupabaseBrowser } from '@/lib/supabase-browser';
import { maiuscula, resolverTermos } from '@/lib/terminologia';
import { normalizarConfig } from '@/lib/tipos';
import { itensDoMenu } from '@/lib/menuPainel';
import { idiomaDoLocale, IDIOMA_PADRAO } from '@/lib/idiomas';
import { escolherEntidade, idsDasEntidades, papelNaEntidade } from '@/lib/painel';

export const PainelCtx = createContext(null);
export const usePainel = () => useContext(PainelCtx);

const GUARDADA = 'painel.entidade';
const COLUNAS_TERMOS = 'tipo_entidade, id_entidade, idioma, chave, singular, plural, genero';
const unicos = lista => [...new Set(lista.filter(v => v != null))];

function lerGuardada() {
  try { return window.localStorage.getItem(GUARDADA); } catch { return null; }
}

/** Lê da base de dados tudo o que o painel precisa (sem mexer no estado) */
async function buscar(slugPedido) {
  const sb = createSupabaseBrowser();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { semSessao: true };

  const [rSuper, rAtrib, rMembros, rFuncoes, rPerfil] = await Promise.all([
    sb.rpc('e_superadmin'),
    sb.from('atribuicoes').select('id_funcao, id_entidade, id_programa, id_modulo').eq('id_utilizador', user.id),
    sb.from('membros_entidade').select('id_entidade, identificador').eq('id_utilizador', user.id),
    sb.from('funcoes').select('id_funcao, id_tipo, slug, ambito, nivel, permissoes, e_base'),
    sb.from('utilizadores').select('nome').eq('id_utilizadores', user.id).maybeSingle(),
  ]);
  const falhou = [rAtrib, rMembros, rFuncoes].find(r => r.error);
  if (falhou) return { erro: falhou.error.message };

  const superadmin = !!rSuper.data;
  const atribuicoes = rAtrib.data ?? [];
  const membros = rMembros.data ?? [];

  // Módulos e programas das funções, para saber de que entidade é cada uma
  const idsModulos = unicos(atribuicoes.map(a => a.id_modulo));
  const rMod = idsModulos.length
    ? await sb.from('modulo').select('id_modulo, id_programa, nome, codigo').in('id_modulo', idsModulos)
    : { data: [] };
  const idsProgramas = unicos([...atribuicoes.map(a => a.id_programa), ...(rMod.data ?? []).map(m => m.id_programa)]);
  const rProg = idsProgramas.length
    ? await sb.from('programa').select('id_programa, id_entidade, nome, codigo').in('id_programa', idsProgramas)
    : { data: [] };
  const modulos = rMod.data ?? [];
  const programas = rProg.data ?? [];

  // As entidades que pode abrir (o superadmin abre todas)
  let entidades = [];
  const ids = idsDasEntidades({ atribuicoes, membros, programas, modulos });
  if (superadmin || ids.length) {
    let q = sb.from('entidade').select('id_entidade, nome, slug, tipo').order('nome');
    if (!superadmin) q = q.in('id_entidade', ids);
    const rEnt = await q;
    if (rEnt.error) return { erro: rEnt.error.message };
    entidades = rEnt.data ?? [];
  }
  const entidade = escolherEntidade(entidades, slugPedido);

  // O tipo e os termos da entidade escolhida
  let tipo = null, linhas = [];
  if (entidade) {
    const [rTipo, rTermos] = await Promise.all([
      entidade.tipo
        ? sb.from('tipos_entidade').select('id_tipo, slug, nome, config').eq('slug', entidade.tipo).maybeSingle()
        : Promise.resolve({ data: null }),
      sb.from('terminologia').select(COLUNAS_TERMOS),
    ]);
    tipo = rTipo.data ?? null;
    linhas = rTermos.data ?? [];
  }

  return {
    utilizador: { id: user.id, email: user.email, nome: rPerfil.data?.nome || user.email || '' },
    superadmin, atribuicoes, membros, funcoes: rFuncoes.data ?? [], modulos, programas,
    entidades, entidade, tipo, linhas,
  };
}

export function PainelProvider({ children }) {
  const [dados, setDados] = useState({ aCarregar: true });
  const [verComo, setVerComo] = useState(null); // slug de uma função do tipo (só superadmin)
  const idioma = idiomaDoLocale(useLocale());
  const textoMenu = useTranslations('painel.menu');

  const aplicar = useCallback(r => {
    setDados(r);
    if (r.entidade) {
      try { window.localStorage.setItem(GUARDADA, r.entidade.slug); } catch { /* sem armazenamento: fica só nesta visita */ }
    }
  }, []);

  useEffect(() => {
    buscar(lerGuardada()).then(aplicar);
  }, [aplicar]);

  const mudarEntidade = useCallback(async slug => {
    setVerComo(null);
    aplicar(await buscar(slug));
  }, [aplicar]);

  const recarregar = useCallback(async () => {
    aplicar(await buscar(dados.entidade?.slug ?? lerGuardada()));
  }, [aplicar, dados.entidade]);

  const valor = useMemo(() => {
    if (dados.aCarregar || dados.semSessao || dados.erro) return { ...dados, mudarEntidade, recarregar };
    return { ...derivarPainel(dados, { verComo, idioma, textoMenu }), setVerComo, mudarEntidade, recarregar };
  }, [dados, verComo, idioma, textoMenu, mudarEntidade, recarregar]);

  return <PainelCtx.Provider value={valor}>{children}</PainelCtx.Provider>;
}

/**
 * Do que se leu da base de dados para o que o painel mostra: os termos e a
 * configuração do tipo, o papel da pessoa na entidade e os itens do menu.
 *   verComo:   o slug da função como o superadmin quer ver o menu
 *   idioma:    'pt' ou 'en'
 *   textoMenu: os textos de painel.menu nesse idioma
 */
export function derivarPainel(dados, { verComo = null, idioma = IDIOMA_PADRAO, textoMenu }) {
  const { entidade, tipo, linhas, funcoes, superadmin } = dados;
  // Uma função que só tenha nome em português aparece com esse nome
  const termos = { ...resolverTermos(linhas, entidade, IDIOMA_PADRAO), ...resolverTermos(linhas, entidade, idioma) };
  const config = normalizarConfig(tipo?.config);
  const funcoesDoTipo = tipo ? funcoes.filter(f => f.id_tipo === tipo.id_tipo).sort((a, b) => b.nivel - a.nivel) : [];
  const funcaoBase = funcoesDoTipo.find(f => f.e_base)?.slug ?? null;
  const comoFuncao = superadmin ? funcoesDoTipo.find(f => f.slug === verComo) ?? null : null;

  const papel = entidade
    ? papelNaEntidade({
        idEntidade: entidade.id_entidade, atribuicoes: dados.atribuicoes, funcoes,
        programas: dados.programas, modulos: dados.modulos, superadmin, verComo: comoFuncao,
      })
    : { permissoes: [], atribuicoes: [] };

  const itens = entidade ? itensDoMenu({ permissoes: papel.permissoes, config, termos, funcaoBase, texto: textoMenu }) : [];

  // O nome do tipo é o que se escreveu ao criá-lo, em português; em inglês, serve o termo da entidade
  const nomeDoTipo = idioma === IDIOMA_PADRAO && tipo ? tipo.nome : maiuscula(termos.entidade.singular);

  return {
    ...dados, idioma, termos, config, nomeDoTipo, funcoesDoTipo, funcaoBase, papel, itens,
    verComo: comoFuncao,
    tem: permissao => papel.permissoes.includes(permissao),
  };
}
