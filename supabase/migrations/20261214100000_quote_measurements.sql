-- Faturamento por medição e aditivo de obra.
--
-- Medição: o orçamento aprovado pode ser faturado em partes (cada uma com valor, data de competência,
-- nota fiscal e parcelas próprias). O serviço só fica "fechado" quando o faturado chega ao contratado,
-- ou quando a empresa conclui com o que já faturou. O contratado é o total do orçamento mais os aditivos.
--
-- Aditivo: valor a mais combinado com o cliente depois da aprovação (ex.: uma parede a mais). Soma ao
-- contratado. Em serviço já fechado, o aditivo o reabre (volta para aprovado) com o saldo novo, sem
-- apagar nada do que foi faturado ou recebido.
--
-- A nota fiscal passa a ficar em cada faturamento. quotes.invoice_number continua existindo para o
-- código anterior; sai numa migration futura, depois do código que deixou de usar.

-- ---------------------------------------------------------------------------
-- Faturamentos (revenues): vários por orçamento, com nota e observação.
-- ---------------------------------------------------------------------------
drop index if exists public.revenues_one_active_per_quote_idx;

-- Ordem dos faturamentos de um orçamento (desfazer só o mais recente): sequência, não o horário,
-- que empata dentro de uma mesma transação.
alter table public.revenues add column seq bigint generated always as identity;
create index revenues_quote_idx on public.revenues (quote_id, seq) where deleted_at is null;

alter table public.revenues
  add column invoice_number text
    check (invoice_number is null or invoice_number ~ '^[0-9A-Za-z./ -]{1,30}$'),
  add column note text check (note is null or char_length(note) between 1 and 120),
  add constraint revenues_company_id_id_key unique (company_id, id);

-- A nota que estava no orçamento vai para o faturamento dele (até aqui, um por orçamento).
update public.revenues r
set invoice_number = q.invoice_number
from public.quotes q
where q.id = r.quote_id and r.deleted_at is null and q.invoice_number is not null;

-- Cada parcela a receber pertence a um faturamento: desfazer um faturamento apaga só as parcelas dele.
alter table public.receivables
  add column revenue_id uuid,
  add constraint receivables_revenue_fkey foreign key (company_id, revenue_id) references public.revenues (company_id, id);
create index receivables_revenue_idx on public.receivables (revenue_id) where deleted_at is null;

update public.receivables rc
set revenue_id = r.id
from public.revenues r
where r.quote_id = rc.quote_id and r.company_id = rc.company_id
  and r.deleted_at is null and rc.deleted_at is null;

-- ---------------------------------------------------------------------------
-- Aditivos
-- ---------------------------------------------------------------------------
-- Soma dos aditivos ativos, guardada no orçamento: o escritório (inclusive o member) vê o contratado,
-- como já vê o total. O detalhe do aditivo (custo previsto) é só de owner e admin.
alter table public.quotes add column addenda_cents integer not null default 0 check (addenda_cents >= 0);

create table public.quote_addenda (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  quote_id uuid not null,
  description text not null check (char_length(btrim(description)) between 1 and 200),
  amount_cents integer not null check (amount_cents between 1 and 1000000000),
  planned_cost_cents integer check (planned_cost_cents is null or planned_cost_cents between 0 and 1000000000),
  approved_on date not null,
  approved_by text check (approved_by is null or char_length(approved_by) between 1 and 120),
  created_by uuid default auth.uid(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (company_id, quote_id) references public.quotes (company_id, id) on delete cascade
);

create index quote_addenda_quote_idx on public.quote_addenda (quote_id) where deleted_at is null;

create trigger set_quote_addenda_updated_at
  before update on public.quote_addenda
  for each row execute function public.set_updated_at();

alter table public.quote_addenda enable row level security;
revoke all on public.quote_addenda from public, anon, authenticated;
grant select on public.quote_addenda to authenticated;

-- Leitura só de owner e admin; a escrita é pelas funções abaixo.
create policy "quote_addenda_select_admin" on public.quote_addenda
  for select to authenticated using (deleted_at is null and public.is_company_admin(company_id));

-- ---------------------------------------------------------------------------
-- Faturar (parte ou o resto)
-- ---------------------------------------------------------------------------
create or replace function public.quote_billed_cents(p_quote_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(amount_cents), 0)::bigint from public.revenues where quote_id = p_quote_id and deleted_at is null;
$$;

revoke execute on function public.quote_billed_cents(uuid) from public, anon, authenticated;

-- p_finish: conclui o serviço com este faturamento, mesmo abaixo do saldo (ex.: desconto no fim).
-- Sem p_finish, o serviço só fecha quando o faturado chega ao contratado.
create or replace function public.bill_quote(
  p_company_id uuid,
  p_quote_id uuid,
  p_amount_cents integer,
  p_competence_date date,
  p_installments jsonb,
  p_invoice_number text,
  p_note text,
  p_finish boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_today date;
  v_entries jsonb := coalesce(p_installments, '[]'::jsonb);
  v_total bigint;
  v_billed bigint;
  v_contracted bigint;
  v_invoice text := nullif(btrim(p_invoice_number), '');
  v_note text := nullif(btrim(p_note), '');
  v_revenue_id uuid;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Só owner e admin faturam orçamentos' using errcode = '42501';
  end if;
  if coalesce(p_amount_cents, 0) <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = 'P0001';
  end if;
  if p_competence_date is null then
    raise exception 'Informe a data de competência.' using errcode = 'P0001';
  end if;
  if v_invoice is not null and v_invoice !~ '^[0-9A-Za-z./ -]{1,30}$' then
    raise exception 'Nota fiscal: use até 30 letras, números, ponto, barra ou traço.' using errcode = 'P0001';
  end if;
  if v_note is not null and char_length(v_note) > 120 then
    raise exception 'Descrição da medição: use até 120 caracteres.' using errcode = 'P0001';
  end if;
  v_today := public.company_today(p_company_id);
  if jsonb_typeof(v_entries) <> 'array' or jsonb_array_length(v_entries) > 60 then
    raise exception 'Use até 60 parcelas.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(v_entries) = 0 then
    v_entries := jsonb_build_array(jsonb_build_object(
      'amount_cents', p_amount_cents, 'due_date', p_competence_date, 'method', null, 'received', true
    ));
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_entries) as e(value)
    where jsonb_typeof(e.value -> 'amount_cents') <> 'number'
       or (e.value ->> 'amount_cents')::bigint <= 0
       or (e.value ->> 'due_date') is null
       or coalesce(e.value ->> 'method', 'pix') not in ('pix', 'cash', 'debit', 'credit', 'boleto', 'transfer', 'other')
  ) then
    raise exception 'Confira o valor, o vencimento e a forma de cada parcela.' using errcode = 'P0001';
  end if;
  select sum((e.value ->> 'amount_cents')::bigint) into v_total from jsonb_array_elements(v_entries) as e(value);
  if v_total <> p_amount_cents then
    raise exception 'As parcelas precisam somar o valor faturado.' using errcode = 'P0001';
  end if;

  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = p_company_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0001';
  end if;
  if v_quote.status <> 'approved' then
    raise exception 'Só orçamentos aprovados podem ser faturados.' using errcode = 'P0001';
  end if;

  v_billed := public.quote_billed_cents(p_quote_id);
  v_contracted := v_quote.total_cents::bigint + v_quote.addenda_cents;
  if v_billed + p_amount_cents > v_contracted then
    raise exception 'O valor passa do saldo a faturar. Para faturar mais, adicione um aditivo.' using errcode = 'P0001';
  end if;

  insert into public.revenues (company_id, quote_id, amount_cents, competence_date, invoice_number, note)
  values (p_company_id, p_quote_id, p_amount_cents, p_competence_date, v_invoice, v_note)
  returning id into v_revenue_id;

  -- Parcela no cartão leva a taxa da maquininha; recebida, entra no caixa já sem ela.
  insert into public.receivables (company_id, quote_id, revenue_id, amount_cents, due_date, method, fee_cents, received_on, received_cents)
  select
    p_company_id, p_quote_id, v_revenue_id, e.amount, e.due_date, e.method, e.fee,
    case when e.received then least(e.due_date, v_today) end,
    case when e.received then e.amount - e.fee end
  from (
    select
      (value ->> 'amount_cents')::integer as amount,
      (value ->> 'due_date')::date as due_date,
      value ->> 'method' as method,
      coalesce((value ->> 'received')::boolean, false) as received,
      public.card_fee_cents(p_company_id, value ->> 'method', (value ->> 'amount_cents')::integer) as fee
    from jsonb_array_elements(v_entries)
  ) as e;

  if coalesce(p_finish, false) or v_billed + p_amount_cents = v_contracted then
    update public.quotes set status = 'closed', closed_at = now() where id = p_quote_id;
  end if;
  return v_revenue_id;
end;
$$;

revoke execute on function public.bill_quote(uuid, uuid, integer, date, jsonb, text, text, boolean) from public, anon;
grant execute on function public.bill_quote(uuid, uuid, integer, date, jsonb, text, text, boolean) to authenticated;

-- O fechamento de sempre é faturar e concluir de uma vez (o código anterior ainda chama este).
create or replace function public.close_quote(p_company_id uuid, p_quote_id uuid, p_amount_cents integer, p_competence_date date, p_installments jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.bill_quote(p_company_id, p_quote_id, p_amount_cents, p_competence_date, p_installments, null, null, true);
end;
$$;

-- Concluir sem faturar mais: o cliente não vai pagar o saldo (desconto, serviço reduzido).
create or replace function public.finish_quote(p_company_id uuid, p_quote_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Só owner e admin concluem serviços' using errcode = '42501';
  end if;
  select status into v_status from public.quotes
  where id = p_quote_id and company_id = p_company_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0001';
  end if;
  if v_status <> 'approved' then
    raise exception 'Só serviços em andamento podem ser concluídos.' using errcode = 'P0001';
  end if;
  if public.quote_billed_cents(p_quote_id) = 0 then
    raise exception 'Fature o serviço antes de concluir.' using errcode = 'P0001';
  end if;
  update public.quotes set status = 'closed', closed_at = now() where id = p_quote_id;
end;
$$;

revoke execute on function public.finish_quote(uuid, uuid) from public, anon;
grant execute on function public.finish_quote(uuid, uuid) to authenticated;

-- Desfaz um faturamento: só o mais recente do orçamento, para a ordem das medições não embaralhar.
-- Apaga o faturamento e as parcelas dele (inclusive as recebidas) e o serviço volta a andamento.
create or replace function public.undo_bill_quote(p_company_id uuid, p_revenue_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote_id uuid;
  v_status text;
  v_latest uuid;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Só owner e admin desfazem faturamentos' using errcode = '42501';
  end if;
  select quote_id into v_quote_id from public.revenues
  where id = p_revenue_id and company_id = p_company_id and deleted_at is null;
  if not found then
    raise exception 'Faturamento não encontrado.' using errcode = 'P0001';
  end if;
  select status into v_status from public.quotes
  where id = v_quote_id and company_id = p_company_id and deleted_at is null
  for update;
  if not found or v_status not in ('approved', 'closed') then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0001';
  end if;
  select id into v_latest from public.revenues
  where quote_id = v_quote_id and deleted_at is null
  order by seq desc
  limit 1;
  if v_latest <> p_revenue_id then
    raise exception 'Desfaça primeiro o faturamento mais recente.' using errcode = 'P0001';
  end if;

  -- Parcela sem faturamento ligado (de antes desta migration) só sai se este for o único faturamento.
  update public.receivables set deleted_at = now()
  where company_id = p_company_id and quote_id = v_quote_id and deleted_at is null
    and (
      revenue_id = p_revenue_id
      or (revenue_id is null and not exists (
        select 1 from public.revenues other where other.quote_id = v_quote_id and other.deleted_at is null and other.id <> p_revenue_id
      ))
    );
  update public.revenues set deleted_at = now() where id = p_revenue_id;
  update public.quotes set status = 'approved', closed_at = null where id = v_quote_id;
  return v_quote_id;
end;
$$;

revoke execute on function public.undo_bill_quote(uuid, uuid) from public, anon;
grant execute on function public.undo_bill_quote(uuid, uuid) to authenticated;

-- Desfazer o fechamento (código anterior): desfaz o faturamento mais recente.
create or replace function public.undo_close_quote(p_company_id uuid, p_quote_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_latest uuid;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Só owner e admin desfazem o fechamento' using errcode = '42501';
  end if;
  select status into v_status from public.quotes
  where id = p_quote_id and company_id = p_company_id and deleted_at is null;
  if not found then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0001';
  end if;
  if v_status <> 'closed' then
    raise exception 'Este orçamento não está fechado.' using errcode = 'P0001';
  end if;
  select id into v_latest from public.revenues
  where quote_id = p_quote_id and company_id = p_company_id and deleted_at is null
  order by seq desc
  limit 1;
  if v_latest is null then
    update public.quotes set status = 'approved', closed_at = null where id = p_quote_id;
  else
    perform public.undo_bill_quote(p_company_id, v_latest);
  end if;
end;
$$;

-- Nota fiscal de um faturamento: informar, corrigir ou tirar (vazio).
create or replace function public.set_revenue_invoice_number(p_company_id uuid, p_revenue_id uuid, p_invoice_number text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_number text := nullif(btrim(p_invoice_number), '');
  v_quote_id uuid;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Sem permissão para informar a nota fiscal' using errcode = '42501';
  end if;
  if v_number is not null and v_number !~ '^[0-9A-Za-z./ -]{1,30}$' then
    raise exception 'Nota fiscal: use até 30 letras, números, ponto, barra ou traço.' using errcode = 'P0001';
  end if;
  update public.revenues
  set invoice_number = v_number
  where id = p_revenue_id and company_id = p_company_id and deleted_at is null
  returning quote_id into v_quote_id;
  if v_quote_id is null then
    raise exception 'Faturamento não encontrado.' using errcode = 'P0001';
  end if;
  return v_quote_id;
end;
$$;

revoke execute on function public.set_revenue_invoice_number(uuid, uuid, text) from public, anon;
grant execute on function public.set_revenue_invoice_number(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Aditivo: incluir e tirar
-- ---------------------------------------------------------------------------
create or replace function public.add_quote_addendum(
  p_company_id uuid,
  p_quote_id uuid,
  p_description text,
  p_amount_cents integer,
  p_planned_cost_cents integer,
  p_approved_on date,
  p_approved_by text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_description text := btrim(coalesce(p_description, ''));
  v_approved_by text := nullif(btrim(p_approved_by), '');
  v_id uuid;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Só owner e admin incluem aditivos' using errcode = '42501';
  end if;
  if char_length(v_description) not between 1 and 200 then
    raise exception 'Descreva o aditivo em até 200 caracteres.' using errcode = 'P0001';
  end if;
  if coalesce(p_amount_cents, 0) not between 1 and 1000000000 then
    raise exception 'Informe o valor do aditivo.' using errcode = 'P0001';
  end if;
  if p_planned_cost_cents is not null and p_planned_cost_cents not between 0 and 1000000000 then
    raise exception 'Confira o custo previsto.' using errcode = 'P0001';
  end if;
  if p_approved_on is null or p_approved_on > public.company_today(p_company_id) then
    raise exception 'Informe a data da aprovação, até hoje.' using errcode = 'P0001';
  end if;
  if v_approved_by is not null and char_length(v_approved_by) > 120 then
    raise exception 'Quem aprovou: use até 120 caracteres.' using errcode = 'P0001';
  end if;

  select status into v_status from public.quotes
  where id = p_quote_id and company_id = p_company_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0001';
  end if;
  if v_status not in ('approved', 'closed') then
    raise exception 'Aditivo só em orçamento aprovado ou fechado.' using errcode = 'P0001';
  end if;

  insert into public.quote_addenda (company_id, quote_id, description, amount_cents, planned_cost_cents, approved_on, approved_by)
  values (p_company_id, p_quote_id, v_description, p_amount_cents, p_planned_cost_cents, p_approved_on, v_approved_by)
  returning id into v_id;
  -- Serviço fechado volta para andamento, com o aditivo como saldo a faturar.
  update public.quotes
  set addenda_cents = addenda_cents + p_amount_cents,
      status = 'approved',
      closed_at = null
  where id = p_quote_id;
  return v_id;
end;
$$;

revoke execute on function public.add_quote_addendum(uuid, uuid, text, integer, integer, date, text) from public, anon;
grant execute on function public.add_quote_addendum(uuid, uuid, text, integer, integer, date, text) to authenticated;

-- Tirar um aditivo: só se o contratado continuar cobrindo o que já foi faturado. Se o saldo zerar
-- num serviço com faturamento, ele volta a fechado.
create or replace function public.delete_quote_addendum(p_company_id uuid, p_addendum_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_addendum public.quote_addenda;
  v_quote public.quotes;
  v_billed bigint;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Só owner e admin tiram aditivos' using errcode = '42501';
  end if;
  select * into v_addendum from public.quote_addenda
  where id = p_addendum_id and company_id = p_company_id and deleted_at is null;
  if not found then
    raise exception 'Aditivo não encontrado.' using errcode = 'P0001';
  end if;
  select * into v_quote from public.quotes
  where id = v_addendum.quote_id and company_id = p_company_id and deleted_at is null
  for update;
  if not found or v_quote.status not in ('approved', 'closed') then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0001';
  end if;
  v_billed := public.quote_billed_cents(v_quote.id);
  if v_quote.total_cents::bigint + v_quote.addenda_cents - v_addendum.amount_cents < v_billed then
    raise exception 'Já foi faturado mais do que o contratado sem este aditivo. Desfaça um faturamento antes.' using errcode = 'P0001';
  end if;

  update public.quote_addenda set deleted_at = now() where id = p_addendum_id;
  update public.quotes
  set addenda_cents = addenda_cents - v_addendum.amount_cents,
      status = case when v_billed > 0 and total_cents::bigint + addenda_cents - v_addendum.amount_cents = v_billed then 'closed' else status end,
      closed_at = case when v_billed > 0 and total_cents::bigint + addenda_cents - v_addendum.amount_cents = v_billed then coalesce(closed_at, now()) else closed_at end
  where id = v_quote.id;
  return v_quote.id;
end;
$$;

revoke execute on function public.delete_quote_addendum(uuid, uuid) from public, anon;
grant execute on function public.delete_quote_addendum(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Cancelar: serviço com faturamento não cancela (como o fechado). Igual à versão anterior no resto.
-- ---------------------------------------------------------------------------
create or replace function public.transition_quote(p_company_id uuid, p_quote_id uuid, p_action text, p_valid_until date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_quote public.quotes;
  v_valid date;
begin
  if not public.is_company_office(p_company_id) then
    raise exception 'Sem permissão para alterar orçamentos' using errcode = '42501';
  end if;

  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = p_company_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0001';
  end if;

  if p_action = 'send' and v_quote.status = 'draft' then
    if v_quote.client_id is null then
      raise exception 'Escolha o cliente.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.quote_items where quote_id = p_quote_id) then
      raise exception 'Adicione pelo menos um item.' using errcode = 'P0001';
    end if;
    v_valid := coalesce(
      v_quote.valid_until,
      public.company_today(p_company_id) + coalesce(
        (select quote_validity_days from public.company_profiles where company_id = p_company_id), 15
      )
    );
    if v_valid < public.company_today(p_company_id) then
      raise exception 'A validade já passou. Informe uma nova data.' using errcode = 'P0001';
    end if;
    update public.quotes set status = 'sent', sent_at = now(), valid_until = v_valid where id = p_quote_id;
  elsif p_action = 'approve' and v_quote.status = 'sent' then
    update public.quotes set status = 'approved', approved_at = now() where id = p_quote_id;
  elsif p_action = 'refuse' and v_quote.status in ('draft', 'sent') then
    update public.quotes set status = 'refused', refused_at = now() where id = p_quote_id;
  elsif p_action = 'cancel' and v_quote.status in ('sent', 'approved', 'expired') then
    if public.quote_billed_cents(p_quote_id) > 0 then
      raise exception 'Este serviço já tem faturamento. Desfaça os faturamentos antes de cancelar.' using errcode = 'P0001';
    end if;
    update public.quotes set status = 'canceled', canceled_at = now() where id = p_quote_id;
  elsif p_action = 'expire' and v_quote.status = 'sent' then
    update public.quotes set status = 'expired' where id = p_quote_id;
  elsif p_action = 'reopen' and v_quote.status = 'expired' then
    if p_valid_until is null or p_valid_until < public.company_today(p_company_id) then
      raise exception 'Informe uma nova validade, a partir de hoje.' using errcode = 'P0001';
    end if;
    update public.quotes set status = 'draft', sent_at = null, valid_until = p_valid_until where id = p_quote_id;
  else
    raise exception 'Essa mudança de status não é permitida.' using errcode = 'P0001';
  end if;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Baixa parcial: o restante vira parcela nova do MESMO faturamento (igual à versão anterior, só leva o
-- revenue_id junto). Assim desfazer uma medição não leva a parcela de outra.
-- ---------------------------------------------------------------------------
create or replace function public.receive_installment(
  p_company_id uuid,
  p_id uuid,
  p_received_on date,
  p_received_cents integer,
  p_method text,
  p_rest_due_date date,
  p_anticipation_cents integer default null,
  p_anticipation_bps integer default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.receivables;
  v_fee integer;
  v_antic integer := 0;
  v_expected integer;
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Só o proprietário e o administrador dão baixa em recebimentos' using errcode = '42501';
  end if;
  select * into v_row from public.receivables
  where id = p_id and company_id = p_company_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Parcela não encontrada.' using errcode = 'P0001';
  end if;
  if v_row.received_on is not null then
    raise exception 'Esta parcela já foi recebida.' using errcode = 'P0001';
  end if;
  if p_received_on is null or p_received_on > public.company_today(p_company_id) then
    raise exception 'Informe a data em que recebeu, até hoje.' using errcode = 'P0001';
  end if;
  if p_method is not null and p_method not in ('pix', 'cash', 'debit', 'credit', 'boleto', 'transfer', 'other') then
    raise exception 'Forma de pagamento inválida.' using errcode = 'P0001';
  end if;
  -- Mudou a forma na baixa: a taxa acompanha.
  v_fee := case when p_method is null or p_method is not distinct from v_row.method then v_row.fee_cents
    else public.card_fee_cents(p_company_id, p_method, v_row.amount_cents) end;

  if p_anticipation_cents is not null and p_anticipation_bps is not null then
    raise exception 'Informe a taxa de antecipação em %% ou em reais, não nos dois.' using errcode = 'P0001';
  end if;
  if p_anticipation_bps is not null then
    if p_anticipation_bps < 1 or p_anticipation_bps > 5000 then
      raise exception 'Informe uma taxa de antecipação entre 0,01%% e 50%%.' using errcode = 'P0001';
    end if;
    v_antic := round(v_row.amount_cents * p_anticipation_bps / 10000.0)::integer;
  elsif p_anticipation_cents is not null then
    if p_anticipation_cents < 1 then
      raise exception 'Informe o valor da antecipação.' using errcode = 'P0001';
    end if;
    v_antic := p_anticipation_cents;
  end if;
  if v_antic >= v_row.amount_cents - v_fee then
    raise exception 'A antecipação precisa ser menor que o valor a receber.' using errcode = 'P0001';
  end if;

  v_expected := v_row.amount_cents - v_fee - v_antic;
  if p_received_cents is null or p_received_cents <= 0 or p_received_cents > v_row.amount_cents - v_antic then
    raise exception 'Informe um valor recebido de até %.', to_char((v_row.amount_cents - v_antic) / 100.0, 'FM999G999G990D00') using errcode = 'P0001';
  end if;

  if p_received_cents < v_expected then
    -- O que faltou entrar vira parcela nova; a taxa e a antecipação ficam com a parte já recebida.
    insert into public.receivables (company_id, quote_id, revenue_id, amount_cents, due_date, method)
    values (p_company_id, v_row.quote_id, v_row.revenue_id, v_expected - p_received_cents, coalesce(p_rest_due_date, v_row.due_date), coalesce(p_method, v_row.method));
    update public.receivables
    set amount_cents = p_received_cents + v_fee + v_antic, fee_cents = v_fee, anticipation_cents = v_antic,
        received_on = p_received_on, received_cents = p_received_cents, method = coalesce(p_method, method)
    where id = p_id;
  else
    -- Recebeu o esperado ou mais (taxa menor que a cadastrada): a diferença sai da taxa do cartão.
    update public.receivables
    set fee_cents = v_row.amount_cents - p_received_cents - v_antic, anticipation_cents = v_antic,
        received_on = p_received_on, received_cents = p_received_cents, method = coalesce(p_method, method)
    where id = p_id;
  end if;
end;
$$;
