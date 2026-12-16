-- A plataforma serve escolas, hospitais, empresas… e não só escolas.
--
-- 1. A predefinição dos termos passa a ser neutra (a mesma do preset "Vazio"). Vale para os tipos
--    que não tenham um termo seu e para as páginas da plataforma, que juntam entidades de tipos
--    diferentes (os números do início e a pesquisa). Os tipos que já existem têm os seus termos,
--    por isso não mudam.
-- 2. Cada entidade tem de ter um tipo: sem tipo não há funções, e ninguém lá pode ter um cargo.
-- 3. Os avisos de trabalhos sem nome do autor diziam "Um aluno submeteu…". Passam a dizer
--    "Alguém submeteu…" (o site já os escreve assim, em painel.notificacoes.textos.umAutor).
--
-- Precisa da migração 20261214_avisos_traduzidos.sql (a função dos avisos guarda a coluna "dados").
-- Pode ser corrida mais do que uma vez.

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'notificacoes' and column_name = 'dados') then
    raise exception 'Corre primeiro a migração 20261214_avisos_traduzidos.sql.';
  end if;
end $$;

-- ─── 1. A predefinição dos termos ──────────────────────────────────

update public.terminologia as t
   set singular = n.singular, plural = n.plural, genero = n.genero
  from (values
    ('pt', 'entidade',  'Entidade', 'Entidades', 'f'),
    ('pt', 'modulo',    'Módulo',   'Módulos',   'm'),
    ('pt', 'grupo1',    'Grupo',    'Grupos',    'm'),
    ('pt', 'grupo2',    'Subgrupo', 'Subgrupos', 'm'),
    ('en', 'entidade',  'Entity',   'Entities',  'f'),
    ('en', 'modulo',    'Module',   'Modules',   'm'),
    ('en', 'grupo1',    'Group',    'Groups',    'm'),
    ('en', 'grupo2',    'Subgroup', 'Subgroups', 'm')
  ) as n (idioma, chave, singular, plural, genero)
 where t.tipo_entidade is null
   and t.id_entidade is null
   and t.idioma = n.idioma
   and t.chave = n.chave;

-- ─── 2. O tipo é obrigatório ───────────────────────────────────────

do $$
begin
  if exists (select 1 from public.entidade where tipo is null) then
    raise exception 'Há entidades sem tipo: dá-lhes um tipo (Plataforma › Entidades) antes de correr esta migração.';
  end if;
end $$;

alter table public.entidade alter column tipo set not null;


-- ─── 3. Os avisos sem nome do autor ────────────────────────────────
-- A função é igual à da migração 20261214_avisos_traduzidos.sql; só muda "Um aluno".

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
           coalesce(v_autor, 'Alguém') || ' submeteu "' || v_titulo || '"'
             || coalesce(' em ' || v_modulo, '') || '.',
           '/painel/aprovacoes', new.id_media_items, v_dados
      from public.quem_aprova(new.id_modulo) q
     where q is distinct from new.id_autor;

    get diagnostics v_avisados = row_count;

    if v_avisados = 0 then
      insert into notificacoes (id_destinatario, tipo, titulo, mensagem, link, id_media_items, dados)
      select a.id_utilizador, 'submissao_pendente', 'Pedido de aprovação sem gestor',
             coalesce(v_autor, 'Alguém') || ' submeteu "' || v_titulo || '"'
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

-- As que já estão guardadas (os dados destas já não têm autor)
update public.notificacoes
   set mensagem = 'Alguém' || substr(mensagem, length('Um aluno') + 1)
 where tipo = 'submissao_pendente'
   and mensagem like 'Um aluno submeteu "%';


-- ─── 4. O que são o "ano" e o "semestre" de um módulo ──────────────
-- Os nomes das colunas ficam (mudá-los partia o site até a migração correr), mas
-- guardam os dois agrupamentos do tipo de entidade, e não só anos e semestres.

comment on column public.modulo.ano is
  'Primeiro agrupamento do módulo (grupo1 nos termos): o ano numa escola, o piso num hospital…';
comment on column public.modulo.semestre is
  'Segundo agrupamento do módulo (grupo2 nos termos): o semestre numa escola, a sala num museu…';
