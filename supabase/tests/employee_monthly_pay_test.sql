-- Pagamento mensal na Equipe: isolamento entre empresas, papéis, recorrência criada pela Equipe e
-- fechamento de horas recusado para quem recebe por mês. Transação com ROLLBACK.
\set ON_ERROR_STOP on
begin;
set local timezone = 'America/Sao_Paulo';

insert into auth.users (id, email, aud, role, instance_id, email_confirmed_at, raw_user_meta_data) values
  ('e7700000-0000-4000-8000-000000000001', 'pay-owner-a@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('e7700000-0000-4000-8000-000000000002', 'pay-member-a@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('e7700000-0000-4000-8000-000000000003', 'pay-owner-b@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}');
insert into public.companies (id, name, slug, created_by) values
  ('e770c000-0000-4000-8000-00000000000a', 'Folha A', 'folha-a', 'e7700000-0000-4000-8000-000000000001'),
  ('e770c000-0000-4000-8000-00000000000b', 'Folha B', 'folha-b', 'e7700000-0000-4000-8000-000000000003');
insert into public.company_members (company_id, user_id, role) values
  ('e770c000-0000-4000-8000-00000000000a', 'e7700000-0000-4000-8000-000000000001', 'owner'),
  ('e770c000-0000-4000-8000-00000000000a', 'e7700000-0000-4000-8000-000000000002', 'member'),
  ('e770c000-0000-4000-8000-00000000000b', 'e7700000-0000-4000-8000-000000000003', 'owner');
-- Recorrência feita à mão na B, para tentar ligar pela A.
insert into public.expense_templates (id, company_id, description, category_id, amount_cents, day_of_month, starts_on)
select 'e770d000-0000-4000-8000-00000000000b', 'e770c000-0000-4000-8000-00000000000b', 'Aluguel B', id, 100000, 5, current_date
from public.expense_categories where company_id = 'e770c000-0000-4000-8000-00000000000b' limit 1;

set local role authenticated;

-- Member da A não salva.
select set_config('request.jwt.claims', '{"sub":"e7700000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  perform public.save_employee('e770c000-0000-4000-8000-00000000000a', null, '{"name":"Do member"}'::jsonb);
  raise exception 'FALHA folha: member salvou' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;

select set_config('request.jwt.claims', '{"sub":"e7700000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  v_co uuid := 'e770c000-0000-4000-8000-00000000000a';
  v_id uuid;
  v_pj uuid;
  v_tpl public.expense_templates;
  v_details public.employee_payment_details;
  n integer;
begin
  -- Owner da A não salva na B.
  begin
    perform public.save_employee('e770c000-0000-4000-8000-00000000000b', null, '{"name":"Invasor"}'::jsonb);
    raise exception 'FALHA folha: salvou na B' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;

  -- CLT com salário: custo por hora calculado e recorrência da Equipe, na categoria de funcionários.
  v_id := public.save_employee(v_co, null, jsonb_build_object(
    'name', 'Ana', 'active', true, 'contract_type', 'clt',
    'monthly_pay_cents', 220000, 'charges_percent', 36.5, 'monthly_hours', 220, 'pay_day', 28, 'hourly_pay_cents', 5000));
  select * into v_details from public.employee_payment_details where employee_id = v_id;
  if v_details.hourly_cost_cents <> 1365 then raise exception 'FALHA folha: custo/h % (esperado 1365)', v_details.hourly_cost_cents; end if;
  if v_details.hourly_pay_cents <> 0 then raise exception 'FALHA folha: mensal com valor por hora a pagar'; end if;
  select * into v_tpl from public.expense_templates where employee_id = v_id and team_managed and deleted_at is null;
  if v_tpl.id is null or v_tpl.amount_cents <> 220000 or v_tpl.day_of_month <> 28 or not v_tpl.active then
    raise exception 'FALHA folha: recorrência não criada como esperado';
  end if;
  if (select system_key from public.expense_categories where id = v_tpl.category_id) <> 'payroll' then
    raise exception 'FALHA folha: categoria da CLT não é a de funcionários';
  end if;

  -- O lançamento do mês sai na hora (dia 28 ainda não chegou, salvo nos dias 29 a 31).
  if extract(day from current_date) <= 10 then
    select count(*) into n from public.expenses e
    join public.expense_installments i on i.expense_id = e.id and i.deleted_at is null
    where e.template_id = v_tpl.id and e.deleted_at is null and e.amount_cents = 220000 and i.amount_cents = 220000
      and e.expense_date = date_trunc('month', current_date)::date + 27;
    if n <> 1 then raise exception 'FALHA folha: salário do mês não lançado na hora'; end if;
  end if;

  -- Sem dizer como paga, o salário novo fica a pagar (não aparece pago antes da baixa).
  if extract(day from current_date) <= 10 and exists (
    select 1 from public.expenses e join public.expense_installments i on i.expense_id = e.id
    where e.template_id = v_tpl.id and i.paid_on is not null
  ) then
    raise exception 'FALHA folha: salário que se marca quando pagar já saiu pago';
  end if;

  -- Mudou o salário: a mesma recorrência muda, sem criar outra.
  perform public.save_employee(v_co, v_id, jsonb_build_object(
    'name', 'Ana Souza', 'active', true, 'contract_type', 'clt', 'monthly_pay_cents', 250000, 'pay_day', 10));
  select count(*) into n from public.expense_templates where employee_id = v_id and deleted_at is null;
  if n <> 1 then raise exception 'FALHA folha: % recorrências depois de mudar o salário', n; end if;
  select * into v_tpl from public.expense_templates where employee_id = v_id and team_managed;
  if v_tpl.amount_cents <> 250000 or v_tpl.day_of_month <> 10 or v_tpl.description <> 'Salário — Ana Souza' then
    raise exception 'FALHA folha: recorrência não acompanhou a mudança';
  end if;
  if (select monthly_hours from public.employee_payment_details where employee_id = v_id) <> 220 then
    raise exception 'FALHA folha: horas por mês não assumiu 220';
  end if;
  -- O lançamento do mês, que ainda não venceu, acompanha o valor, o dia e o nome.
  if extract(day from current_date) <= 10 then
    select count(*) into n from public.expenses e
    join public.expense_installments i on i.expense_id = e.id and i.deleted_at is null
    where e.template_id = v_tpl.id and e.deleted_at is null and e.amount_cents = 250000 and i.amount_cents = 250000
      and e.expense_date = date_trunc('month', current_date)::date + 9 and i.due_date = e.expense_date
      and e.description = 'Salário — Ana Souza';
    if n <> 1 then raise exception 'FALHA folha: lançamento do mês não acompanhou o salário'; end if;
  end if;

  -- Débito automático: o lançamento do mês que ainda não venceu passa a contar como pago no dia.
  perform public.save_employee(v_co, v_id, jsonb_build_object(
    'name', 'Ana Souza', 'active', true, 'contract_type', 'clt', 'monthly_pay_cents', 250000, 'pay_day', 10, 'auto_pay', true));
  if not (select auto_pay from public.expense_templates where id = v_tpl.id) then raise exception 'FALHA folha: débito automático não gravado'; end if;
  if extract(day from current_date) <= 10 and not exists (
    select 1 from public.expenses e join public.expense_installments i on i.expense_id = e.id and i.deleted_at is null
    where e.template_id = v_tpl.id and e.deleted_at is null and i.paid_on = e.expense_date
  ) then
    raise exception 'FALHA folha: débito automático sem o pagamento marcado no dia';
  end if;

  -- Desativou a pessoa: a recorrência para.
  perform public.save_employee(v_co, v_id, jsonb_build_object(
    'name', 'Ana Souza', 'active', false, 'contract_type', 'clt', 'monthly_pay_cents', 250000, 'pay_day', 10));
  if (select active from public.expense_templates where id = v_tpl.id) then raise exception 'FALHA folha: inativa com recorrência ativa'; end if;
  if extract(day from current_date) <= 10 and exists (
    select 1 from public.expenses where template_id = v_tpl.id and deleted_at is null
      and template_month = date_trunc('month', current_date)::date
  ) then
    raise exception 'FALHA folha: inativa com o salário do mês ainda lançado';
  end if;

  -- PJ com valor fixo: categoria de prestadores; fechar as horas é recusado.
  v_pj := public.save_employee(v_co, null, jsonb_build_object(
    'name', 'Beto', 'active', true, 'contract_type', 'pj', 'monthly_pay_cents', 440000, 'monthly_hours', 176, 'pay_day', 5));
  if (select hourly_cost_cents from public.employee_payment_details where employee_id = v_pj) <> 2500 then
    raise exception 'FALHA folha: custo/h do PJ';
  end if;
  if (select c.system_key from public.expense_templates t join public.expense_categories c on c.id = t.category_id
      where t.employee_id = v_pj and t.team_managed) <> 'contractors' then
    raise exception 'FALHA folha: categoria do PJ não é a de prestadores';
  end if;
  begin
    perform public.close_contractor_month(v_co, v_pj, date_trunc('month', current_date)::date);
    raise exception 'FALHA folha: fechou horas de quem recebe por mês' using errcode = 'MN999';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%valor fixo por mês%' then raise; end if;
  end;

  -- Passou a receber por hora: a recorrência para e o valor por hora volta.
  perform public.save_employee(v_co, v_pj, jsonb_build_object(
    'name', 'Beto', 'active', true, 'contract_type', 'pj', 'hourly_pay_cents', 6000));
  if (select active from public.expense_templates where employee_id = v_pj and team_managed) then
    raise exception 'FALHA folha: por hora com recorrência ativa';
  end if;
  select * into v_details from public.employee_payment_details where employee_id = v_pj;
  if v_details.monthly_pay_cents is not null or v_details.pay_day is not null or v_details.hourly_pay_cents <> 6000 then
    raise exception 'FALHA folha: dados mensais ficaram ao passar para por hora';
  end if;

  -- Valor mensal com valor por hora a pagar é recusado pelo banco (pagaria em dobro).
  begin
    update public.employee_payment_details set monthly_pay_cents = 100000, monthly_hours = 220, pay_day = 5, hourly_pay_cents = 5000
    where employee_id = v_pj;
    raise exception 'FALHA folha: aceitou mensal com valor por hora' using errcode = 'MN999';
  exception when check_violation then null; end;

  -- Recorrência de outra empresa não pode ser ligada.
  begin
    perform public.save_employee(v_co, v_pj, jsonb_build_object(
      'name', 'Beto', 'active', true, 'contract_type', 'pj', 'monthly_pay_cents', 440000, 'pay_day', 5),
      'e770d000-0000-4000-8000-00000000000b');
    raise exception 'FALHA folha: ligou recorrência da B' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
end $$;

-- Recorrência que já existia fica em débito automático (como antes); a feita à mão que se marca
-- quando pagar gera o lançamento a pagar.
do $$
declare
  v_co uuid := 'e770c000-0000-4000-8000-00000000000a';
  v_cat uuid := (select id from public.expense_categories where company_id = 'e770c000-0000-4000-8000-00000000000a' limit 1);
  v_auto uuid;
  v_manual uuid;
  v_month date := date_trunc('month', current_date)::date;
begin
  insert into public.expense_templates (company_id, description, category_id, amount_cents, day_of_month, starts_on)
  values (v_co, 'Internet', v_cat, 15000, 28, v_month) returning id into v_auto;
  insert into public.expense_templates (company_id, description, category_id, amount_cents, day_of_month, starts_on, auto_pay)
  values (v_co, 'Aluguel', v_cat, 200000, 28, v_month, false) returning id into v_manual;
  perform public.generate_expenses_now(v_co, current_date);
  if (select i.paid_on from public.expenses e join public.expense_installments i on i.expense_id = e.id where e.template_id = v_auto) is null then
    raise exception 'FALHA folha: débito automático gerado a pagar';
  end if;
  if (select i.paid_on from public.expenses e join public.expense_installments i on i.expense_id = e.id where e.template_id = v_manual) is not null then
    raise exception 'FALHA folha: marcar quando pagar gerado como pago';
  end if;
end $$;

-- Ligar uma recorrência feita à mão: ela vira a da Equipe, sem criar outra; a antiga da Equipe sai.
do $$
declare
  v_co uuid := 'e770c000-0000-4000-8000-00000000000a';
  v_pj uuid := (select id from public.employees where company_id = 'e770c000-0000-4000-8000-00000000000a' and name = 'Beto');
  v_manual uuid;
  n integer;
begin
  insert into public.expense_templates (company_id, description, category_id, amount_cents, employee_id, day_of_month, starts_on)
  select v_co, 'Pagamento Beto (à mão)', id, 400000, v_pj, 5, current_date
  from public.expense_categories where company_id = v_co limit 1
  returning id into v_manual;
  perform public.save_employee(v_co, v_pj, jsonb_build_object(
    'name', 'Beto', 'active', true, 'contract_type', 'pj', 'monthly_pay_cents', 440000, 'pay_day', 5), v_manual);
  select count(*) into n from public.expense_templates where employee_id = v_pj and deleted_at is null;
  if n <> 1 then raise exception 'FALHA folha: % recorrências ativas depois de ligar', n; end if;
  if not (select team_managed and active and amount_cents = 440000 from public.expense_templates where id = v_manual) then
    raise exception 'FALHA folha: a ligada não virou a da Equipe';
  end if;
end $$;

-- Owner da B não vê a equipe nem as recorrências da A.
select set_config('request.jwt.claims', '{"sub":"e7700000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.employee_payment_details where company_id = 'e770c000-0000-4000-8000-00000000000a') then
    raise exception 'FALHA folha: B leu pagamento da A';
  end if;
  if exists (select 1 from public.expense_templates where company_id = 'e770c000-0000-4000-8000-00000000000a') then
    raise exception 'FALHA folha: B leu recorrências da A';
  end if;
end $$;
rollback;
\echo 'Pagamento mensal da equipe: OK'
