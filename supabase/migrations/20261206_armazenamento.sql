-- ════════════════════════════════════════════════════════════════════
-- Armazenamento dos ficheiros (Supabase Storage) e descrição dos trabalhos
--
-- Até aqui, os ficheiros iam para o R2 da Cloudflare, que nunca foi
-- configurado, por isso nenhum envio funcionava. Passam para o Supabase
-- Storage, no bucket "ficheiros":
--   • é público para ler (os modelos, imagens e vídeos aparecem no site);
--   • cada ficheiro tem no máximo 50 MB e só se aceitam os formatos do
--     formulário (GLB, PNG, JPG, GIF, MP4, WEBM e MOV);
--   • cada pessoa só envia para a sua pasta (<id da pessoa>/<ficheiro>),
--     e só vê e apaga, diretamente, o que está na sua pasta;
--   • não há regra de alterar: um ficheiro enviado não se substitui,
--     envia-se outro.
-- Apagar o ficheiro de outra pessoa (por exemplo, quem gere o módulo a
-- apagar um trabalho) passa pelo servidor, com a regra de lib/ficheiros.js.
--
-- Também acrescenta a descrição de cada trabalho (maquete B03), que segue
-- a regra do título: num trabalho pendente ou aprovado, o autor não a muda.
--
-- Precisa da migração 20261129_trabalhos_autor.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════

-- ─── 1. O bucket ────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ficheiros', 'ficheiros', true, 52428800,
  array['model/gltf-binary', 'image/png', 'image/jpeg', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ─── 2. Quem envia, vê e apaga ─────────────────────────────────────

drop policy if exists "ficheiros_enviar_para_a_sua_pasta" on storage.objects;
create policy "ficheiros_enviar_para_a_sua_pasta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'ficheiros' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "ficheiros_ver_a_sua_pasta" on storage.objects;
create policy "ficheiros_ver_a_sua_pasta" on storage.objects
  for select to authenticated
  using (bucket_id = 'ficheiros' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "ficheiros_apagar_da_sua_pasta" on storage.objects;
create policy "ficheiros_apagar_da_sua_pasta" on storage.objects
  for delete to authenticated
  using (bucket_id = 'ficheiros' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ─── 3. Descrição do trabalho ──────────────────────────────────────

alter table public.media_items add column if not exists descricao text;
alter table public.media_items drop constraint if exists media_items_descricao_tamanho;
alter table public.media_items add constraint media_items_descricao_tamanho
  check (descricao is null or char_length(descricao) <= 1000);

-- ─── 4. A descrição entra na regra de 20261129_trabalhos_autor.sql ──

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

  if (new.titulo, new.url, new.tipo, new.descricao) is not distinct from (old.titulo, old.url, old.tipo, old.descricao) then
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
