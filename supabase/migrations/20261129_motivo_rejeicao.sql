-- ════════════════════════════════════════════════════════════════════
-- Aprovações: motivo da rejeição, quem decidiu e quando
--
-- Na página Aprovações do painel (maquete B05), rejeitar pede um motivo
-- (obrigatório), que segue para quem submeteu na notificação. Cada
-- decisão (aprovar ou rejeitar) fica com a data e com quem a tomou.
--
--   media_items.motivo_rejeicao  → só existe enquanto o trabalho está rejeitado
--   media_items.decidido_em / decidido_por → a última decisão (aprovado ou rejeitado)
--
-- Estes três campos são escritos pela própria base de dados (trigger
-- registar_decisao): ninguém os muda sem mudar o estado do trabalho.
--
-- Precisa da migração 20261128_tipos_funcoes.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════


-- ─── 1. Colunas ─────────────────────────────────────────────────────

alter table public.media_items add column if not exists motivo_rejeicao text;
alter table public.media_items add column if not exists decidido_em timestamptz;
alter table public.media_items add column if not exists decidido_por uuid
  references public.utilizadores (id_utilizadores) on delete set null;

alter table public.media_items drop constraint if exists media_items_motivo_tamanho;
alter table public.media_items add constraint media_items_motivo_tamanho
  check (motivo_rejeicao is null or length(motivo_rejeicao) <= 500);

comment on column public.media_items.motivo_rejeicao is
  'Porque não foi aprovado (obrigatório ao rejeitar). Vai na notificação a quem submeteu.';


-- ─── 2. A decisão regista-se sozinha ───────────────────────────────

create or replace function public.registar_decisao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.motivo_rejeicao := null;
    new.decidido_em := null;
    new.decidido_por := null;
    return new;
  end if;

  -- Sem mudança de estado, estes campos ficam como estavam
  if new.status is not distinct from old.status then
    new.motivo_rejeicao := old.motivo_rejeicao;
    new.decidido_em := old.decidido_em;
    new.decidido_por := old.decidido_por;
    return new;
  end if;

  if new.status = 'rejeitado' then
    new.motivo_rejeicao := nullif(btrim(coalesce(new.motivo_rejeicao, '')), '');
    if new.motivo_rejeicao is null then
      raise exception 'Escreve o motivo da rejeição: é enviado a quem submeteu.' using errcode = '23514';
    end if;
  else
    new.motivo_rejeicao := null;
  end if;

  if new.status in ('aprovado', 'rejeitado') then
    new.decidido_em := now();
    new.decidido_por := auth.uid();
  else
    new.decidido_em := null;
    new.decidido_por := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.registar_decisao() from public, anon, authenticated;

drop trigger if exists media_items_registar_decisao on public.media_items;
create trigger media_items_registar_decisao
  before insert or update on public.media_items
  for each row execute function public.registar_decisao();


-- ─── 3. A notificação da rejeição leva o motivo ────────────────────
-- (igual à da migração 20261128, com o motivo na mensagem)

create or replace function public.notificar_estado_media()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_titulo   text := coalesce(nullif(trim(new.titulo), ''), 'Sem título');
  v_autor    text;
  v_modulo   text;
  v_avisados integer;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  select nome into v_autor  from utilizadores where id_utilizadores = new.id_autor;
  select nome into v_modulo from modulo       where id_modulo       = new.id_modulo;

  if new.status = 'pendente' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items)
    select q, 'submissao_pendente', 'Novo pedido de aprovação',
           coalesce(v_autor, 'Um aluno') || ' submeteu "' || v_titulo || '"'
             || coalesce(' em ' || v_modulo, '') || '.',
           '/gestor/aprovacoes', new.id_media_items
      from public.quem_aprova(new.id_modulo) q
     where q is distinct from new.id_autor;

    get diagnostics v_avisados = row_count;

    if v_avisados = 0 then
      insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items)
      select a.id_utilizador, 'submissao_pendente', 'Pedido de aprovação sem gestor',
             coalesce(v_autor, 'Um aluno') || ' submeteu "' || v_titulo || '"'
               || coalesce(' em ' || v_modulo, '')
               || ', mas ainda ninguém aprova trabalhos neste módulo.',
             '/gestor/aprovacoes', new.id_media_items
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

  -- Sem autor, ou foi o próprio autor que mudou o estado: não há a quem avisar
  if new.id_autor is null or new.id_autor = auth.uid() then
    return new;
  end if;

  if old.status = 'pendente' and new.status = 'aprovado' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items)
    values (new.id_autor, 'conteudo_aprovado', 'Conteúdo aprovado',
            '"' || v_titulo || '" foi aprovado' || coalesce(' em ' || v_modulo, '')
              || ' e já está visível na galeria.',
            '/utilizador/biblioteca', new.id_media_items);

  elsif old.status = 'pendente' and new.status = 'rejeitado' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items)
    values (new.id_autor, 'conteudo_rejeitado', 'Conteúdo não aprovado',
            '"' || v_titulo || '" não foi aprovado' || coalesce(' em ' || v_modulo, '')
              || coalesce('. Motivo: ' || rtrim(new.motivo_rejeicao, '. '), '')
              || '. Podes rever o trabalho e voltar a submeter.',
            '/utilizador/biblioteca', new.id_media_items);

  elsif old.status = 'aprovado' and new.status = 'pessoal' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items)
    values (new.id_autor, 'conteudo_removido', 'Conteúdo removido da galeria',
            '"' || v_titulo || '" foi removido da galeria'
              || coalesce(' de ' || v_modulo, '') || ' e voltou à tua biblioteca.',
            '/utilizador/biblioteca', new.id_media_items);
  end if;

  return new;
end;
$$;


revoke execute on function public.notificar_estado_media() from public, anon, authenticated;
