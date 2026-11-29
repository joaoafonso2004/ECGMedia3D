-- ════════════════════════════════════════════════════════════════════
-- Editor de tipos de entidade e de presets
--
-- O editor (área "Plataforma" do administrador) mostra um tipo inteiro:
-- a configuração do painel, o vocabulário em PT e EN e as funções com as
-- suas permissões. Guarda tudo de uma vez, numa só transação: ou fica
-- tudo gravado, ou nada muda.
--
-- Um preset usa o mesmo formato (presets.dados), por isso o mesmo editor
-- serve para os dois:
--   { "config":  { "biblioteca": true, …, "grupo1": { "ligado", "formato" } },
--     "termos":  { "pt": { "modulo": { "singular", "plural", "genero" }, … }, "en": { … } },
--     "funcoes": [ { "id_funcao"?, "slug", "ambito", "nivel", "permissoes": [ … ],
--                    "e_base", "termos": { "pt": { … }, "en": { … } } } ] }
-- (o id_funcao só existe nos tipos: diz que função da tabela é esta)
--
--   validar_dados_tipo(dados)                   → erro claro se faltar alguma coisa
--   guardar_tipo(id_tipo, nome, descricao, dados) → grava o tipo
--   guardar_preset(slug, nome, descricao, dados)  → cria ou substitui um preset
--
-- Precisa da migração 20261128_tipos_funcoes.sql.
-- Pode ser corrida mais do que uma vez.
-- ════════════════════════════════════════════════════════════════════


-- ─── 1. Catálogo dos termos ────────────────────────────────────────
-- As chaves fixas do vocabulário (igual a CHAVES em src/lib/terminologia.js).
-- Os nomes das funções são funcao.<slug> e guardam-se com cada função.

create or replace function public.catalogo_chaves_termos()
returns text[]
language sql
immutable
as $$
  select array['entidade', 'programa', 'modulo', 'projeto', 'trabalho', 'biblioteca',
               'grupo1', 'grupo2', 'identificador']::text[];
$$;


-- ─── 2. Validação ──────────────────────────────────────────────────

-- Um termo: singular e plural preenchidos (até 60 letras) e género m ou f
create or replace function public.validar_termo(p_termo jsonb, p_onde text)
returns void
language plpgsql
immutable
as $$
begin
  if jsonb_typeof(p_termo) is distinct from 'object' then
    raise exception 'Falta o termo «%».', p_onde using errcode = '22023';
  end if;
  if btrim(coalesce(p_termo ->> 'singular', '')) = '' or btrim(coalesce(p_termo ->> 'plural', '')) = '' then
    raise exception 'Preenche o singular e o plural de «%».', p_onde using errcode = '22023';
  end if;
  if length(btrim(p_termo ->> 'singular')) > 60 or length(btrim(p_termo ->> 'plural')) > 60 then
    raise exception 'O termo «%» tem mais de 60 letras.', p_onde using errcode = '22023';
  end if;
  if coalesce(p_termo ->> 'genero', 'm') not in ('m', 'f') then
    raise exception 'O género de «%» tem de ser m ou f.', p_onde using errcode = '22023';
  end if;
end;
$$;

-- Os dados de um tipo (ou de um preset) estão completos e corretos?
create or replace function public.validar_dados_tipo(p_dados jsonb)
returns void
language plpgsql
stable
set search_path = public
as $$
declare
  v_config jsonb := p_dados -> 'config';
  v_parte  text;
  v_idioma text;
  v_chave  text;
  v_f      jsonb;
  v_nome   text;
  v_slugs  text[] := '{}';
  v_bases  integer := 0;
begin
  if jsonb_typeof(p_dados) is distinct from 'object' then
    raise exception 'Os dados do tipo têm de ser um objeto.' using errcode = '22023';
  end if;

  -- Configuração do painel
  if v_config is not null then
    if jsonb_typeof(v_config) <> 'object' then
      raise exception 'A configuração do painel tem de ser um objeto.' using errcode = '22023';
    end if;
    foreach v_parte in array array['biblioteca', 'criador_video', 'modelos_3d', 'aprovacao', 'identificador_obrigatorio'] loop
      if v_config ? v_parte and jsonb_typeof(v_config -> v_parte) <> 'boolean' then
        raise exception 'A opção «%» do painel tem de ser sim ou não.', v_parte using errcode = '22023';
      end if;
    end loop;
    foreach v_parte in array array['grupo1', 'grupo2'] loop
      if v_config ? v_parte and (
           jsonb_typeof(v_config -> v_parte) <> 'object'
           or jsonb_typeof(v_config -> v_parte -> 'ligado') is distinct from 'boolean'
           or coalesce(v_config -> v_parte ->> 'formato', '') not in ('ordinal', 'nome_numero')) then
        raise exception 'O agrupamento «%» precisa de «ligado» (sim ou não) e de um formato (ordinal ou nome_numero).', v_parte
          using errcode = '22023';
      end if;
    end loop;
    if coalesce((v_config #>> '{grupo2,ligado}')::boolean, false)
       and not coalesce((v_config #>> '{grupo1,ligado}')::boolean, false) then
      raise exception 'O 2.º agrupamento só pode estar ligado com o 1.º também ligado.' using errcode = '22023';
    end if;
  end if;

  -- Vocabulário: todas as chaves em PT; em EN, as que houver
  if jsonb_typeof(p_dados #> '{termos,pt}') is distinct from 'object' then
    raise exception 'Faltam os termos em português.' using errcode = '22023';
  end if;
  for v_idioma in select jsonb_object_keys(p_dados -> 'termos') loop
    if v_idioma not in ('pt', 'en') then
      raise exception 'Idioma desconhecido: «%».', v_idioma using errcode = '22023';
    end if;
    if jsonb_typeof(p_dados -> 'termos' -> v_idioma) <> 'object' then
      raise exception 'Os termos em % têm de ser um objeto.', upper(v_idioma) using errcode = '22023';
    end if;
    for v_chave in select jsonb_object_keys(p_dados -> 'termos' -> v_idioma) loop
      if not v_chave = any (public.catalogo_chaves_termos()) then
        raise exception 'Termo desconhecido: «%».', v_chave using errcode = '22023';
      end if;
      perform public.validar_termo(p_dados -> 'termos' -> v_idioma -> v_chave, v_chave || ' (' || upper(v_idioma) || ')');
    end loop;
  end loop;
  foreach v_chave in array public.catalogo_chaves_termos() loop
    if not (p_dados #> '{termos,pt}') ? v_chave then
      raise exception 'Falta o termo «%» em português.', v_chave using errcode = '22023';
    end if;
  end loop;

  -- Funções
  if jsonb_typeof(p_dados -> 'funcoes') is distinct from 'array' or jsonb_array_length(p_dados -> 'funcoes') = 0 then
    raise exception 'O tipo precisa de pelo menos uma função.' using errcode = '22023';
  end if;
  for v_f in select * from jsonb_array_elements(p_dados -> 'funcoes') loop
    if jsonb_typeof(v_f) <> 'object' then
      raise exception 'Cada função tem de ser um objeto.' using errcode = '22023';
    end if;
    v_nome := coalesce(nullif(btrim(v_f #>> '{termos,pt,singular}'), ''), v_f ->> 'slug', '?');

    if coalesce(v_f ->> 'slug', '') !~ '^[a-z0-9]+(_[a-z0-9]+)*$' or length(v_f ->> 'slug') > 40 then
      raise exception 'A função «%» tem um identificador inválido (só minúsculas, números e _).', v_nome using errcode = '22023';
    end if;
    if v_f ->> 'slug' = any (v_slugs) then
      raise exception 'Há duas funções com o identificador «%».', v_f ->> 'slug' using errcode = '22023';
    end if;
    v_slugs := v_slugs || (v_f ->> 'slug');

    if coalesce(v_f ->> 'ambito', '') not in ('entidade', 'programa', 'modulo') then
      raise exception 'A função «%» tem de se atribuir à entidade, a um programa ou a um módulo.', v_nome using errcode = '22023';
    end if;
    -- (em SQL, "ou" não garante a ordem: primeiro o tipo, depois o valor)
    if jsonb_typeof(v_f -> 'nivel') is distinct from 'number' then
      raise exception 'O nível da função «%» tem de ser um número inteiro de 1 a 100.', v_nome using errcode = '22023';
    end if;
    if (v_f ->> 'nivel')::numeric <> trunc((v_f ->> 'nivel')::numeric)
       or (v_f ->> 'nivel')::numeric not between 1 and 100 then
      raise exception 'O nível da função «%» tem de ser um número inteiro de 1 a 100.', v_nome using errcode = '22023';
    end if;
    if jsonb_typeof(coalesce(v_f -> 'permissoes', '[]'::jsonb)) <> 'array' then
      raise exception 'As permissões da função «%» têm de ser uma lista.', v_nome using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(v_f -> 'permissoes', '[]'::jsonb)) p
                where jsonb_typeof(p) <> 'string' or not (p #>> '{}') = any (public.catalogo_permissoes())) then
      raise exception 'A função «%» tem uma permissão que não existe.', v_nome using errcode = '22023';
    end if;
    if v_f ? 'e_base' and jsonb_typeof(v_f -> 'e_base') <> 'boolean' then
      raise exception 'O campo e_base da função «%» tem de ser sim ou não.', v_nome using errcode = '22023';
    end if;
    if coalesce((v_f ->> 'e_base')::boolean, false) then
      v_bases := v_bases + 1;
    end if;

    if jsonb_typeof(v_f #> '{termos,pt}') is distinct from 'object' then
      raise exception 'Falta o nome da função «%» em português.', v_nome using errcode = '22023';
    end if;
    for v_idioma in select jsonb_object_keys(v_f -> 'termos') loop
      if v_idioma not in ('pt', 'en') then
        raise exception 'Idioma desconhecido: «%».', v_idioma using errcode = '22023';
      end if;
      perform public.validar_termo(v_f -> 'termos' -> v_idioma, 'função ' || v_nome || ' (' || upper(v_idioma) || ')');
    end loop;
  end loop;

  if v_bases <> 1 then
    raise exception 'Tem de haver exatamente uma função base (a de quem entra), e há %.', v_bases using errcode = '22023';
  end if;
end;
$$;


-- ─── 3. Guardar um tipo ────────────────────────────────────────────
-- Grava o nome, a descrição, a configuração, os termos do tipo e as
-- funções. Os termos próprios de cada entidade ficam como estão.
--   • Uma função que sai só se apaga se ninguém a tiver.
--   • O identificador (slug) de uma função não muda depois de criada.
--   • O âmbito de uma função só muda se ninguém a tiver.

create or replace function public.guardar_tipo(
  p_id_tipo bigint, p_nome text, p_descricao text, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug    text;
  v_ids     bigint[];
  v_atual   funcoes%rowtype;
  v_f       jsonb;
  v_id      bigint;
  v_pessoas integer;
  v_nome    text;
begin
  if auth.uid() is not null and not public.e_superadmin() then
    raise exception 'Só um administrador da plataforma altera tipos de entidade.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_nome, '')) = '' then
    raise exception 'Indica o nome do tipo.' using errcode = '22023';
  end if;
  perform public.validar_dados_tipo(p_dados);

  update tipos_entidade
     set nome = btrim(p_nome),
         descricao = nullif(btrim(coalesce(p_descricao, '')), ''),
         config = coalesce(p_dados -> 'config', '{}'::jsonb)
   where id_tipo = p_id_tipo
  returning slug into v_slug;

  if v_slug is null then
    raise exception 'O tipo de entidade % não existe.', p_id_tipo using errcode = 'P0002';
  end if;

  select coalesce(array_agg((f ->> 'id_funcao')::bigint), '{}')
    into v_ids
    from jsonb_array_elements(p_dados -> 'funcoes') f
   where jsonb_typeof(f -> 'id_funcao') = 'number';

  if exists (select 1 from unnest(v_ids) i
              where not exists (select 1 from funcoes where id_funcao = i and id_tipo = p_id_tipo)) then
    raise exception 'Há uma função que não pertence a este tipo.' using errcode = '22023';
  end if;

  -- 1. As funções que saem (o trigger funcao_alterada leva os nomes delas)
  for v_atual in select * from funcoes where id_tipo = p_id_tipo and not (id_funcao = any (v_ids)) loop
    select count(distinct id_utilizador) into v_pessoas from atribuicoes where id_funcao = v_atual.id_funcao;
    if v_pessoas > 0 then
      v_nome := coalesce((select singular from terminologia
                           where tipo_entidade = v_slug and id_entidade is null and idioma = 'pt'
                             and chave = 'funcao.' || v_atual.slug), v_atual.slug);
      raise exception 'A função «%» está atribuída a % pessoa(s). Tira-lhes essa função antes de a apagar.', v_nome, v_pessoas
        using errcode = '23503';
    end if;
    delete from funcoes where id_funcao = v_atual.id_funcao;
  end loop;

  -- 2. Só pode haver uma função base de cada vez: marca-se no fim
  update funcoes set e_base = false where id_tipo = p_id_tipo and e_base;

  -- 3. As funções que ficam e as novas
  for v_f in select * from jsonb_array_elements(p_dados -> 'funcoes') loop
    v_id := case when jsonb_typeof(v_f -> 'id_funcao') = 'number' then (v_f ->> 'id_funcao')::bigint end;
    v_nome := btrim(v_f #>> '{termos,pt,singular}');

    if v_id is null then
      insert into funcoes (id_tipo, slug, ambito, nivel, permissoes)
      values (p_id_tipo, v_f ->> 'slug', v_f ->> 'ambito', (v_f ->> 'nivel')::integer, '{}');
    else
      select * into v_atual from funcoes where id_funcao = v_id;
      if v_atual.slug <> v_f ->> 'slug' then
        raise exception 'O identificador da função «%» não pode mudar depois de criada.', v_nome using errcode = '22023';
      end if;
      if v_atual.ambito <> v_f ->> 'ambito' and exists (select 1 from atribuicoes where id_funcao = v_id) then
        raise exception 'A função «%» já está atribuída a pessoas: o âmbito não pode mudar.', v_nome using errcode = '23514';
      end if;
    end if;

    -- As permissões ficam pela ordem do catálogo, sem repetições
    update funcoes
       set ambito = v_f ->> 'ambito',
           nivel = (v_f ->> 'nivel')::integer,
           permissoes = array(
             select c.p from unnest(public.catalogo_permissoes()) with ordinality c(p, ordem)
              where c.p in (select jsonb_array_elements_text(coalesce(v_f -> 'permissoes', '[]'::jsonb)))
              order by c.ordem)
     where id_tipo = p_id_tipo and slug = v_f ->> 'slug';
  end loop;

  update funcoes set e_base = true
   where id_tipo = p_id_tipo
     and slug = (select f ->> 'slug' from jsonb_array_elements(p_dados -> 'funcoes') f
                  where coalesce((f ->> 'e_base')::boolean, false) limit 1);

  -- 4. Termos do tipo: os que vêm ficam como vêm, os que não vêm saem
  --    (e passa a valer a predefinição)
  insert into terminologia (tipo_entidade, idioma, chave, singular, plural, genero)
  select v_slug, l.key, t.key, btrim(t.value ->> 'singular'), btrim(t.value ->> 'plural'), coalesce(t.value ->> 'genero', 'm')
    from jsonb_each(p_dados -> 'termos') l,
         jsonb_each(l.value) t
  union all
  select v_slug, l.key, 'funcao.' || (f ->> 'slug'),
         btrim(l.value ->> 'singular'), btrim(l.value ->> 'plural'), coalesce(l.value ->> 'genero', 'm')
    from jsonb_array_elements(p_dados -> 'funcoes') f,
         jsonb_each(f -> 'termos') l
  on conflict on constraint terminologia_unica do update
     set singular = excluded.singular,
         plural = excluded.plural,
         genero = excluded.genero,
         atualizado_em = now();

  delete from terminologia tm
   where tm.tipo_entidade = v_slug
     and tm.id_entidade is null
     and (
       (tm.chave = any (public.catalogo_chaves_termos())
        and not coalesce((p_dados -> 'termos' -> tm.idioma) ? tm.chave, false))
       or
       (tm.chave like 'funcao.%'
        and not exists (select 1 from jsonb_array_elements(p_dados -> 'funcoes') f
                         where 'funcao.' || (f ->> 'slug') = tm.chave
                           and coalesce((f -> 'termos') ? tm.idioma, false)))
     );
end;
$$;

revoke execute on function public.guardar_tipo(bigint, text, text, jsonb) from public, anon;
grant execute on function public.guardar_tipo(bigint, text, text, jsonb) to authenticated;


-- ─── 4. Guardar um preset ──────────────────────────────────────────
-- Cria um preset novo ou substitui o que tem o mesmo slug. Mudar um preset
-- não muda os tipos que já foram criados a partir dele (são cópias).

create or replace function public.guardar_preset(
  p_slug text, p_nome text, p_descricao text, p_dados jsonb)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dados jsonb;
  v_id    bigint;
begin
  if auth.uid() is not null and not public.e_superadmin() then
    raise exception 'Só um administrador da plataforma guarda presets.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_nome, '')) = '' then
    raise exception 'Indica o nome do preset.' using errcode = '22023';
  end if;
  if coalesce(p_slug, '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'O identificador do preset só pode ter minúsculas, números e hífenes.' using errcode = '22023';
  end if;
  perform public.validar_dados_tipo(p_dados);

  -- Um preset não tem linhas na tabela funcoes: tiram-se os ids
  v_dados := jsonb_set(p_dados, '{funcoes}',
    (select jsonb_agg(f - 'id_funcao' order by ordem)
       from jsonb_array_elements(p_dados -> 'funcoes') with ordinality x(f, ordem)));

  insert into presets (slug, nome, descricao, dados)
  values (p_slug, btrim(p_nome), nullif(btrim(coalesce(p_descricao, '')), ''), v_dados)
  on conflict (slug) do update
     set nome = excluded.nome,
         descricao = excluded.descricao,
         dados = excluded.dados,
         atualizado_em = now()
  returning id_preset into v_id;

  return v_id;
end;
$$;

revoke execute on function public.guardar_preset(text, text, text, jsonb) from public, anon;
grant execute on function public.guardar_preset(text, text, text, jsonb) to authenticated;

-- O preset "Vazio" é o ponto de partida de um tipo novo: não se apaga nem muda de slug
create or replace function public.proteger_preset_vazio()
returns trigger
language plpgsql
as $$
begin
  if old.slug = 'vazio' and (tg_op = 'DELETE' or new.slug <> 'vazio') then
    raise exception 'O preset «Vazio» não se apaga nem muda de identificador: é o ponto de partida dos tipos novos.'
      using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists presets_proteger_vazio on public.presets;
create trigger presets_proteger_vazio
  before update of slug or delete on public.presets
  for each row execute function public.proteger_preset_vazio();
