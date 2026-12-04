-- Pagamento mensal na Equipe: salário (CLT) ou valor fixo por mês (PJ e autônomo), com encargos,
-- horas por mês e dia do pagamento. O custo por hora sai do valor mensal, e a pessoa ganha uma
-- recorrência em Gastos mantida pela própria Equipe (expense_templates.team_managed).
-- Sem tabela nova: as colunas entram em tabelas que já têm company_id, RLS e policies.

alter table public.employee_payment_details
  add column monthly_pay_cents integer check (monthly_pay_cents > 0),
  add column charges_percent numeric(5, 2) check (charges_percent between 0 and 200),
  add column monthly_hours integer check (monthly_hours between 1 and 744),
  add column pay_day integer check (pay_day between 1 and 28),
  -- Com valor mensal, horas e dia do pagamento são obrigatórios, e não há valor por hora a pagar:
  -- o fechamento das horas pagaria a pessoa em dobro.
  add constraint employee_payment_details_monthly_complete check (
    monthly_pay_cents is null or (monthly_hours is not null and pay_day is not null and hourly_pay_cents = 0)
  );

alter table public.expense_templates
  add column team_managed boolean not null default false,
  add constraint expense_templates_team_managed_employee check (not team_managed or employee_id is not null);

-- Uma recorrência da Equipe por pessoa.
create unique index expense_templates_team_managed_idx
  on public.expense_templates (company_id, employee_id)
  where team_managed and deleted_at is null;

-- Salva a pessoa, os dados de pagamento e a recorrência dela numa transação só. Owner e admin.
-- p_data: name, job_title, active, user_id, phone, contract_type, hourly_cost_cents, hourly_pay_cents,
-- legal_name, tax_id, pix_key, monthly_pay_cents, charges_percent, monthly_hours, pay_day.
-- p_link_template_id: recorrência que já existe em Gastos (feita à mão) para virar a da Equipe, em
-- vez de criar outra e lançar o pagamento em dobro.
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
      company_id, description, category_id, amount_cents, employee_id, day_of_month, starts_on, active, team_managed
    )
    values (p_company_id, v_description, v_category, v_monthly, v_employee_id, v_day, v_starts, v_active, true);
  else
    -- O que já foi lançado não muda: a recorrência vale para os próximos meses.
    update public.expense_templates
    set description = v_description,
        category_id = v_category,
        amount_cents = v_monthly,
        employee_id = v_employee_id,
        day_of_month = v_day,
        active = v_active,
        team_managed = true
    where id = v_template;
  end if;

  return v_employee_id;
end;
$$;

revoke execute on function public.save_employee(uuid, uuid, jsonb, uuid) from public, anon;
grant execute on function public.save_employee(uuid, uuid, jsonb, uuid) to authenticated;

-- Tela de horas: diz quem recebe valor fixo por mês.
create or replace function public.get_hours_month(p_company_id uuid, p_month date)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Sem permissão para acessar horas' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'employees', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'name', e.name, 'active', e.active,
        'contract_type', coalesce(pd.contract_type, 'clt'),
        'hourly_pay_cents', coalesce(pd.hourly_pay_cents, 0),
        'monthly_pay_cents', pd.monthly_pay_cents
      ) order by e.name)
      from public.employees e
      left join public.employee_payment_details pd on pd.employee_id = e.id
      where e.company_id = p_company_id and e.deleted_at is null
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', te.id, 'employee_id', te.employee_id, 'entry_date', te.entry_date,
        'starts_at', te.starts_at, 'ends_at', te.ends_at, 'break_minutes', te.break_minutes,
        'visit_id', te.visit_id, 'client_id', te.client_id,
        'client_name', c.name, 'location_name', l.name, 'notes', te.notes, 'status', te.status
      ) order by te.entry_date, te.starts_at)
      from public.time_entries te
      left join public.clients c on c.id = te.client_id
      left join public.visits v on v.id = te.visit_id
      left join public.client_locations l on l.id = v.location_id
      where te.company_id = p_company_id
        and te.deleted_at is null
        and te.entry_date >= p_month
        and te.entry_date < p_month + interval '1 month'
    ), '[]'::jsonb),
    'suggestions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'visit_id', s.visit_id, 'employee_id', s.employee_id, 'entry_date', s.entry_date,
        'starts_at', s.starts_at, 'ends_at', s.ends_at, 'break_minutes', s.break_minutes,
        'client_id', s.client_id, 'client_name', c.name, 'location_name', l.name, 'dismissed', s.dismissed
      ) order by s.entry_date, s.starts_at)
      from public.suggested_time_entries(p_company_id, p_month) s
      join public.clients c on c.id = s.client_id
      join public.visits v on v.id = s.visit_id
      join public.client_locations l on l.id = v.location_id
    ), '[]'::jsonb)
  );
end;
$$;

-- Fechar as horas: recusa quem recebe valor fixo por mês.
create or replace function public.close_contractor_month(p_company_id uuid, p_employee_id uuid, p_month date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee public.employees;
  v_contract text;
  v_rate integer;
  v_monthly integer;
  v_minutes integer;
  v_amount integer;
  v_category uuid;
  v_expense uuid;
  v_month_name text;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Sem permissão para fechar horas' using errcode = '42501';
  end if;

  select * into v_employee from public.employees
  where id = p_employee_id and company_id = p_company_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;

  select contract_type, hourly_pay_cents, monthly_pay_cents into v_contract, v_rate, v_monthly
  from public.employee_payment_details where employee_id = p_employee_id;
  if coalesce(v_contract, 'clt') = 'clt' then
    raise exception 'CLT não fecha horas: o salário vai para Gastos pela recorrência.' using errcode = 'P0001';
  end if;
  -- Prestador com valor fixo por mês já recebe pela recorrência: fechar as horas pagaria em dobro.
  if v_monthly is not null then
    raise exception 'Esta pessoa recebe valor fixo por mês, que já vai para Gastos pela recorrência.' using errcode = 'P0001';
  end if;
  if coalesce(v_rate, 0) <= 0 then
    raise exception 'Informe o valor pago por hora no cadastro da pessoa.' using errcode = 'P0001';
  end if;

  -- O que ainda é sugestão entra agora: a lista na tela é o que se paga.
  begin
    insert into public.time_entries (
      company_id, employee_id, entry_date, starts_at, ends_at, break_minutes, visit_id, client_id, time_range
    )
    select
      p_company_id, s.employee_id, s.entry_date, s.starts_at, s.ends_at, s.break_minutes, s.visit_id, s.client_id,
      tsrange(s.entry_date + s.starts_at, s.entry_date + s.ends_at, '[)')
    from public.suggested_time_entries(p_company_id, p_month) s
    where s.employee_id = p_employee_id and not s.dismissed;
  exception when exclusion_violation then
    raise exception 'Há horários sobrepostos nas horas de %. Ajuste antes de fechar.', v_employee.name using errcode = 'P0001';
  end;

  select coalesce(sum(
    (extract(epoch from (ends_at - starts_at)) / 60)::integer - break_minutes
  ), 0) into v_minutes
  from public.time_entries
  where company_id = p_company_id
    and employee_id = p_employee_id
    and status <> 'paid'
    and deleted_at is null
    and entry_date >= p_month
    and entry_date < p_month + interval '1 month';
  if v_minutes <= 0 then
    raise exception 'Nenhuma hora em aberto neste mês.' using errcode = 'P0001';
  end if;

  v_amount := round(v_minutes / 60.0 * v_rate);

  select id into v_category from public.expense_categories
  where company_id = p_company_id and system_key = 'contractors' and deleted_at is null;
  if v_category is null then
    perform public.seed_expense_categories(p_company_id);
    select id into v_category from public.expense_categories
    where company_id = p_company_id and system_key = 'contractors' and deleted_at is null;
  end if;

  v_month_name := (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month from p_month)::integer]
    || ' de ' || extract(year from p_month)::integer;

  insert into public.expenses (company_id, description, category_id, amount_cents, expense_date, kind, employee_id)
  values (
    p_company_id,
    'Prestação de serviços — ' || v_employee.name || ' (' || v_month_name || ')',
    v_category,
    v_amount,
    public.company_today(p_company_id),
    'contractor',
    p_employee_id
  )
  returning id into v_expense;

  update public.time_entries
  set status = 'paid', expense_id = v_expense
  where company_id = p_company_id
    and employee_id = p_employee_id
    and status <> 'paid'
    and deleted_at is null
    and entry_date >= p_month
    and entry_date < p_month + interval '1 month';

  return v_expense;
end;
$$;
