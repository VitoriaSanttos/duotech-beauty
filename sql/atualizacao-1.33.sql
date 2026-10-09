-- =====================================================================
--  DuoTech Beauty — atualização 1.33
--  Horário relâmpago sem desconto: só avisar que vagou horário.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.32.)
-- =====================================================================
set client_min_messages = warning;

alter table relampago drop constraint if exists relampago_desconto_pct_check;
alter table relampago add constraint relampago_desconto_pct_check check (desconto_pct between 0 and 90);

-- anotação do agendamento: "Horário vago" quando não tem desconto
do $$ declare d text;
begin
  d := pg_get_functiondef('link_agendar'::regproc);
  if position('Horário vago' in d) = 0 then
    d := replace(d, $r$'⚡ Relâmpago -' || r.desconto_pct || '%'$r$,
      $r$case when r.desconto_pct > 0 then '⚡ Relâmpago -' || r.desconto_pct || '%' else '⚡ Horário vago' end$r$);
    execute d;
  end if;
end $$;
