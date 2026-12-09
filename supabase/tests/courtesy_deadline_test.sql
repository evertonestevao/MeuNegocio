-- Cortesia com prazo: nasce com o último dia, dá acesso até ele, pausa no dia seguinte, vale uma vez por
-- proprietário, entra no aviso de 2 dias, prorroga e encerra. Roda em transação com ROLLBACK.
--
-- Uso: psql -f supabase/tests/courtesy_deadline_test.sql (com o Supabase local de pé).

\set ON_ERROR_STOP on
begin;
insert into auth.users (id,email,aud,role,instance_id,email_confirmed_at,raw_user_meta_data) values
 ('a2000000-0000-4000-8000-000000000001','cor-owner@test.local','authenticated','authenticated','00000000-0000-0000-0000-000000000000',now(),'{}');
insert into public.companies (id,name,slug,created_by) values
 ('a2c00000-0000-4000-8000-000000000001','Cortesia Co','cor-co','a2000000-0000-4000-8000-000000000001'),
 ('a2c00000-0000-4000-8000-000000000002','Cortesia Co 2','cor-co-2','a2000000-0000-4000-8000-000000000001');
insert into public.company_members (company_id,user_id,role) values
 ('a2c00000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','owner'),
 ('a2c00000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000001','owner');

-- Plano de cortesia de 14 dias, com os recursos do Mensal.
insert into public.plans (code, name, price_cents, extra_seat_price_cents, features, payment_methods, trial_days, billing_interval, is_public, courtesy_days)
select 'cortesia-teste-14', 'Cortesia 14', 0, 0, features, payment_methods, 0, 'month', false, 14
from public.plans where code = 'pro';

do $$
declare
  v_plan uuid;
  v_pro uuid;
  v_sub public.subscriptions;
  v_terms record;
  v_n int;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_co uuid := 'a2c00000-0000-4000-8000-000000000001';
  v_co2 uuid := 'a2c00000-0000-4000-8000-000000000002';
  v_owner uuid := 'a2000000-0000-4000-8000-000000000001';
begin
  select id into v_plan from public.plans where code = 'cortesia-teste-14';
  select id into v_pro from public.plans where code = 'pro';
  insert into public.plan_access_emails (plan_id, email) values (v_plan, 'cor-owner@test.local');

  -- 1. dias de cortesia só no plano sem cobrança
  begin
    update public.plans set courtesy_days = 10 where id = v_pro;
    raise exception 'FALHOU: plano pago aceitou dias de cortesia';
  exception when check_violation then null; end;
  perform public.admin_set_plan_courtesy_days(v_pro, 10, null);
  assert (select courtesy_days from public.plans where id = v_pro) is null, 'plano pago deveria ficar sem cortesia';

  -- 2. ativa: último dia = hoje + 14, sem renovar, marcada como cortesia
  v_sub := public.activate_pilot_plan(v_co, v_plan, v_owner);
  assert v_sub.is_courtesy and not v_sub.renews and v_sub.status = 'active', 'cortesia com prazo errada';
  assert public.courtesy_last_day(v_sub.current_period_end) = v_today + 14, 'último dia deveria ser hoje + 14';
  assert v_sub.current_period_end = ((v_today + 15)::timestamp at time zone 'America/Sao_Paulo'), 'fim deveria ser a meia-noite depois do último dia';
  select * into v_terms from public.company_plan_terms(v_co);
  assert (v_terms.features->>'work_orders') = 'true', 'cortesia deveria dar os recursos do plano';

  -- 3. aviso de 2 dias: só quando o último dia é daqui a 2 dias
  select count(*) into v_n from public.courtesy_ending_notices(2) where subscription_id = v_sub.id;
  assert v_n = 0, 'não deveria avisar com 14 dias pela frente';
  select count(*) into v_n from public.courtesy_ending_notices(14) where subscription_id = v_sub.id and owner_email = 'cor-owner@test.local' and ends_on = v_today + 14;
  assert v_n = 1, 'deveria avisar o proprietário com o último dia';
  select count(*) into v_n from public.trial_ending_notices(14) where subscription_id = v_sub.id;
  assert v_n = 0, 'cortesia não é teste grátis';
  perform public.mark_trial_ending_notified(v_sub.id);
  select count(*) into v_n from public.courtesy_ending_notices(14) where subscription_id = v_sub.id;
  assert v_n = 0, 'avisada não entra de novo';

  -- 4. prorroga 7 dias a partir do último dia, e o aviso volta a valer para o prazo novo
  v_sub := public.extend_courtesy(v_co, 7);
  assert public.courtesy_last_day(v_sub.current_period_end) = v_today + 21, 'prorrogar deveria somar 7 ao último dia';
  assert v_sub.trial_ending_notified_at is null, 'prorrogar deveria liberar o aviso de novo';
  begin
    perform public.extend_courtesy(v_co, 0);
    raise exception 'FALHOU: prorrogou 0 dias';
  exception when sqlstate '22023' then null; end;

  -- 5. vencida (o último dia foi ontem): acesso pausa sozinho
  update public.subscriptions set current_period_end = public.courtesy_period_end(v_today - 1) where id = v_sub.id;
  select * into v_terms from public.company_plan_terms(v_co);
  assert (v_terms.features->>'work_orders') = 'false', 'vencida deveria voltar aos limites do free';

  -- 6. vale uma vez por proprietário: nem nesta empresa nem em outra dele
  begin
    perform public.activate_pilot_plan(v_co, v_plan, v_owner);
    raise exception 'FALHOU: reativou a cortesia';
  exception when others then if sqlerrm = 'courtesy_used' then null; else raise; end if; end;
  begin
    perform public.activate_pilot_plan(v_co2, v_plan, v_owner);
    raise exception 'FALHOU: ativou a cortesia de novo em outra empresa do mesmo dono';
  exception when others then if sqlerrm = 'courtesy_used' then null; else raise; end if; end;
  select count(*) into v_n from public.owner_used_courtesy_plans(v_co2) as used(plan_id) where plan_id = v_plan;
  assert v_n = 1, 'o plano usado deveria aparecer para as empresas do mesmo dono';

  -- 7. vencida, o super admin prorroga: volta a ter acesso, contando de hoje
  v_sub := public.extend_courtesy(v_co, 7);
  assert public.courtesy_last_day(v_sub.current_period_end) = v_today + 6, 'vencida: 7 dias a partir de hoje';
  select * into v_terms from public.company_plan_terms(v_co);
  assert (v_terms.features->>'work_orders') = 'true', 'prorrogada deveria voltar a ter acesso';

  -- 8. encerra antes: vai para o histórico, sem acesso, e-mail fora da lista
  perform public.end_pilot_plan(v_co, v_owner);
  select count(*) into v_n from public.subscriptions where company_id = v_co and deleted_at is null;
  assert v_n = 0, 'encerrada não deveria ficar viva';
  select count(*) into v_n from public.plan_access_emails where plan_id = v_plan;
  assert v_n = 0, 'e-mail deveria sair da lista';
  begin
    perform public.extend_courtesy(v_co, 7);
    raise exception 'FALHOU: prorrogou cortesia encerrada';
  exception when sqlstate 'P0002' then null; end;
end $$;

-- 9. cortesia aberta a todos (com prazo): só para quem nunca usou o sistema; sem prazo não ativa
insert into auth.users (id,email,aud,role,instance_id,email_confirmed_at,raw_user_meta_data) values
 ('a2000000-0000-4000-8000-000000000002','cor-novo@test.local','authenticated','authenticated','00000000-0000-0000-0000-000000000000',now(),'{}'),
 ('a2000000-0000-4000-8000-000000000003','cor-veterano@test.local','authenticated','authenticated','00000000-0000-0000-0000-000000000000',now(),'{}');
insert into public.companies (id,name,slug,created_by) values
 ('a2c00000-0000-4000-8000-000000000003','Novo Co','cor-novo','a2000000-0000-4000-8000-000000000002'),
 ('a2c00000-0000-4000-8000-000000000004','Veterano Co','cor-veterano','a2000000-0000-4000-8000-000000000003');
insert into public.company_members (company_id,user_id,role) values
 ('a2c00000-0000-4000-8000-000000000003','a2000000-0000-4000-8000-000000000002','owner'),
 ('a2c00000-0000-4000-8000-000000000004','a2000000-0000-4000-8000-000000000003','owner');
insert into public.plans (code, name, price_cents, extra_seat_price_cents, features, payment_methods, trial_days, billing_interval, is_public, courtesy_days)
select 'cortesia-publica-7', 'Cortesia pública', 0, 0, features, payment_methods, 0, 'month', true, 7 from public.plans where code = 'pro';
-- O veterano já teve um teste (vencido).
insert into public.subscriptions (company_id, plan_id, status, current_period_start, current_period_end, renews)
select 'a2c00000-0000-4000-8000-000000000004', id, 'trialing', now() - interval '20 days', now() - interval '13 days', false from public.plans where code = 'pro';

do $$
declare v_plan uuid; v_sub public.subscriptions;
begin
  select id into v_plan from public.plans where code = 'cortesia-publica-7';
  -- quem nunca usou ativa sem estar na lista
  v_sub := public.activate_pilot_plan('a2c00000-0000-4000-8000-000000000003', v_plan, 'a2000000-0000-4000-8000-000000000002');
  assert v_sub.is_courtesy and public.courtesy_last_day(v_sub.current_period_end) = (now() at time zone 'America/Sao_Paulo')::date + 7, 'cortesia pública errada';
  -- quem já usou o sistema não ativa
  begin
    perform public.activate_pilot_plan('a2c00000-0000-4000-8000-000000000004', v_plan, 'a2000000-0000-4000-8000-000000000003');
    raise exception 'FALHOU: veterano ativou a cortesia pública';
  exception when others then if sqlerrm = 'courtesy_not_eligible' then null; else raise; end if; end;
  -- na lista do plano, o veterano ativa
  insert into public.plan_access_emails (plan_id, email) values (v_plan, 'cor-veterano@test.local');
  perform public.activate_pilot_plan('a2c00000-0000-4000-8000-000000000004', v_plan, 'a2000000-0000-4000-8000-000000000003');
  -- público sem prazo não ativa
  update public.plans set courtesy_days = null where id = v_plan;
  begin
    perform public.activate_pilot_plan('a2c00000-0000-4000-8000-000000000003', v_plan, 'a2000000-0000-4000-8000-000000000002');
    raise exception 'FALHOU: ativou plano público sem prazo';
  exception when sqlstate 'P0002' then null; end;
end $$;

-- 10. as funções novas não respondem ao usuário logado nem ao anônimo
do $$
declare v_fn text;
begin
  foreach v_fn in array array[
    'public.extend_courtesy(uuid, integer)',
    'public.owner_used_courtesy_plans(uuid)',
    'public.courtesy_ending_notices(integer)',
    'public.admin_set_plan_courtesy_days(uuid, integer, uuid)'
  ] loop
    assert not has_function_privilege('authenticated', v_fn, 'execute'), v_fn || ' não deveria ser de authenticated';
    assert not has_function_privilege('anon', v_fn, 'execute'), v_fn || ' não deveria ser de anon';
    assert has_function_privilege('service_role', v_fn, 'execute'), v_fn || ' deveria ser de service_role';
  end loop;
end $$;

select 'courtesy_deadline_test: OK' as resultado;
rollback;
