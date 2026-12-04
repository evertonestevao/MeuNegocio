-- Como paga cada recorrência: "Débito automático" (conta como pago sozinho no dia) ou "Eu marco quando
-- pagar" (o lançamento entra em A pagar e fica atrasado se passar do dia sem baixa). As recorrências
-- que já existem ficam em débito automático, que era o comportamento de antes; a tela começa as novas
-- em "Eu marco quando pagar". Sem tabela nova: a coluna entra numa tabela com company_id e RLS.

alter table public.expense_templates
  add column auto_pay boolean not null default true;

-- Parcela automática do gasto lançado sem parcelas. Gerado por recorrência: pago na data só no débito
-- automático; senão, a pagar. O resto como antes (o que não é pontual, ou tem data até hoje, já pago).
create or replace function public.expense_default_installment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auto boolean;
begin
  if coalesce(current_setting('app.expense_installments_manual', true), '') = 'on' then
    return new;
  end if;
  if new.template_id is not null then
    select auto_pay into v_auto from public.expense_templates where id = new.template_id;
  end if;
  insert into public.expense_installments (company_id, expense_id, number, due_date, amount_cents, paid_on)
  values (
    new.company_id, new.id, 1, new.expense_date, new.amount_cents,
    case
      when new.template_id is not null and not coalesce(v_auto, true) then null
      when new.kind <> 'one_off' or new.expense_date <= public.company_today(new.company_id) then new.expense_date
    end
  );
  return new;
end;
$$;

revoke execute on function public.expense_default_installment() from public, anon, authenticated;

create or replace function public.sync_team_template_month(p_company_id uuid, p_template_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public.company_today(p_company_id);
  v_month date := date_trunc('month', public.company_today(p_company_id))::date;
  v_template public.expense_templates;
  v_expense public.expenses;
  v_date date;
begin
  select * into v_template from public.expense_templates
  where id = p_template_id and company_id = p_company_id and team_managed;
  if not found then return; end if;

  select * into v_expense from public.expenses
  where company_id = p_company_id and template_id = p_template_id and template_month = v_month
  for update;

  if not found then
    -- Ainda não gerado neste mês: gera agora, como o job faria de madrugada (só se estiver em vigor).
    if v_template.active and v_template.deleted_at is null then
      perform public.generate_month_expenses(p_company_id, v_today);
    end if;
    return;
  end if;

  -- Excluído à mão ou já vencido: não mexe.
  if v_expense.deleted_at is not null or v_expense.expense_date < v_today then return; end if;

  if not v_template.active or v_template.deleted_at is not null then
    update public.expenses set deleted_at = now() where id = v_expense.id;
    update public.expense_installments set deleted_at = now()
    where expense_id = v_expense.id and company_id = p_company_id and deleted_at is null;
    return;
  end if;

  v_date := v_month + (v_template.day_of_month - 1);
  update public.expenses
  set amount_cents = v_template.amount_cents,
      expense_date = v_date,
      description = v_template.description,
      category_id = v_template.category_id
  where id = v_expense.id;
  -- Lançamento gerado tem uma parcela.
  -- Débito automático: pago na data. Eu marco quando pagar: fica a pagar, salvo a baixa já dada.
  update public.expense_installments
  set amount_cents = v_template.amount_cents,
      due_date = v_date,
      paid_on = case
        when v_template.auto_pay then v_date
        when paid_on is not null and paid_on <= v_today then paid_on
        else null
      end
  where expense_id = v_expense.id and company_id = p_company_id and deleted_at is null;
end;
$$;

revoke execute on function public.sync_team_template_month(uuid, uuid) from public, anon, authenticated;

create or replace function public.save_employee(
  p_company_id uuid,
  p_employee_id uuid,
  p_data jsonb,
  p_link_template_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee_id uuid := p_employee_id;
  v_name text := btrim(p_data ->> 'name');
  v_active boolean := coalesce((p_data ->> 'active')::boolean, true);
  v_contract text := coalesce(p_data ->> 'contract_type', 'clt');
  v_monthly integer := nullif(p_data ->> 'monthly_pay_cents', '')::integer;
  v_charges numeric := nullif(p_data ->> 'charges_percent', '')::numeric;
  v_hours integer := nullif(p_data ->> 'monthly_hours', '')::integer;
  v_day integer := nullif(p_data ->> 'pay_day', '')::integer;
  v_hourly_cost integer := coalesce(nullif(p_data ->> 'hourly_cost_cents', '')::integer, 0);
  v_hourly_pay integer := coalesce(nullif(p_data ->> 'hourly_pay_cents', '')::integer, 0);
  -- Como paga: débito automático (pago sozinho no dia) ou a pessoa marca quando pagar (padrão).
  v_auto_pay boolean := coalesce((p_data ->> 'auto_pay')::boolean, false);
  v_template uuid;
  v_category uuid;
  v_description text;
  v_today date;
  v_starts date;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Sem permissão para editar a equipe' using errcode = '42501';
  end if;

  if v_monthly is not null then
    if v_hours is null then v_hours := 220; end if;
    if v_day is null then
      raise exception 'Informe o dia do pagamento.' using errcode = 'P0001';
    end if;
    -- O custo por hora sai do valor mensal com os encargos; não há valor por hora a pagar.
    v_hourly_cost := round(v_monthly * (1 + coalesce(v_charges, 0) / 100) / v_hours);
    v_hourly_pay := 0;
  else
    v_charges := null;
    v_hours := null;
    v_day := null;
  end if;

  if v_employee_id is null then
    insert into public.employees (company_id, name, job_title, active, user_id)
    values (p_company_id, v_name, nullif(p_data ->> 'job_title', ''), v_active, nullif(p_data ->> 'user_id', '')::uuid)
    returning id into v_employee_id;
  else
    update public.employees
    set name = v_name,
        job_title = nullif(p_data ->> 'job_title', ''),
        active = v_active,
        user_id = nullif(p_data ->> 'user_id', '')::uuid
    where id = v_employee_id and company_id = p_company_id and deleted_at is null;
    if not found then
      raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
    end if;
  end if;

  insert into public.employee_payment_details (
    employee_id, company_id, phone, contract_type, hourly_cost_cents, hourly_pay_cents, legal_name, tax_id, pix_key,
    monthly_pay_cents, charges_percent, monthly_hours, pay_day
  )
  values (
    v_employee_id, p_company_id, nullif(p_data ->> 'phone', ''), v_contract, v_hourly_cost, v_hourly_pay,
    nullif(p_data ->> 'legal_name', ''), nullif(p_data ->> 'tax_id', ''), nullif(p_data ->> 'pix_key', ''),
    v_monthly, v_charges, v_hours, v_day
  )
  on conflict (employee_id) do update
  set phone = excluded.phone,
      contract_type = excluded.contract_type,
      hourly_cost_cents = excluded.hourly_cost_cents,
      hourly_pay_cents = excluded.hourly_pay_cents,
      legal_name = excluded.legal_name,
      tax_id = excluded.tax_id,
      pix_key = excluded.pix_key,
      monthly_pay_cents = excluded.monthly_pay_cents,
      charges_percent = excluded.charges_percent,
      monthly_hours = excluded.monthly_hours,
      pay_day = excluded.pay_day;

  select id into v_template
  from public.expense_templates
  where company_id = p_company_id and employee_id = v_employee_id and team_managed and deleted_at is null
  for update;

  if v_monthly is null then
    -- Sem valor mensal (passou a receber por hora, ou o salário foi apagado): a recorrência para.
    if v_template is not null then
      update public.expense_templates set active = false where id = v_template;
      perform public.sync_team_template_month(p_company_id, v_template);
    end if;
    return v_employee_id;
  end if;

  select id into v_category
  from public.expense_categories
  where company_id = p_company_id
    and system_key = case when v_contract = 'clt' then 'payroll' else 'contractors' end
    and deleted_at is null;
  if v_category is null then
    perform public.seed_expense_categories(p_company_id);
    select id into v_category
    from public.expense_categories
    where company_id = p_company_id
      and system_key = case when v_contract = 'clt' then 'payroll' else 'contractors' end
      and deleted_at is null;
  end if;

  v_description := left(case when v_contract = 'clt' then 'Salário — ' else 'Pagamento mensal — ' end || v_name, 160);

  if p_link_template_id is not null and p_link_template_id is distinct from v_template then
    perform 1
    from public.expense_templates
    where id = p_link_template_id
      and company_id = p_company_id
      and deleted_at is null
      and not team_managed
      and (employee_id is null or employee_id = v_employee_id)
    for update;
    if not found then
      raise exception 'A recorrência escolhida não está disponível.' using errcode = 'P0001';
    end if;
    -- Uma da Equipe já existia (desligada): sai, e a escolhida passa a ser a da pessoa. O que ela já
    -- lançou continua em Gastos.
    if v_template is not null then
      update public.expense_templates set deleted_at = now(), active = false where id = v_template;
    end if;
    v_template := p_link_template_id;
  end if;

  if v_template is null then
    -- Começa no próximo dia de pagamento a partir de hoje: um mês cujo dia já passou não é lançado de
    -- novo (pode já ter sido pago antes do cadastro).
    v_today := public.company_today(p_company_id);
    v_starts := date_trunc('month', v_today)::date;
    if extract(day from v_today)::integer > v_day then
      v_starts := (v_starts + interval '1 month')::date;
    end if;
    insert into public.expense_templates (
      company_id, description, category_id, amount_cents, employee_id, day_of_month, starts_on, active, team_managed, auto_pay
    )
    values (p_company_id, v_description, v_category, v_monthly, v_employee_id, v_day, v_starts, v_active, true, v_auto_pay)
    returning id into v_template;
  else
    -- O que já foi lançado não muda: a recorrência vale para os próximos meses.
    update public.expense_templates
    set description = v_description,
        category_id = v_category,
        amount_cents = v_monthly,
        employee_id = v_employee_id,
        day_of_month = v_day,
        active = v_active,
        team_managed = true,
        auto_pay = v_auto_pay
    where id = v_template;
  end if;

  perform public.sync_team_template_month(p_company_id, v_template);
  return v_employee_id;
end;
$$;

revoke execute on function public.save_employee(uuid, uuid, jsonb, uuid) from public, anon;
grant execute on function public.save_employee(uuid, uuid, jsonb, uuid) to authenticated;
