-- =====================================================================
--  DuoTech Beauty — atualização 1.5
--  Plano Pro "Em breve": os studios só conseguem escolher o Pro
--  depois que você liberar em /super → Meu Pix e planos.
--  NÃO apaga nada. Pode rodar mais de uma vez.
-- =====================================================================
set client_min_messages = warning;

alter table plataforma_config add column if not exists pro_liberado boolean not null default false;

create or replace function escolher_plano(p_plano text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa();
begin
  if eid is null or not exists (select 1 from planos where id = p_plano and ativo) then raise exception 'Plano inválido'; end if;
  if p_plano = 'pro' and not coalesce((select pro_liberado from plataforma_config where id = 1), false) then
    raise exception 'O plano Pro chega em breve. Por enquanto, escolha o Básico.';
  end if;
  perform set_config('duotech.liberar', '1', true);
  update empresas set plano_id = p_plano where id = eid;
  return jsonb_build_object('ok', true, 'plano', p_plano);
end $$;

-- FIM da atualização 1.5
