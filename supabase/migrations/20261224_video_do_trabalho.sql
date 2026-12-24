-- ════════════════════════════════════════════════════════════════════
-- O vídeo junta-se ao trabalho
--
-- Um trabalho pode ter um vídeo (feito no criador). O vídeo é uma linha
-- própria de media_items, ligada ao trabalho por id_trabalho:
--   • um vídeo por trabalho; apagar o trabalho apaga o vídeo;
--   • o autor e o módulo são sempre os do trabalho, e o vídeo não tem
--     título seu (por isso não aparece sozinho na pesquisa);
--   • só o autor do trabalho lhe junta ou troca o vídeo.
--
-- A aprovação:
--   • trabalho por enviar (pessoal ou rejeitado) → o vídeo espera com ele;
--   • ao enviar o trabalho, o vídeo vai no mesmo pedido: um só aviso, e a
--     decisão sobre o trabalho vale para os dois. Quem aprova também pode
--     rejeitar só o vídeo;
--   • trabalho já publicado → só o vídeo fica pendente, e o trabalho
--     continua público com a capa;
--   • trocar o vídeo volta a pedir aprovação;
--   • enquanto o pedido está à espera, o autor não junta nem troca o vídeo
--     (cancela primeiro), para não se aprovar uma coisa diferente da vista;
--   • quem aprova no módulo publica o seu vídeo logo.
-- Um vídeo nunca fica público com o trabalho por publicar.
--
-- Precisa das migrações 20261215_capas_estudio.sql e 20261216_perspetiva_generica.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'media_items' and column_name = 'estudio') then
    raise exception 'Corre primeiro a migração 20261215_capas_estudio.sql.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'notificacoes' and column_name = 'dados') then
    raise exception 'Corre primeiro as migrações 20261214_avisos_traduzidos.sql e 20261216_perspetiva_generica.sql.';
  end if;
end $$;


-- ─── 1. Colunas ─────────────────────────────────────────────────────

alter table public.media_items add column if not exists id_trabalho bigint
  references public.media_items (id_media_items) on delete cascade;
alter table public.media_items add column if not exists url_pequeno text;

comment on column public.media_items.id_trabalho is
  'O trabalho a que este vídeo pertence. Nulo em tudo o que não é o vídeo de um trabalho.';
comment on column public.media_items.url_pequeno is
  'A versão pequena do vídeo de um trabalho, para o cartão a tocar ao passar o rato.';

create unique index if not exists media_items_um_video_por_trabalho on public.media_items (id_trabalho);

alter table public.media_items drop constraint if exists media_items_video_do_trabalho;
alter table public.media_items add constraint media_items_video_do_trabalho check (
  case when id_trabalho is null then url_pequeno is null
       else id_trabalho <> id_media_items
            and url is not null
            and status is not null
            and coalesce(tipo in ('video_gerado', 'video_externo'), false)
  end);


-- ─── 2. O vídeo segue as regras do trabalho ────────────────────────
-- Corre antes das outras regras (os triggers "before" correm por ordem
-- alfabética): acerta o estado, e proteger_media confirma a permissão.

create or replace function public.acertar_video_do_trabalho()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  t             media_items%rowtype;
  v_novo        boolean := tg_op = 'INSERT';
  v_ficheiro    boolean;
  v_sem_limites boolean;
  v_aprova      boolean;
begin
  -- As alterações feitas pela própria base de dados (video_acompanha_trabalho)
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if not v_novo and new.id_trabalho is distinct from old.id_trabalho then
    raise exception 'Um vídeo não muda de trabalho.' using errcode = '42501';
  end if;
  if new.id_trabalho is null then
    return new;
  end if;

  -- "for share": o trabalho não muda de estado enquanto se decide o do vídeo
  select * into t from media_items where id_media_items = new.id_trabalho for share;

  -- SQL Editor e service_role (auth.uid() nulo) e superadmin
  v_sem_limites := auth.uid() is null or public.e_superadmin();

  if t.id_media_items is null or t.id_trabalho is not null or (v_novo and t.status is null)
     or (v_novo and not v_sem_limites and t.id_autor is distinct from auth.uid()) then
    raise exception 'Só podes juntar um vídeo a um trabalho teu.' using errcode = '42501';
  end if;

  v_ficheiro := v_novo or (new.url, new.url_pequeno) is distinct from (old.url, old.url_pequeno);
  if v_ficheiro and not v_sem_limites and t.id_autor is distinct from auth.uid() then
    raise exception 'Só o autor do trabalho pode trocar o vídeo.' using errcode = '42501';
  end if;

  -- O que vem sempre do trabalho
  new.id_autor    := t.id_autor;
  new.id_modulo   := t.id_modulo;
  new.id_programa := t.id_programa;
  new.id_entidade := t.id_entidade;
  new.id_projetos := null;
  new.titulo      := null;
  new.descricao   := null;
  new.capa_url    := null;
  new.estudio     := null;

  v_aprova := v_sem_limites or public.tem_permissao('aprovar_trabalhos', t.id_modulo);

  if coalesce(t.status, 'aprovado') = 'aprovado' then
    if v_ficheiro then
      if not v_novo and old.status = 'pendente' and not v_aprova then
        raise exception 'O vídeo está à espera de aprovação: para o trocares, cancela primeiro o pedido.'
          using errcode = '42501';
      end if;
      new.status := case when v_aprova then 'aprovado' else 'pendente' end;
    end if;

  elsif t.status = 'pendente' then
    if v_ficheiro then
      if not v_aprova then
        raise exception 'O trabalho está à espera de aprovação: para mudares o vídeo, cancela primeiro o pedido.'
          using errcode = '42501';
      end if;
      new.status := 'pendente';
    elsif new.status is distinct from old.status and new.status in ('pendente', 'aprovado') then
      raise exception 'O vídeo é enviado e aprovado com o trabalho.' using errcode = '42501';
    end if;

  else -- pessoal ou rejeitado
    if v_ficheiro then
      new.status := 'pessoal';
    elsif new.status is distinct from old.status and new.status is distinct from 'pessoal' then
      raise exception 'O vídeo é enviado e aprovado com o trabalho.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.acertar_video_do_trabalho() from public, anon, authenticated;

drop trigger if exists media_items_acertar_video on public.media_items;
create trigger media_items_acertar_video
  before insert or update on public.media_items
  for each row execute function public.acertar_video_do_trabalho();


-- ─── 3. Quando o trabalho muda, o vídeo acompanha ──────────────────

create or replace function public.video_acompanha_trabalho()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update media_items v
     set id_autor    = new.id_autor,
         id_modulo   = new.id_modulo,
         id_programa = new.id_programa,
         id_entidade = new.id_entidade,
         status = case
           when new.status is not distinct from old.status then v.status
           -- Enviado: vai no mesmo pedido (um vídeo rejeitado só volta depois de refeito)
           when new.status = 'pendente' and v.status in ('pessoal', 'aprovado') then 'pendente'
           -- Aprovado: só o que estava no pedido
           when new.status = 'aprovado' and old.status = 'pendente' and v.status = 'pendente' then 'aprovado'
           -- Publicado sem pedido, por quem aprova e é o autor
           when new.status = 'aprovado' and old.status in ('pessoal', 'rejeitado') and v.status = 'pessoal'
                and (auth.uid() is null or new.id_autor = auth.uid()) then 'aprovado'
           -- Retirado, cancelado ou rejeitado: volta a esperar com o trabalho
           when new.status in ('pessoal', 'rejeitado') and v.status in ('pendente', 'aprovado') then 'pessoal'
           else v.status
         end
   where v.id_trabalho = new.id_media_items;
  return null;
end;
$$;

revoke execute on function public.video_acompanha_trabalho() from public, anon, authenticated;

drop trigger if exists media_items_video_acompanha on public.media_items;
create trigger media_items_video_acompanha
  after update on public.media_items
  for each row
  when (new.id_trabalho is null
        and (new.status, new.id_autor, new.id_modulo, new.id_programa, new.id_entidade)
            is distinct from (old.status, old.id_autor, old.id_modulo, old.id_programa, old.id_entidade))
  execute function public.video_acompanha_trabalho();


-- ─── 4. A regra dos trabalhos em decisão ───────────────────────────
-- Igual à de 20261215_capas_estudio.sql; o vídeo de um trabalho tem as suas (acima).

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

  if old.id_trabalho is not null then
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


-- ─── 5. Os avisos ──────────────────────────────────────────────────
-- Igual à de 20261216_perspetiva_generica.sql, com duas diferenças:
--   • o aviso sobre um vídeo leva o título do trabalho, e "video": true nos dados;
--   • o vídeo que só acompanha o trabalho não gera avisos (já há o do trabalho).

create or replace function public.notificar_estado_media()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_video    boolean := new.id_trabalho is not null;
  v_trabalho text := nullif(trim(new.titulo), '');
  v_nome     text;
  v_inicio   text;
  v_autor    text;
  v_modulo   text;
  v_dados    jsonb;
  v_avisados integer;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  if v_video then
    select nullif(trim(titulo), '') into v_trabalho from media_items where id_media_items = new.id_trabalho;
  end if;
  v_nome   := '"' || coalesce(v_trabalho, 'Sem título') || '"';
  v_inicio := case when v_video then 'O vídeo de ' else '' end || v_nome;
  v_nome   := case when v_video then 'o vídeo de ' else '' end || v_nome;

  select nome into v_autor  from utilizadores where id_utilizadores = new.id_autor;
  select nome into v_modulo from modulo       where id_modulo       = new.id_modulo;
  v_dados := jsonb_strip_nulls(jsonb_build_object('trabalho', v_trabalho, 'modulo', v_modulo));
  if v_video then
    v_dados := v_dados || '{"video": true}'::jsonb;
  end if;

  if new.status = 'pendente' then
    if v_video and pg_trigger_depth() > 1 then
      return new;
    end if;
    v_dados := v_dados || jsonb_strip_nulls(jsonb_build_object('autor', v_autor));

    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
    select q, 'submissao_pendente', 'Novo pedido de aprovação',
           coalesce(v_autor, 'Alguém') || ' submeteu ' || v_nome
             || coalesce(' em ' || v_modulo, '') || '.',
           '/painel/aprovacoes', new.id_media_items, v_dados
      from public.quem_aprova(new.id_modulo) q
     where q is distinct from new.id_autor;

    get diagnostics v_avisados = row_count;

    if v_avisados = 0 then
      insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
      select a.id_utilizador, 'submissao_pendente', 'Pedido de aprovação sem gestor',
             coalesce(v_autor, 'Alguém') || ' submeteu ' || v_nome
               || coalesce(' em ' || v_modulo, '')
               || ', mas ainda ninguém aprova trabalhos neste módulo.',
             '/painel/aprovacoes', new.id_media_items, v_dados || '{"sem_gestor": true}'::jsonb
        from administradores_plataforma a;
    end if;

    return new;
  end if;

  if tg_op <> 'UPDATE' then
    return new;
  end if;

  if old.status = 'pendente' then
    update notificacoes
       set lida = true
     where id_media_items = new.id_media_items
       and tipo = 'submissao_pendente'
       and lida = false;
  end if;

  if v_video and pg_trigger_depth() > 1 then
    return new;
  end if;

  -- Sem autor, ou foi o próprio autor que mudou o estado: não há a quem avisar
  if new.id_autor is null or new.id_autor = auth.uid() then
    return new;
  end if;

  if old.status = 'pendente' and new.status = 'aprovado' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
    values (new.id_autor, 'conteudo_aprovado', 'Conteúdo aprovado',
            v_inicio || ' foi aprovado' || coalesce(' em ' || v_modulo, '')
              || ' e já está visível na galeria.',
            '/painel/trabalhos', new.id_media_items, v_dados);

  elsif old.status = 'pendente' and new.status = 'rejeitado' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
    values (new.id_autor, 'conteudo_rejeitado', 'Conteúdo não aprovado',
            v_inicio || ' não foi aprovado' || coalesce(' em ' || v_modulo, '')
              || coalesce('. Motivo: ' || rtrim(new.motivo_rejeicao, '. '), '')
              || case when v_video then '. Podes refazer o vídeo e voltar a submeter.'
                      else '. Podes rever o trabalho e voltar a submeter.' end,
            '/painel/trabalhos', new.id_media_items,
            v_dados || jsonb_strip_nulls(jsonb_build_object('motivo', rtrim(new.motivo_rejeicao, '. '))));

  elsif old.status = 'aprovado' and new.status = 'pessoal' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
    values (new.id_autor, 'conteudo_removido', 'Conteúdo removido da galeria',
            v_inicio || ' foi removido da galeria'
              || coalesce(' de ' || v_modulo, '') || ' e voltou à tua biblioteca.',
            '/painel/trabalhos', new.id_media_items, v_dados);
  end if;

  return new;
end;
$$;

revoke execute on function public.notificar_estado_media() from public, anon, authenticated;

-- O trigger só corria quando o pedido escrevia o estado ("update of status").
-- Ao trocar o ficheiro de um vídeo é a base de dados que o muda, e quem aprova
-- também tem de ser avisado. Sem mudança de estado, a função não faz nada.
drop trigger if exists media_items_notificar_estado on public.media_items;
create trigger media_items_notificar_estado
  after insert or update on public.media_items
  for each row execute function public.notificar_estado_media();
