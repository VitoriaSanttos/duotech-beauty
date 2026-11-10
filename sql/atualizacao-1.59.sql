-- =====================================================================
-- DuoTech Beauty · atualização 1.59 · plano "Pro + Equipe"
-- Rode no Supabase → SQL Editor. Pode rodar mais de uma vez.
--  1) O plano "dupla" passa a se chamar "Pro + Equipe" (o id continua dupla).
--  2) pagina_publica() passa a mandar também o preço do Pro + Equipe
--     (o site mostra o preço que estiver no banco).
-- =====================================================================
update planos set nome = 'Pro + Equipe', ordem = 4 where id = 'dupla';

create or replace function public.pagina_publica()
 returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare cfg plataforma_config; usadas int; b planos; p planos; d planos; q planos;
begin
  select * into cfg from plataforma_config where id = 1;
  select count(*) into usadas from empresas where lancamento;
  select * into b from planos where id = 'basico';
  select * into p from planos where id = 'pro';
  select * into d from planos where id = 'diamante';
  select * into q from planos where id = 'dupla';
  return jsonb_build_object(
    'whatsapp', cfg.whatsapp, 'demo_slug', cfg.demo_slug,
    'basico', jsonb_build_object('nome', b.nome, 'preco', b.preco, 'preco_anual', b.preco_anual),
    'pro', jsonb_build_object('nome', p.nome, 'preco', p.preco, 'preco_anual', p.preco_anual),
    'diamante', jsonb_build_object('nome', d.nome, 'preco', d.preco, 'preco_anual', d.preco_anual, 'liberado', coalesce(cfg.pro_liberado, false)),
    'dupla', case when q.id is null then null else jsonb_build_object('nome', q.nome, 'preco', q.preco, 'preco_anual', q.preco_anual) end,
    'oferta', case when coalesce(cfg.lanc_ativo, false) and cfg.lanc_vagas > usadas then jsonb_build_object(
      'preco', cfg.lanc_preco, 'preco_diamante', cfg.lanc_preco_diamante, 'meses', cfg.lanc_meses,
      'vagas_restantes', cfg.lanc_vagas - usadas, 'vagas', cfg.lanc_vagas) else null end
  );
end $function$;

-- 3) escolher_plano aceita o studio (p_empresa) quando quem troca é a DuoTech
--    (super), entrando no studio pelo /super. Para a dona do studio, nada muda.
drop function if exists public.escolher_plano(text);
create or replace function public.escolher_plano(p_plano text, p_empresa uuid default null)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare eid uuid := minha_empresa();
begin
  if p_empresa is not null and sou_super() then eid := p_empresa; end if;
  if eid is null and sou_super() then
    raise exception 'Pela conta da DuoTech, troque o plano em Super → Editar studio → Plano.';
  end if;
  if eid is null then raise exception 'Studio não encontrado para trocar o plano.'; end if;
  if not exists (select 1 from planos where id = p_plano and ativo) then raise exception 'Plano inválido'; end if;
  if p_plano = 'diamante' and not coalesce((select pro_liberado from plataforma_config where id = 1), false)
     and (select plano_id from empresas where id = eid) <> 'diamante' then
    raise exception 'O Diamante chega em breve. Por enquanto, escolha o Pro.';
  end if;
  perform set_config('duotech.liberar', '1', true);
  update empresas set plano_id = p_plano where id = eid;
  return jsonb_build_object('ok', true, 'plano', p_plano);
end $function$;
revoke all on function public.escolher_plano(text, uuid) from public, anon;
grant execute on function public.escolher_plano(text, uuid) to authenticated, service_role;

-- 4) Preços: Diamante (1 profissional, com IA) R$ 64,90 · Pro + Equipe (2 profissionais) R$ 89,90.
--    O Diamante não tem Equipe (equipe é só do Pro + Equipe).
update planos set preco = 64.90, preco_anual = 649.00, recursos = (recursos - 'equipe') || '{"max_profissionais": 1}'::jsonb where id = 'diamante';
