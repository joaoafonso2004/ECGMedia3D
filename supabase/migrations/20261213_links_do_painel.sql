-- ════════════════════════════════════════════════════════════════════
-- Notificações: os links passam para o painel único (/painel)
--
-- As páginas antigas (/gestor/aprovacoes e /utilizador/biblioteca) já
-- saíram e só redirecionam. As notificações novas passam a apontar
-- logo para as páginas do painel, e as que já estão guardadas também:
--
--   pedido de aprovação         → /painel/aprovacoes
--   aprovado, rejeitado, retirado → /painel/trabalhos (os trabalhos de quem submeteu)
--
-- A função é igual à da migração 20261129_motivo_rejeicao.sql; só mudam os links.
--
-- Precisa da migração 20261129_motivo_rejeicao.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════


-- ─── 1. As notificações novas ──────────────────────────────────────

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
           '/painel/aprovacoes', new.id_media_items
      from public.quem_aprova(new.id_modulo) q
     where q is distinct from new.id_autor;

    get diagnostics v_avisados = row_count;

    if v_avisados = 0 then
      insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items)
      select a.id_utilizador, 'submissao_pendente', 'Pedido de aprovação sem gestor',
             coalesce(v_autor, 'Um aluno') || ' submeteu "' || v_titulo || '"'
               || coalesce(' em ' || v_modulo, '')
               || ', mas ainda ninguém aprova trabalhos neste módulo.',
             '/painel/aprovacoes', new.id_media_items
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
            '/painel/trabalhos', new.id_media_items);

  elsif old.status = 'pendente' and new.status = 'rejeitado' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items)
    values (new.id_autor, 'conteudo_rejeitado', 'Conteúdo não aprovado',
            '"' || v_titulo || '" não foi aprovado' || coalesce(' em ' || v_modulo, '')
              || coalesce('. Motivo: ' || rtrim(new.motivo_rejeicao, '. '), '')
              || '. Podes rever o trabalho e voltar a submeter.',
            '/painel/trabalhos', new.id_media_items);

  elsif old.status = 'aprovado' and new.status = 'pessoal' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items)
    values (new.id_autor, 'conteudo_removido', 'Conteúdo removido da galeria',
            '"' || v_titulo || '" foi removido da galeria'
              || coalesce(' de ' || v_modulo, '') || ' e voltou à tua biblioteca.',
            '/painel/trabalhos', new.id_media_items);
  end if;

  return new;
end;
$$;

revoke execute on function public.notificar_estado_media() from public, anon, authenticated;


-- ─── 2. As notificações já guardadas ───────────────────────────────

update public.notificacoes set link = '/painel/aprovacoes' where link = '/gestor/aprovacoes';
update public.notificacoes set link = '/painel/trabalhos'  where link = '/utilizador/biblioteca';
