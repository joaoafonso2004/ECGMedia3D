-- ════════════════════════════════════════════════════════════════════
-- Mensagens entre as pessoas de uma entidade
--
-- Uma conversa é entre duas pessoas, numa entidade, e pode ser sobre um
-- trabalho (é aí que se dá o feedback da aprovação) ou geral.
--
-- Quem fala com quem:
--   • cada pessoa fala com quem gere os seus módulos e com quem ela gere
--     (gerir é aprovar trabalhos ou gerir membros). Conta o âmbito das
--     funções: quem gere um programa ou a entidade fala com todos os que
--     lá estão. Dois alunos não falam entre si;
--   • os administradores da plataforma falam com todos;
--   • sobre um trabalho falam o autor e quem o pode aprovar.
-- Quem deixa de ter função na entidade fica só a ler, dos dois lados, e a
-- conversa reabre se a pessoa voltar.
--
-- Cada um só lê as suas conversas (nem os administradores leem as dos
-- outros). Ninguém escreve nas tabelas diretamente: só com
-- enviar_mensagem() e marcar_conversa_lida(), que confirmam tudo.
-- Cada conversa com mensagens por ler tem um só aviso no sino.
--
-- Precisa das migrações 20261128_tipos_funcoes.sql, 20261216_perspetiva_generica.sql
-- e 20261224_video_do_trabalho.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════

do $$
begin
  if to_regclass('public.atribuicoes') is null then
    raise exception 'Corre primeiro a migração 20261128_tipos_funcoes.sql.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'notificacoes' and column_name = 'dados') then
    raise exception 'Corre primeiro as migrações 20261214_avisos_traduzidos.sql e 20261216_perspetiva_generica.sql.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'media_items' and column_name = 'id_trabalho') then
    raise exception 'Corre primeiro a migração 20261224_video_do_trabalho.sql.';
  end if;
end $$;


-- ─── 1. Tabelas ─────────────────────────────────────────────────────

create table if not exists public.conversas (
  id_conversa     bigint generated always as identity primary key,
  id_entidade     bigint not null references public.entidade (id_entidade) on delete cascade,
  -- As duas pessoas, sempre pela mesma ordem, para não haver duas conversas iguais
  pessoa_a        uuid not null references public.utilizadores (id_utilizadores) on delete cascade,
  pessoa_b        uuid not null references public.utilizadores (id_utilizadores) on delete cascade,
  id_trabalho     bigint references public.media_items (id_media_items) on delete set null,
  trabalho_titulo text,                        -- fica se o trabalho for apagado; nulo numa conversa geral
  visto_a         bigint not null default 0,   -- a última mensagem que cada um viu
  visto_b         bigint not null default 0,
  criada_em       timestamptz not null default now(),
  ultima_em       timestamptz not null default now(),
  constraint conversas_ordem check (pessoa_a < pessoa_b),
  constraint conversas_trabalho check (id_trabalho is null or trabalho_titulo is not null)
);
create unique index if not exists conversas_geral_unica on public.conversas (id_entidade, pessoa_a, pessoa_b) where trabalho_titulo is null;
create unique index if not exists conversas_trabalho_unica on public.conversas (id_trabalho, pessoa_a, pessoa_b) where id_trabalho is not null;
create index if not exists conversas_pessoa_a_idx on public.conversas (pessoa_a, ultima_em desc);
create index if not exists conversas_pessoa_b_idx on public.conversas (pessoa_b, ultima_em desc);

create table if not exists public.mensagens (
  id_mensagem bigint generated always as identity primary key,
  id_conversa bigint not null references public.conversas (id_conversa) on delete cascade,
  id_autor    uuid not null references public.utilizadores (id_utilizadores) on delete cascade,
  texto       text not null check (btrim(texto) <> '' and length(texto) <= 2000),
  criada_em   timestamptz not null default now()
);
create index if not exists mensagens_conversa_idx on public.mensagens (id_conversa, id_mensagem desc);
create index if not exists mensagens_autor_idx on public.mensagens (id_autor, criada_em desc);

alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;

drop policy if exists "conversas_leitura" on public.conversas;
create policy "conversas_leitura" on public.conversas
  for select to authenticated using ((select auth.uid()) in (pessoa_a, pessoa_b));

drop policy if exists "mensagens_leitura" on public.mensagens;
create policy "mensagens_leitura" on public.mensagens
  for select to authenticated
  using (exists (select 1 from public.conversas c
                  where c.id_conversa = mensagens.id_conversa and (select auth.uid()) in (c.pessoa_a, c.pessoa_b)));

revoke all on public.conversas, public.mensagens from anon, authenticated;
grant select on public.conversas, public.mensagens to authenticated;


-- ─── 2. Os avisos no sino ───────────────────────────────────────────

alter table public.notificacoes add column if not exists id_conversa bigint
  references public.conversas (id_conversa) on delete cascade;
create index if not exists notificacoes_conversa_idx on public.notificacoes (id_conversa) where id_conversa is not null;

alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'submissao_pendente', 'conteudo_aprovado', 'conteudo_rejeitado', 'conteudo_removido', 'mensagem_nova'));


-- ─── 3. Quem fala com quem ──────────────────────────────────────────

-- As pessoas com quem p_quem fala numa entidade, com a função de cada uma e
-- o sítio que têm em comum (o módulo, o programa ou, se nenhum, a entidade).
create or replace function public.contactos_de(p_quem uuid, p_entidade bigint)
returns table (id_utilizador uuid, funcao text, nivel integer, id_modulo bigint, id_programa bigint, administrador boolean)
language sql
stable
security definer
set search_path = public
as $$
  with pessoas as (
    select a.id_utilizador, f.slug, f.nivel, s.id_modulo, s.id_programa,
           f.permissoes && array['aprovar_trabalhos', 'gerir_membros'] as gere
      from atribuicoes a
      join funcoes f on f.id_funcao = a.id_funcao
     cross join lateral public.cadeia_ambito(a.id_modulo, a.id_programa, a.id_entidade) s
     where s.id_entidade = p_entidade
  ), eu as (
    select * from pessoas where id_utilizador = p_quem
  ), sou_admin as (
    select exists (select 1 from administradores_plataforma d where d.id_utilizador = p_quem) as sim
  )
  -- Um gere o outro: os âmbitos estão um dentro do outro
  select distinct o.id_utilizador, o.slug, o.nivel, coalesce(o.id_modulo, eu.id_modulo), coalesce(o.id_programa, eu.id_programa), false
    from eu
    join pessoas o on o.id_utilizador <> p_quem
     and (eu.gere or o.gere)
     and (eu.id_programa is null or o.id_programa is null or eu.id_programa = o.id_programa)
     and (eu.id_modulo is null or o.id_modulo is null or eu.id_modulo = o.id_modulo)
  union
  select o.id_utilizador, o.slug, o.nivel, o.id_modulo, o.id_programa, false
    from pessoas o, sou_admin where sou_admin.sim and o.id_utilizador <> p_quem
  union
  select d.id_utilizador, null, 101, null, null, true
    from administradores_plataforma d where d.id_utilizador <> p_quem and exists (select 1 from eu);
$$;
revoke execute on function public.contactos_de(uuid, bigint) from public, anon, authenticated;

-- A pessoa pode aprovar trabalhos neste módulo? (como tem_permissao, para qualquer pessoa)
create or replace function public.aprova_no_modulo(p_quem uuid, p_modulo bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from administradores_plataforma d where d.id_utilizador = p_quem) or exists (
    select 1
      from public.cadeia_ambito(p_modulo, null, null) t
      join atribuicoes a on a.id_utilizador = p_quem
       and (a.id_entidade = t.id_entidade or a.id_programa = t.id_programa or a.id_modulo = t.id_modulo)
      join funcoes f on f.id_funcao = a.id_funcao and 'aprovar_trabalhos' = any (f.permissoes));
$$;
revoke execute on function public.aprova_no_modulo(uuid, bigint) from public, anon, authenticated;


-- ─── 4. O que o site pede ───────────────────────────────────────────

-- Com quem posso começar uma conversa, em todas as minhas entidades
create or replace function public.os_meus_contactos()
returns table (id_entidade bigint, entidade text, tipo_entidade text, id_utilizador uuid, nome text,
               funcao text, modulo text, programa text, administrador boolean)
language sql
stable
security definer
set search_path = public
as $$
  with minhas as (
    select distinct s.id_entidade
      from atribuicoes a cross join lateral public.cadeia_ambito(a.id_modulo, a.id_programa, a.id_entidade) s
     where a.id_utilizador = auth.uid()
    union
    select e.id_entidade from entidade e where public.e_superadmin()
  )
  select e.id_entidade, e.nome, e.tipo, c.id_utilizador, u.nome, c.funcao, m.nome, p.nome, c.administrador
    from minhas
    join entidade e on e.id_entidade = minhas.id_entidade
   cross join lateral public.contactos_de(auth.uid(), e.id_entidade) c
    join utilizadores u on u.id_utilizadores = c.id_utilizador
    left join modulo m on m.id_modulo = c.id_modulo
    left join programa p on p.id_programa = c.id_programa
   where auth.uid() is not null
   order by e.nome, c.administrador, m.nome nulls last, p.nome nulls last, u.nome;
$$;

-- Com quem falar sobre um trabalho: o autor fala com quem aprova no módulo
-- (ou com os administradores, se não houver ninguém), e quem aprova com o autor
create or replace function public.contactos_do_trabalho(p_trabalho bigint)
returns table (id_utilizador uuid, nome text, id_entidade bigint, tipo_entidade text, funcao text, administrador boolean)
language sql
stable
security definer
set search_path = public
as $$
  with t as (
    select mi.id_autor, mi.id_modulo, s.id_entidade
      from media_items mi cross join lateral public.cadeia_ambito(mi.id_modulo, null, null) s
     where mi.id_media_items = p_trabalho and mi.id_trabalho is null and mi.id_autor is not null
  ), quem as (
    select q as id from t, public.quem_aprova(t.id_modulo) q
     where t.id_autor = auth.uid() and q <> auth.uid()
  ), alvo as (
    select id from quem
    union
    select d.id_utilizador from administradores_plataforma d, t
     where t.id_autor = auth.uid() and d.id_utilizador <> auth.uid() and not exists (select 1 from quem)
    union
    select t.id_autor from t where t.id_autor <> auth.uid() and public.aprova_no_modulo(auth.uid(), t.id_modulo)
  )
  select u.id_utilizadores, u.nome, e.id_entidade, e.tipo, k.funcao, k.administrador
    from alvo
    join utilizadores u on u.id_utilizadores = alvo.id
    join entidade e on e.id_entidade = (select t.id_entidade from t)
   cross join lateral (select c.funcao, c.administrador from public.contactos_de(auth.uid(), e.id_entidade) c
      where c.id_utilizador = alvo.id order by c.administrador, c.nivel desc limit 1) k
   order by u.nome;
$$;

-- Os trabalhos de que duas pessoas podem falar: os meus que o outro aprova e os dele que eu aprovo
create or replace function public.trabalhos_em_comum(p_com uuid, p_entidade bigint)
returns table (id_trabalho bigint, titulo text, estado text, modulo text, capa text, meu boolean)
language sql
stable
security definer
set search_path = public
as $$
  select t.id_media_items, t.titulo, t.status, m.nome,
         coalesce(t.capa_url, case when t.tipo in ('imagem', 'imagem_externa', 'gif_gerado') then t.url end),
         t.id_autor = auth.uid()
    from media_items t
    join modulo m on m.id_modulo = t.id_modulo
    join programa p on p.id_programa = m.id_programa and p.id_entidade = p_entidade
   where t.id_trabalho is null
     and ((t.id_autor = auth.uid() and p_com <> auth.uid() and public.aprova_no_modulo(p_com, t.id_modulo))
       or (t.id_autor = p_com and p_com <> auth.uid() and t.status in ('pendente', 'aprovado', 'rejeitado') and public.aprova_no_modulo(auth.uid(), t.id_modulo)))
     and exists (select 1 from public.contactos_de(auth.uid(), p_entidade) c where c.id_utilizador = p_com)
   order by t.created_at desc
   limit 50;
$$;

-- As minhas conversas, da mais recente para a mais antiga
create or replace function public.as_minhas_conversas()
returns table (id_conversa bigint, id_entidade bigint, tipo_entidade text, id_outro uuid, nome text, funcao text, administrador boolean,
               id_trabalho bigint, trabalho_titulo text, trabalho_estado text, trabalho_motivo text, trabalho_meu boolean,
               trabalho_modulo text, trabalho_capa text,
               ultima_id bigint, ultima_texto text, ultima_minha boolean, ultima_em timestamptz, por_ler integer, visto_outro bigint, aberta boolean)
language sql
stable
security definer
set search_path = public
as $$
  select c.id_conversa, c.id_entidade, e.tipo, o.id, u.nome, k.funcao, coalesce(k.administrador, false),
         -- O trabalho só se vê se for meu, se estiver publicado ou se eu o aprovar (e já não estiver
         -- retirado): senão, fica o título que tinha quando a conversa começou
         case when v.ver then t.id_media_items end,
         case when v.ver then coalesce(nullif(btrim(t.titulo), ''), c.trabalho_titulo) else c.trabalho_titulo end,
         case when v.ver then t.status end,
         case when v.ver and t.status = 'rejeitado' then t.motivo_rejeicao end,
         coalesce(t.id_autor = auth.uid(), false),
         case when v.ver then mo.nome end,
         case when v.ver then coalesce(t.capa_url, case when t.tipo in ('imagem', 'imagem_externa', 'gif_gerado') then t.url end) end,
         x.id_mensagem, x.texto, x.id_autor = auth.uid(), c.ultima_em,
         (select count(*)::integer from mensagens m
           where m.id_conversa = c.id_conversa and m.id_autor <> auth.uid() and m.id_mensagem > o.meu_visto),
         o.visto, k.id_utilizador is not null
    from conversas c
    join entidade e on e.id_entidade = c.id_entidade
   cross join lateral (
      select case when c.pessoa_a = auth.uid() then c.pessoa_b else c.pessoa_a end as id,
             case when c.pessoa_a = auth.uid() then c.visto_b else c.visto_a end as visto,
             case when c.pessoa_a = auth.uid() then c.visto_a else c.visto_b end as meu_visto) o
    join utilizadores u on u.id_utilizadores = o.id
    left join media_items t on t.id_media_items = c.id_trabalho
   cross join lateral (select t.id_media_items is not null
      and (t.id_autor = auth.uid() or t.status = 'aprovado'
           or (t.status is distinct from 'pessoal' and public.aprova_no_modulo(auth.uid(), t.id_modulo))) as ver) v
    left join modulo mo on mo.id_modulo = t.id_modulo
    left join lateral (select m.id_mensagem, m.texto, m.id_autor from mensagens m
      where m.id_conversa = c.id_conversa order by m.id_mensagem desc limit 1) x on true
    left join lateral (select ct.id_utilizador, ct.funcao, ct.administrador from public.contactos_de(auth.uid(), c.id_entidade) ct
      where ct.id_utilizador = o.id order by ct.administrador, ct.nivel desc limit 1) k on true
   where auth.uid() in (c.pessoa_a, c.pessoa_b)
   order by c.ultima_em desc, c.id_conversa desc
   limit 200;
$$;

-- Envia uma mensagem: numa conversa que já existe (p_conversa), ou a uma
-- pessoa (p_para), sobre um trabalho (p_trabalho) ou em geral (p_entidade).
-- A conversa nasce com a primeira mensagem.
create or replace function public.enviar_mensagem(
  p_texto text, p_conversa bigint default null, p_para uuid default null, p_entidade bigint default null, p_trabalho bigint default null)
returns table (id_conversa bigint, id_mensagem bigint)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_eu       uuid := auth.uid();
  v_texto    text := btrim(coalesce(p_texto, ''), E' \t\r\n');
  c          conversas%rowtype;
  t          media_items%rowtype;
  v_para     uuid := p_para;
  v_entidade bigint := p_entidade;
  v_titulo   text;
  v_mensagem bigint;
  v_nome     text;
  v_por_ler  integer;
begin
  if v_eu is null then
    raise exception 'Tens de iniciar sessão para enviar mensagens.' using errcode = '42501';
  end if;
  if v_texto = '' then
    raise exception 'Escreve a mensagem.' using errcode = '22023';
  end if;
  if length(v_texto) > 2000 then
    raise exception 'A mensagem é muito comprida: o limite é de 2000 letras.' using errcode = '22023';
  end if;

  if p_conversa is not null then
    select * into c from conversas x where x.id_conversa = p_conversa and v_eu in (x.pessoa_a, x.pessoa_b);
    if not found then
      raise exception 'Esta conversa não existe.' using errcode = '42501';
    end if;
    v_para := case when c.pessoa_a = v_eu then c.pessoa_b else c.pessoa_a end;
    v_entidade := c.id_entidade;
  elsif p_trabalho is not null then
    select * into t from media_items x where x.id_media_items = p_trabalho and x.id_trabalho is null;
    select s.id_entidade into v_entidade from public.cadeia_ambito(t.id_modulo, null, null) s;
    if t.id_autor is null or v_para is null or not (
         (t.id_autor = v_eu and public.aprova_no_modulo(v_para, t.id_modulo))
      or (t.id_autor = v_para and t.status is distinct from 'pessoal' and public.aprova_no_modulo(v_eu, t.id_modulo))) then
      raise exception 'Sobre um trabalho falam o autor e quem o aprova.' using errcode = '42501';
    end if;
    v_titulo := coalesce(nullif(btrim(t.titulo), ''), 'Sem título');
  end if;

  if v_para is null or v_entidade is null
     or not exists (select 1 from public.contactos_de(v_eu, v_entidade) k where k.id_utilizador = v_para) then
    raise exception 'Não podes enviar mensagens a esta pessoa.' using errcode = '42501';
  end if;

  -- Um travão para programas que enviem mensagens sem parar
  if (select count(*) from mensagens m where m.id_autor = v_eu and m.criada_em > now() - interval '1 minute') >= 30 then
    raise exception 'Enviaste muitas mensagens seguidas. Espera um minuto.' using errcode = '54000';
  end if;

  if c.id_conversa is null then
    insert into conversas (id_entidade, pessoa_a, pessoa_b, id_trabalho, trabalho_titulo)
    values (v_entidade, least(v_eu, v_para), greatest(v_eu, v_para), p_trabalho, v_titulo)
    on conflict do nothing;
    select * into c from conversas x
     where x.pessoa_a = least(v_eu, v_para) and x.pessoa_b = greatest(v_eu, v_para)
       and case when p_trabalho is null then x.id_entidade = v_entidade and x.trabalho_titulo is null else x.id_trabalho = p_trabalho end;
  end if;

  insert into mensagens (id_conversa, id_autor, texto) values (c.id_conversa, v_eu, v_texto)
  returning mensagens.id_mensagem into v_mensagem;

  -- Quem escreve já viu o que está para trás
  update conversas x
     set ultima_em = now(),
         visto_a = case when x.pessoa_a = v_eu then v_mensagem else x.visto_a end,
         visto_b = case when x.pessoa_b = v_eu then v_mensagem else x.visto_b end
   where x.id_conversa = c.id_conversa
  returning * into c;
  update notificacoes n set lida = true
   where n.id_conversa = c.id_conversa and n.id_destinatario = v_eu and not n.lida;

  -- Um só aviso por conversa: o que estava por ler dá lugar ao novo, com a contagem
  select count(*) into v_por_ler from mensagens m
   where m.id_conversa = c.id_conversa and m.id_autor = v_eu
     and m.id_mensagem > case when c.pessoa_a = v_eu then c.visto_b else c.visto_a end;
  select nullif(btrim(u.nome), '') into v_nome from utilizadores u where u.id_utilizadores = v_eu;
  delete from notificacoes n where n.id_conversa = c.id_conversa and n.id_destinatario = v_para and not n.lida;
  insert into notificacoes (id_destinatario, tipo, titulo, mensagem, id_conversa, dados)
  values (v_para, 'mensagem_nova',
          case when v_por_ler > 1 then v_por_ler || ' mensagens de ' else 'Mensagem de ' end || coalesce(v_nome, 'alguém'),
          left(v_texto, 160), c.id_conversa,
          jsonb_strip_nulls(jsonb_build_object('conversa', c.id_conversa, 'autor', v_nome, 'n', v_por_ler, 'texto', left(v_texto, 160))));

  return query select c.id_conversa, v_mensagem;
end;
$$;

-- Vi a conversa até à mensagem p_ate. Se for a última, o aviso no sino também
-- fica lido; uma que tenha chegado entretanto continua por ler.
create or replace function public.marcar_conversa_lida(p_conversa bigint, p_ate bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ultima bigint;
begin
  select max(m.id_mensagem) into v_ultima from mensagens m where m.id_conversa = p_conversa and m.id_mensagem <= p_ate;
  update conversas x
     set visto_a = case when x.pessoa_a = auth.uid() then v_ultima else x.visto_a end,
         visto_b = case when x.pessoa_b = auth.uid() then v_ultima else x.visto_b end
   where x.id_conversa = p_conversa and auth.uid() in (x.pessoa_a, x.pessoa_b)
     and v_ultima > case when x.pessoa_a = auth.uid() then x.visto_a else x.visto_b end;
  update notificacoes n set lida = true
   where n.id_conversa = p_conversa and n.id_destinatario = auth.uid() and not n.lida
     and not exists (select 1 from mensagens m
                      where m.id_conversa = p_conversa and m.id_autor <> auth.uid() and m.id_mensagem > p_ate);
end;
$$;

revoke execute on function public.os_meus_contactos(), public.contactos_do_trabalho(bigint), public.trabalhos_em_comum(uuid, bigint), public.as_minhas_conversas(),
  public.enviar_mensagem(text, bigint, uuid, bigint, bigint), public.marcar_conversa_lida(bigint, bigint) from public, anon;
grant execute on function public.os_meus_contactos(), public.contactos_do_trabalho(bigint), public.trabalhos_em_comum(uuid, bigint), public.as_minhas_conversas(),
  public.enviar_mensagem(text, bigint, uuid, bigint, bigint), public.marcar_conversa_lida(bigint, bigint) to authenticated;


-- ─── 5. Tempo real ──────────────────────────────────────────────────
-- As mensagens novas, e a conversa quando o outro a lê ("Lida"). As regras
-- de leitura de cima também valem aqui: cada um só recebe as suas.

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['conversas', 'mensagens'] loop
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tabela) then
      execute format('alter publication supabase_realtime add table public.%I', v_tabela);
    end if;
  end loop;
end $$;
