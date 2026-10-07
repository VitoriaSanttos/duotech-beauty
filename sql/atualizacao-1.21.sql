-- =====================================================================
--  DuoTech Beauty — atualização 1.21
--  Área de atuação do studio (cabelo, sobrancelha, cílios, unhas...).
--  A DuoTech define no /super; o sistema mostra os recursos de cada área
--  (ex.: Painel Cabelo, ficha técnica e retorno pós-química só para cabelo).
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.20.)
-- =====================================================================
set client_min_messages = warning;

alter table empresas add column if not exists areas text[] not null default '{}';
do $$ begin
  alter table empresas add constraint empresas_areas_ck check (
    areas <@ array['cabelo', 'sobrancelha', 'cilios', 'unhas', 'estetica', 'laser', 'maquiagem', 'outros']::text[]);
exception when duplicate_object then null; end $$;

-- só a DuoTech muda a área (o studio não consegue mudar pelo app)
do $$
declare d text;
begin
  d := pg_get_functiondef('fn_empresas_protege()'::regprocedure);
  if position('new.areas' in d) = 0 then
    d := replace(d, 'new.agenda_token := old.agenda_token;', 'new.agenda_token := old.agenda_token;
    new.areas := old.areas;');
    if position('new.areas' in d) = 0 then raise exception 'fn_empresas_protege: ponto de troca não encontrado'; end if;
    execute d;
  end if;
end $$;

-- ponto de partida: as categorias dos serviços que cada studio já cadastrou
update empresas e set areas = coalesce((
  select array_agg(distinct s.categoria order by s.categoria) from servicos s
  where s.empresa_id = e.id and s.categoria = any(array['cabelo', 'sobrancelha', 'cilios', 'unhas', 'estetica', 'laser', 'maquiagem'])), '{}')
where e.areas = '{}';
