-- Capas dos modelos 3D: ao submeter um modelo, escolhe-se o estúdio onde ele aparece
-- (claro, vidro escuro, betão e luz, cor, foco ou sai do post) e a capa é tirada no browser. A imagem vai para o
-- bucket "ficheiros", como o próprio modelo.
--   capa_url: o endereço da imagem da capa (JPEG)
--   estudio:  o estúdio escolhido (para refazer a capa, ou rodar o modelo no mesmo palco)

alter table public.media_items add column if not exists capa_url text;
alter table public.media_items add column if not exists estudio text;

alter table public.media_items drop constraint if exists media_items_estudio_valido;
alter table public.media_items add constraint media_items_estudio_valido
  check (estudio is null or estudio in ('claro', 'betao', 'escuro', 'cor', 'foco', 'post'));

-- ─── A capa e o estúdio entram na regra de 20261206_armazenamento.sql ─
-- Um trabalho pendente ou aprovado só muda depois de retirado (salvo quem o gere ou aprova).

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

  if (new.titulo, new.url, new.tipo, new.descricao, new.capa_url, new.estudio)
     is not distinct from (old.titulo, old.url, old.tipo, old.descricao, old.capa_url, old.estudio) then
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
