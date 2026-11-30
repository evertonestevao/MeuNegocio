-- Cartões da empresa: só um apelido ("Nubank PJ"), para separar os gastos no crédito por cartão no
-- relatório. Nunca número, validade ou código do cartão.

create table public.payment_cards (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 60 and length(regexp_replace(name, '\D', '', 'g')) < 8),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, id)
);

create unique index payment_cards_company_name_key on public.payment_cards (company_id, lower(name)) where deleted_at is null;

create trigger set_payment_cards_updated_at before update on public.payment_cards
  for each row execute function public.set_updated_at();

alter table public.payment_cards enable row level security;
revoke all on public.payment_cards from anon, authenticated;
grant select, insert, update on public.payment_cards to authenticated;

create policy "payment_cards_select_admin" on public.payment_cards
  for select to authenticated using (public.is_company_admin(company_id));
create policy "payment_cards_insert_admin" on public.payment_cards
  for insert to authenticated with check (public.is_company_admin(company_id));
create policy "payment_cards_update_admin" on public.payment_cards
  for update to authenticated using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

alter table public.expenses
  add column card_id uuid,
  add constraint expenses_card_fkey foreign key (company_id, card_id) references public.payment_cards (company_id, id);

create index expenses_card_idx on public.expenses (card_id) where card_id is not null and deleted_at is null;

create or replace function public.save_expense(
  p_company_id uuid,
  p_expense_id uuid,
  p_expense jsonb,
  p_installments jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_old public.expenses;
  v_amount integer := (p_expense ->> 'amount_cents')::integer;
  v_today date := public.company_today(p_company_id);
  v_total integer := 0;
  v_paid integer := 0;
  v_count integer;
  v_sum bigint;
  v_method text := nullif(p_expense ->> 'payment_method', '');
  -- Cartão só no crédito. Chamada antiga, sem card_id, mantém o que está gravado.
  v_card uuid := case when nullif(p_expense ->> 'payment_method', '') = 'credit' then nullif(p_expense ->> 'card_id', '')::uuid end;
  v_old_card uuid;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Sem permissão para lançar gastos' using errcode = '42501';
  end if;

  select card_id into v_old_card from public.expenses where id = p_expense_id and company_id = p_company_id;
  if v_method = 'credit' and not (p_expense ? 'card_id') then
    v_card := v_old_card;
  end if;
  -- Cartão desta empresa e não excluído (o que já estava no gasto pode continuar).
  if v_card is not null and v_card is distinct from v_old_card and not exists (
    select 1 from public.payment_cards c where c.id = v_card and c.company_id = p_company_id and c.deleted_at is null
  ) then
    raise exception 'Cartão não encontrado.' using errcode = 'P0001';
  end if;

  if p_expense_id is null then
    perform set_config('app.expense_installments_manual', 'on', true);
    insert into public.expenses (
      company_id, kind, description, category_id, amount_cents, expense_date, employee_id, notes, quote_id, supplier_id, payment_method, card_id
    ) values (
      p_company_id, 'one_off',
      p_expense ->> 'description',
      (p_expense ->> 'category_id')::uuid,
      v_amount,
      (p_expense ->> 'expense_date')::date,
      nullif(p_expense ->> 'employee_id', '')::uuid,
      nullif(p_expense ->> 'notes', ''),
      nullif(p_expense ->> 'quote_id', '')::uuid,
      nullif(p_expense ->> 'supplier_id', '')::uuid,
      v_method,
      v_card
    )
    returning id into v_id;
    perform set_config('app.expense_installments_manual', 'off', true);
    if p_installments is null then
      raise exception 'Informe como o gasto vai ser pago.' using errcode = 'P0001';
    end if;
  else
    select * into v_old from public.expenses
    where id = p_expense_id and company_id = p_company_id and deleted_at is null
    for update;
    if not found then
      raise exception 'Gasto não encontrado.' using errcode = 'P0001';
    end if;
    if v_old.kind = 'contractor' then
      raise exception 'Este gasto veio do fechamento das horas. Para corrigir, exclua e feche de novo.' using errcode = 'P0001';
    end if;

    select count(*), count(*) filter (where paid_on is not null)
    into v_total, v_paid
    from public.expense_installments
    where expense_id = p_expense_id and deleted_at is null;

    if v_total > 1 and v_paid > 0 and (p_installments is not null or v_amount <> v_old.amount_cents) then
      raise exception 'Este gasto tem parcelas pagas. Para mudar o valor ou as parcelas, desfaça os pagamentos antes.' using errcode = 'P0001';
    end if;
    if p_installments is null and v_total > 1 and v_amount <> v_old.amount_cents then
      raise exception 'Informe as parcelas com o valor novo.' using errcode = 'P0001';
    end if;

    update public.expenses
    set description = p_expense ->> 'description',
        category_id = (p_expense ->> 'category_id')::uuid,
        amount_cents = v_amount,
        expense_date = (p_expense ->> 'expense_date')::date,
        employee_id = nullif(p_expense ->> 'employee_id', '')::uuid,
        notes = nullif(p_expense ->> 'notes', ''),
        quote_id = nullif(p_expense ->> 'quote_id', '')::uuid,
        supplier_id = nullif(p_expense ->> 'supplier_id', '')::uuid,
        payment_method = v_method,
        card_id = v_card
    where id = p_expense_id;
    v_id := p_expense_id;

    -- Mantendo a parcela única, ela acompanha o valor novo.
    if p_installments is null and v_total = 1 then
      update public.expense_installments set amount_cents = v_amount
      where expense_id = v_id and deleted_at is null;
    end if;
  end if;

  if p_installments is not null then
    v_count := jsonb_array_length(p_installments);
    if v_count < 1 or v_count > 60 then
      raise exception 'Use de 1 a 60 parcelas.' using errcode = 'P0001';
    end if;
    select sum((item ->> 'amount_cents')::integer) into v_sum from jsonb_array_elements(p_installments) item;
    if v_sum <> v_amount then
      raise exception 'As parcelas precisam somar o valor do gasto.' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_installments) item
      where (item ->> 'amount_cents')::integer <= 0
         or (item ->> 'due_date') is null
         or nullif(item ->> 'paid_on', '')::date > v_today
    ) then
      raise exception 'Confira as parcelas: valor maior que zero, vencimento informado e pagamento até hoje.' using errcode = 'P0001';
    end if;

    update public.expense_installments set deleted_at = now()
    where expense_id = v_id and deleted_at is null;

    insert into public.expense_installments (company_id, expense_id, number, due_date, amount_cents, paid_on)
    select p_company_id, v_id, ordinality::smallint,
           (item ->> 'due_date')::date,
           (item ->> 'amount_cents')::integer,
           nullif(item ->> 'paid_on', '')::date
    from jsonb_array_elements(p_installments) with ordinality as t(item, ordinality);
  end if;

  return v_id;
end;
$$;

revoke execute on function public.save_expense(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_expense(uuid, uuid, jsonb, jsonb) to authenticated;
