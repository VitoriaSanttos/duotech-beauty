-- =====================================================================
--  DuoTech Beauty · 1.36 · Tolerância de atraso
--  A profissional define quantos minutos espera a cliente (0 = não usa).
--  A regra aparece no link de agendamento e nas mensagens de confirmação.
--  Pode rodar mais de uma vez.
-- =====================================================================
alter table empresas add column if not exists tolerancia_atraso smallint not null default 0;
alter table empresas drop constraint if exists empresas_tolerancia_atraso_check;
alter table empresas add constraint empresas_tolerancia_atraso_check check (tolerancia_atraso between 0 and 60);

-- link do studio passa a informar a tolerância
do $$
declare d text;
begin
  d := pg_get_functiondef('public.link_studio(text)'::regprocedure);
  if position('tolerancia_atraso' in d) = 0 then
    d := replace(d, '''antecedencia_min'', e.antecedencia_min,', '''antecedencia_min'', e.antecedencia_min, ''tolerancia_atraso'', e.tolerancia_atraso,');
    if position('tolerancia_atraso' in d) = 0 then raise exception 'link_studio: ponto de inserção não encontrado'; end if;
    execute d;
  end if;
end $$;
