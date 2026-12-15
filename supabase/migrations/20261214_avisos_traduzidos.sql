-- ════════════════════════════════════════════════════════════════════
-- Notificações: os dados de cada uma, para o texto aparecer no idioma
-- escolhido no site (português ou inglês)
--
-- Até aqui, a notificação só guardava o texto já escrito em português.
-- Passa a guardar também os dados de que fala, na coluna "dados":
--
--   { "autor": "Ana Martins", "trabalho": "Robô", "modulo": "Modelação 3D",
--     "motivo": "Falta a textura", "sem_gestor": true }
--
-- (só os que existirem). O site escreve a frase com eles. O título e a
-- mensagem em português continuam a ser guardados: o site usa-os quando
-- não há dados. As notificações que já existem também ficam com dados,
-- tirados do texto; uma que não siga o modelo fica como está.
--
-- A função é igual à da migração 20261213_links_do_painel.sql; só guarda
-- mais a coluna "dados".
--
-- Precisa da migração 20261213_links_do_painel.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════


-- ─── 1. A coluna ───────────────────────────────────────────────────
-- O browser continua a só poder mudar o campo "lida" (20261108).

alter table public.notificacoes add column if not exists dados jsonb;

comment on column public.notificacoes.dados is
  'De que fala a notificação (autor, trabalho, modulo, motivo, sem_gestor), para o site a escrever no idioma escolhido.';


-- ─── 2. As notificações novas ──────────────────────────────────────

create or replace function public.notificar_estado_media()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trabalho text := nullif(trim(new.titulo), '');
  v_titulo   text := coalesce(v_trabalho, 'Sem título');
  v_autor    text;
  v_modulo   text;
  v_dados    jsonb;
  v_avisados integer;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  select nome into v_autor  from utilizadores where id_utilizadores = new.id_autor;
  select nome into v_modulo from modulo       where id_modulo       = new.id_modulo;
  v_dados := jsonb_strip_nulls(jsonb_build_object('trabalho', v_trabalho, 'modulo', v_modulo));

  if new.status = 'pendente' then
    v_dados := v_dados || jsonb_strip_nulls(jsonb_build_object('autor', v_autor));

    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
    select q, 'submissao_pendente', 'Novo pedido de aprovação',
           coalesce(v_autor, 'Um aluno') || ' submeteu "' || v_titulo || '"'
             || coalesce(' em ' || v_modulo, '') || '.',
           '/painel/aprovacoes', new.id_media_items, v_dados
      from public.quem_aprova(new.id_modulo) q
     where q is distinct from new.id_autor;

    get diagnostics v_avisados = row_count;

    if v_avisados = 0 then
      insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
      select a.id_utilizador, 'submissao_pendente', 'Pedido de aprovação sem gestor',
             coalesce(v_autor, 'Um aluno') || ' submeteu "' || v_titulo || '"'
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

  -- Sem autor, ou foi o próprio autor que mudou o estado: não há a quem avisar
  if new.id_autor is null or new.id_autor = auth.uid() then
    return new;
  end if;

  if old.status = 'pendente' and new.status = 'aprovado' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
    values (new.id_autor, 'conteudo_aprovado', 'Conteúdo aprovado',
            '"' || v_titulo || '" foi aprovado' || coalesce(' em ' || v_modulo, '')
              || ' e já está visível na galeria.',
            '/painel/trabalhos', new.id_media_items, v_dados);

  elsif old.status = 'pendente' and new.status = 'rejeitado' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
    values (new.id_autor, 'conteudo_rejeitado', 'Conteúdo não aprovado',
            '"' || v_titulo || '" não foi aprovado' || coalesce(' em ' || v_modulo, '')
              || coalesce('. Motivo: ' || rtrim(new.motivo_rejeicao, '. '), '')
              || '. Podes rever o trabalho e voltar a submeter.',
            '/painel/trabalhos', new.id_media_items,
            v_dados || jsonb_strip_nulls(jsonb_build_object('motivo', rtrim(new.motivo_rejeicao, '. '))));

  elsif old.status = 'aprovado' and new.status = 'pessoal' then
    insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
    values (new.id_autor, 'conteudo_removido', 'Conteúdo removido da galeria',
            '"' || v_titulo || '" foi removido da galeria'
              || coalesce(' de ' || v_modulo, '') || ' e voltou à tua biblioteca.',
            '/painel/trabalhos', new.id_media_items, v_dados);
  end if;

  return new;
end;
$$;

revoke execute on function public.notificar_estado_media() from public, anon, authenticated;


-- ─── 3. As notificações já guardadas ───────────────────────────────
-- Os dados saem do texto (e não do trabalho, que pode ter mudado de nome
-- ou de módulo desde então). "Um aluno" e "Sem título" eram o que se
-- escrevia quando não havia nome ou título.
-- O "??" no módulo faz com que ele fique o mais curto possível: sem isso,
-- apanhava também o que vem a seguir (o motivo, ou "mas ainda ninguém…").

update public.notificacoes n
   set dados = jsonb_strip_nulls(jsonb_build_object(
         'autor',      nullif(p[1], 'Um aluno'),
         'trabalho',   nullif(p[2], 'Sem título'),
         'modulo',     p[3],
         'sem_gestor', case when p[4] is not null then true end))
  from (select id_notificacao,
               regexp_match(mensagem, '^(.*?) submeteu "(.*)"(?: em (.*?))??(, mas (?:ainda ninguém aprova trabalhos neste módulo|a disciplina não tem gestor atribuído))?\.$') as p
          from public.notificacoes
         where tipo = 'submissao_pendente' and dados is null) t
 where t.id_notificacao = n.id_notificacao and p is not null;

update public.notificacoes n
   set dados = jsonb_strip_nulls(jsonb_build_object(
         'trabalho', nullif(p[1], 'Sem título'),
         'modulo',   p[2],
         'motivo',   nullif(p[3], '')))
  from (select id_notificacao,
               regexp_match(mensagem, case tipo
                 when 'conteudo_aprovado'  then '^"(.*)" foi aprovado(?: em (.*))?() e já está visível na galeria\.$'
                 when 'conteudo_rejeitado' then '^"(.*)" não foi aprovado(?: em (.*?))??(?:\. Motivo: (.*))?\. Podes rever o trabalho e voltar a submeter\.$'
                 when 'conteudo_removido'  then '^"(.*)" foi removido da galeria(?: de (.*))?() e voltou à tua biblioteca\.$'
               end) as p
          from public.notificacoes
         where tipo in ('conteudo_aprovado', 'conteudo_rejeitado', 'conteudo_removido') and dados is null) t
 where t.id_notificacao = n.id_notificacao and p is not null;
