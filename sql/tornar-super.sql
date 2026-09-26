-- =====================================================================
--  Transformar o SEU login em "dona da plataforma" (super)
--  1) Supabase > Authentication > Users > Add user > Create new user
--     (seu e-mail + senha, marque "Auto Confirm User")
--  2) Troque o e-mail abaixo pelo seu e clique Run
-- =====================================================================
insert into perfis (id, empresa_id, tipo, nome, email)
select id, null, 'super', 'DuoTech', email
from auth.users
where email = 'SEU-EMAIL@gmail.com'
on conflict (id) do update set tipo = 'super', empresa_id = null, ativo = true;

-- confira: deve aparecer 1 linha com tipo = super
select id, tipo, nome, email from perfis where tipo = 'super';
