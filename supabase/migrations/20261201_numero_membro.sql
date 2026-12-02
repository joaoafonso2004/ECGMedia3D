-- ════════════════════════════════════════════════════════════════════
-- Perfil: o número do membro (número de aluno, mecanográfico…)
--
-- O número da pessoa em cada entidade fica em membros_entidade.identificador.
-- A própria pessoa escreve-o no Perfil quando ainda não o tem. Depois de
-- registado, só quem gere os membros da entidade o muda. Assim, ninguém
-- troca o seu número por outro (por exemplo, o de um colega que ainda não
-- o pôs) nas aprovações e nas listas de membros.
--
-- A pessoa também não passa a sua ligação para outra entidade nem para
-- outra pessoa.
--
-- Precisa da migração 20261128_tipos_funcoes.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════

create or replace function public.proteger_numero_membro()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- SQL Editor, service_role, alterações feitas pela própria base de dados,
  -- superadmin e quem gere os membros desta entidade
  if auth.uid() is null or pg_trigger_depth() > 1
     or public.tem_permissao('gerir_membros', null, null, old.id_entidade) then
    return new;
  end if;

  if new.id_utilizador is distinct from old.id_utilizador
     or new.id_entidade is distinct from old.id_entidade then
    raise exception 'Não podes passar a tua ligação para outra entidade.'
      using errcode = '42501';
  end if;

  if old.identificador is not null and new.identificador is distinct from old.identificador then
    raise exception 'O teu número já está registado: para o mudares, fala com quem gere os membros.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function public.proteger_numero_membro() from public, anon, authenticated;

drop trigger if exists membros_entidade_proteger_numero on public.membros_entidade;
create trigger membros_entidade_proteger_numero
  before update on public.membros_entidade
  for each row execute function public.proteger_numero_membro();
