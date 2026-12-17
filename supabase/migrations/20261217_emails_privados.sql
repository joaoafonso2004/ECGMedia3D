-- ════════════════════════════════════════════════════════════════════
-- Emails privados e procura exata de contas
--
-- Até aqui:
--   • qualquer pessoa com sessão iniciada lia o email de todas as outras
--     (a regra de leitura de `utilizadores` deixa ver todas as linhas, e o
--     registo é aberto);
--   • cada pessoa podia escrever o que quisesse na coluna `email` da sua
--     linha, e a página Membros (/api/membros) procurava a conta por essa
--     coluna, com ilike (o % e o _ contavam como curingas). Quem pusesse na
--     sua linha o email de outra pessoa podia ficar com a função que era
--     para ela.
--
-- Passa a ser assim:
--   1. A coluna `email` copia sempre o email da conta (auth.users): ninguém
--      a muda à mão. Os valores que já estão na tabela são acertados.
--   2. Quem tem sessão iniciada deixa de ler a coluna `email`. O email só
--      se lê com emails_dos_membros(): o próprio, o administrador da
--      plataforma e quem gere membros na entidade da pessoa (a mesma regra
--      que já decide quem vê a lista de membros).
--   3. A conta de um email procura-se em auth.users, por igualdade exata
--      (sem distinguir maiúsculas), com conta_pelo_email(). Só o servidor a
--      pode usar (chave de serviço), para não se poder descobrir que emails
--      têm conta.
--
-- Nota: a leitura de `utilizadores` passa a ser coluna a coluna. Uma
-- coluna nova que se junte mais tarde só se lê depois de a dar a ler
-- (grant select (coluna) ... to authenticated).
--
-- Precisa da migração 20261128_tipos_funcoes.sql (membros_entidade e
-- tem_permissao_dentro). Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════

-- ─── 1. O email vem sempre da conta ────────────────────────────────

create or replace function public.email_da_conta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  select a.email into v_email from auth.users a where a.id = new.id_utilizadores;
  if found then
    new.email := v_email;
  elsif tg_op = 'UPDATE' then
    new.email := old.email;
  end if;
  return new;
end;
$$;

revoke execute on function public.email_da_conta() from public, anon, authenticated;

drop trigger if exists utilizadores_email_da_conta on public.utilizadores;
create trigger utilizadores_email_da_conta
  before insert or update on public.utilizadores
  for each row execute function public.email_da_conta();

-- Acertar os que já estão diferentes da conta
update public.utilizadores u
   set email = a.email
  from auth.users a
 where a.id = u.id_utilizadores
   and u.email is distinct from a.email;

-- ─── 2. Ler a tabela sem a coluna do email ─────────────────────────

revoke select on public.utilizadores from authenticated;

do $$
declare
  colunas text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into colunas
    from information_schema.columns
   where table_schema = 'public' and table_name = 'utilizadores' and column_name <> 'email';
  execute format('grant select (%s) on public.utilizadores to authenticated', colunas);
end $$;

-- O email de cada pessoa da lista que quem pede pode ver
create or replace function public.emails_dos_membros(p_ids uuid[])
returns table (id_utilizadores uuid, email text)
language sql
stable
security definer
set search_path = public
as $$
  select u.id_utilizadores, u.email
    from utilizadores u
   where u.id_utilizadores = any (p_ids)
     and (u.id_utilizadores = auth.uid()
          or public.e_superadmin()
          or exists (select 1 from membros_entidade me
                      where me.id_utilizador = u.id_utilizadores
                        and public.tem_permissao_dentro('gerir_membros', null, null, me.id_entidade)));
$$;

revoke execute on function public.emails_dos_membros(uuid[]) from public, anon;
grant execute on function public.emails_dos_membros(uuid[]) to authenticated;

-- ─── 3. A conta de um email (só para o servidor) ───────────────────

create or replace function public.conta_pelo_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select a.id from auth.users a
   where lower(a.email) = lower(trim(p_email))
   limit 1;
$$;

revoke execute on function public.conta_pelo_email(text) from public, anon, authenticated;
grant execute on function public.conta_pelo_email(text) to service_role;
