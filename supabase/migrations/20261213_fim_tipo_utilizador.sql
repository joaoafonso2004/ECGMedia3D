-- ════════════════════════════════════════════════════════════════════
-- Fim da transição do tipo_utilizador
--
-- As páginas antigas (/admin, /gestor, /utilizador) escreviam os cargos
-- na tabela tipo_utilizador, e um trigger copiava-os para as tabelas
-- novas (20261128_tipos_funcoes.sql, 7.10). O /painel substituiu essas
-- páginas e escreve só em atribuicoes, membros_entidade e
-- administradores_plataforma, por isso a transição acaba aqui:
--   • sai o espelho tipo_utilizador → atribuicoes;
--   • sai o caminho inverso (tirar uma atribuição apagava a linha antiga);
--   • atribuicoes deixa de depender da tabela antiga: apagar uma linha
--     de tipo_utilizador já não apaga a função de ninguém.
-- A tabela tipo_utilizador fica com os dados antigos, só para consulta.
-- A coluna atribuicoes.id_legado fica a dizer de que linha antiga veio
-- cada atribuição.
--
-- Correr depois de 20261128_tipos_funcoes.sql (voltar a correr essa
-- migração repõe o espelho). Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════

drop trigger if exists tipo_utilizador_espelho on public.tipo_utilizador;
drop function if exists public.espelhar_tipo_utilizador();

drop trigger if exists atribuicoes_removida on public.atribuicoes;
drop function if exists public.atribuicao_removida();

-- Só o espelho e a passagem dos dados a usavam
drop function if exists public.espelhar_cargo(bigint, uuid, text, bigint, bigint);

-- A chave estrangeira id_legado → tipo_utilizador (com on delete cascade)
do $$
declare r record;
begin
  for r in
    select c.conname
      from pg_constraint c
     where c.conrelid = 'public.atribuicoes'::regclass
       and c.contype = 'f'
       and c.confrelid = 'public.tipo_utilizador'::regclass
  loop
    execute format('alter table public.atribuicoes drop constraint %I', r.conname);
  end loop;
end $$;

comment on column public.atribuicoes.id_legado is
  'A linha de tipo_utilizador de onde veio esta atribuição (só histórico; a transição acabou em 20261213).';
