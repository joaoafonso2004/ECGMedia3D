-- ════════════════════════════════════════════════════════════════════
-- Os meus trabalhos: o autor não muda um trabalho pendente nem aprovado
--
-- Na maquete B02, um trabalho pendente não se edita (está à espera da
-- decisão) e um aprovado só se retira. Até aqui, a base de dados deixava
-- o autor trocar o título ou o ficheiro de um trabalho já aprovado, que
-- continuava público sem ninguém ter visto a versão nova.
--
-- Agora, para mudar o título, o ficheiro ou o tipo de um trabalho
-- pendente ou aprovado, o autor tem de o retirar primeiro (volta a
-- pessoal) e, depois, enviá-lo outra vez. Quem aprova no módulo e quem
-- gere o conteúdo continuam a poder corrigi-lo.
--
-- Precisa da migração 20261128_tipos_funcoes.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════

create or replace function public.bloquear_trabalho_em_decisao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- SQL Editor, service_role, superadmin e alterações feitas pela própria base de dados
  if auth.uid() is null or pg_trigger_depth() > 1 or public.e_superadmin() then
    return new;
  end if;

  if old.status is null or old.status not in ('pendente', 'aprovado') then
    return new;
  end if;

  if (new.titulo, new.url, new.tipo) is not distinct from (old.titulo, old.url, old.tipo) then
    return new;
  end if;

  if public.pode_gerir_media(old.id_media_items, old.id_modulo, old.id_programa, old.id_entidade, old.id_projetos)
     or (old.id_modulo is not null and public.tem_permissao('aprovar_trabalhos', old.id_modulo)) then
    return new;
  end if;

  raise exception 'Este trabalho está pendente ou aprovado: para o mudares, retira-o primeiro.'
    using errcode = '42501';
end;
$$;

revoke execute on function public.bloquear_trabalho_em_decisao() from public, anon, authenticated;

drop trigger if exists media_items_bloquear_em_decisao on public.media_items;
create trigger media_items_bloquear_em_decisao
  before update on public.media_items
  for each row execute function public.bloquear_trabalho_em_decisao();
