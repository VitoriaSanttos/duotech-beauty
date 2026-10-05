-- =====================================================================
--  DuoTech Beauty — atualização 1.14
--  Temas do link (clássico · luxo · rosa), "Sobre mim", "Mais pedido"
--  e o próximo horário livre de cada serviço.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.13.)
-- =====================================================================
set client_min_messages = warning;

alter table empresas add column if not exists tema_link text not null default 'classico';
do $$ begin
  alter table empresas add constraint empresas_tema_link_ck check (tema_link in ('classico', 'luxo', 'rosa'));
exception when duplicate_object then null; end $$;
alter table empresas add column if not exists sobre_texto text check (sobre_texto is null or length(sobre_texto) <= 300);
alter table empresas add column if not exists sobre_selos text[] check (sobre_selos is null or coalesce(array_length(sobre_selos, 1), 0) <= 3);

-- o tema faz parte do Personalizar (recurso "aparencia", plano Pro): sem ele, volta ao clássico
do $$
declare d text;
begin
  d := pg_get_functiondef('fn_empresas_protege()'::regprocedure);
  if position('tema_link' in d) = 0 then
    -- o corpo pode ter quebras de linha \r\n: troca só o "return new;" (a função tem um só)
    d := replace(d, 'return new;', 'if not coalesce((r ->> ''aparencia'')::boolean, false) then new.tema_link := ''classico''; end if;
  return new;');
    if position('tema_link' in d) = 0 then raise exception 'fn_empresas_protege: ponto de troca não encontrado'; end if;
    execute d;
  end if;
end $$;

-- o link recebe o tema, o "Sobre mim" e o serviço mais pedido (90 dias, pelo menos 3 atendimentos)
do $$
declare d text;
begin
  d := pg_get_functiondef('link_studio(text)'::regprocedure);
  if position('''tema''' in d) = 0 then
    d := replace(d, '''google_url'', e.google_avaliacao_url,',
      '''google_url'', e.google_avaliacao_url,
    ''tema'', e.tema_link,
    ''sobre'', case when coalesce(trim(e.sobre_texto), '''') <> '''' or coalesce(array_length(e.sobre_selos, 1), 0) > 0
      then jsonb_build_object(''texto'', nullif(trim(e.sobre_texto), ''''), ''selos'', to_jsonb(coalesce(e.sobre_selos, ''{}''::text[]))) else null end,
    ''mais_pedido'', (select a.servico_id from agendamentos a join servicos s on s.id = a.servico_id and s.ativo and s.aparece_no_link
      where a.empresa_id = e.id and a.status = ''concluido'' and a.inicio > now() - interval ''90 days''
      group by a.servico_id having count(*) >= 3 order by count(*) desc limit 1),');
    if position('''tema''' in d) = 0 then raise exception 'link_studio: ponto de troca não encontrado'; end if;
    execute d;
  end if;
end $$;

-- próximo horário livre de cada serviço (até 14 dias à frente)
create or replace function link_proximos(p_slug text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; s record; t timestamptz; r jsonb := '{}'::jsonb; hoje date; i int;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return r; end if;
  hoje := _hoje(e.fuso);
  for s in select id from servicos where empresa_id = e.id and ativo and aparece_no_link order by ordem, nome limit 30 loop
    for i in 0 .. least(13, greatest(coalesce(e.dias_abertos_link, 14) - 1, 0)) loop
      select min(x) into t from link_horarios(p_slug, s.id, hoje + i) x;
      if t is not null then r := r || jsonb_build_object(s.id::text, t); exit; end if;
    end loop;
  end loop;
  return r;
end $$;
revoke execute on function link_proximos(text) from public;
grant execute on function link_proximos(text) to anon, authenticated;

-- ---------------------------------------------------------------------
--  Reforço de segurança (verificação de 05/10)
-- ---------------------------------------------------------------------
-- funções de gatilho não podem ser chamadas pela API (só rodam como gatilho)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- search_path fixo nas funções auxiliares que estavam sem
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and p.proconfig is null
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s set search_path = public, extensions', f);
  end loop;
end $$;

-- pasta de fotos: só imagens, até 5 MB
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/webp', 'image/png', 'image/jpeg'] where id = 'fotos';
