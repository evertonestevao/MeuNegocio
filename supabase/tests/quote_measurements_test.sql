-- Faturamento por medição e aditivo: saldo, fechamento automático, desfazer na ordem, aditivo que reabre,
-- permissão (member não fatura nem vê aditivo) e isolamento entre empresas.
\set ON_ERROR_STOP on
begin;
set local timezone = 'America/Sao_Paulo';

insert into auth.users (id, email, aud, role, instance_id, email_confirmed_at, raw_user_meta_data) values
  ('e5f00000-0000-4000-8000-000000000001', 'med-owner-a@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('e5f00000-0000-4000-8000-000000000002', 'med-member-a@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('e5f00000-0000-4000-8000-000000000003', 'med-owner-b@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}');
insert into public.companies (id, name, slug, created_by) values
  ('e5f0c000-0000-4000-8000-00000000000a', 'Medição A', 'med-a', 'e5f00000-0000-4000-8000-000000000001'),
  ('e5f0c000-0000-4000-8000-00000000000b', 'Medição B', 'med-b', 'e5f00000-0000-4000-8000-000000000003');
insert into public.company_members (company_id, user_id, role) values
  ('e5f0c000-0000-4000-8000-00000000000a', 'e5f00000-0000-4000-8000-000000000001', 'owner'),
  ('e5f0c000-0000-4000-8000-00000000000a', 'e5f00000-0000-4000-8000-000000000002', 'member'),
  ('e5f0c000-0000-4000-8000-00000000000b', 'e5f00000-0000-4000-8000-000000000003', 'owner');
-- Obra de R$ 100.000 aprovada na A; outra aprovada na B.
insert into public.quotes (id, company_id, number, status, total_cents) values
  ('e5f09000-0000-4000-8000-000000000001', 'e5f0c000-0000-4000-8000-00000000000a', 1, 'approved', 10000000),
  ('e5f09000-0000-4000-8000-000000000002', 'e5f0c000-0000-4000-8000-00000000000a', 2, 'approved', 5000),
  ('e5f09000-0000-4000-8000-000000000003', 'e5f0c000-0000-4000-8000-00000000000b', 1, 'approved', 10000);

set local role authenticated;

-- Member não fatura nem inclui aditivo.
select set_config('request.jwt.claims', '{"sub":"e5f00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  perform public.bill_quote('e5f0c000-0000-4000-8000-00000000000a', 'e5f09000-0000-4000-8000-000000000001', 3000000, current_date, '[]', null, null, false);
  raise exception 'FALHA medição: member faturou' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.add_quote_addendum('e5f0c000-0000-4000-8000-00000000000a', 'e5f09000-0000-4000-8000-000000000001', 'Parede', 100, null, current_date, null);
  raise exception 'FALHA medição: member incluiu aditivo' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;

select set_config('request.jwt.claims', '{"sub":"e5f00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  v_co uuid := 'e5f0c000-0000-4000-8000-00000000000a';
  v_quote uuid := 'e5f09000-0000-4000-8000-000000000001';
  v_first uuid;
  v_second uuid;
  v_third uuid;
  v_addendum uuid;
begin
  -- 1ª medição: 30% com duas parcelas. Continua em andamento.
  v_first := public.bill_quote(v_co, v_quote, 3000000, current_date, '[{"amount_cents":1500000,"due_date":"2026-12-20","method":"pix","received":false},{"amount_cents":1500000,"due_date":"2027-01-20","method":"pix","received":false}]', ' 101 ', 'Etapa 1', false);
  if (select status from public.quotes where id = v_quote) <> 'approved' then raise exception 'FALHA medição: fechou na 1ª parte'; end if;
  if (select invoice_number from public.revenues where id = v_first) <> '101' then raise exception 'FALHA medição: NF da medição'; end if;
  if (select count(*) from public.receivables where revenue_id = v_first and deleted_at is null) <> 2 then raise exception 'FALHA medição: parcelas da medição'; end if;

  -- 2ª medição: 20%.
  v_second := public.bill_quote(v_co, v_quote, 2000000, current_date, '[]', '102', null, false);

  -- Passar do saldo (faltam R$ 50.000): recusa.
  begin
    perform public.bill_quote(v_co, v_quote, 5000001, current_date, '[]', null, null, false);
    raise exception 'FALHA medição: passou do saldo' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;

  -- Desfazer fora de ordem: recusa; o mais recente desfaz só as parcelas dele.
  begin
    perform public.undo_bill_quote(v_co, v_first);
    raise exception 'FALHA medição: desfez fora de ordem' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Baixa parcial na 1ª medição: o restante vira parcela nova da mesma medição.
  perform public.receive_installment(v_co, (select id from public.receivables where revenue_id = v_first order by due_date limit 1), current_date, 1000000, 'pix', '2027-02-01');
  if (select count(*) from public.receivables where revenue_id = v_first and deleted_at is null) <> 3 then raise exception 'FALHA medição: restante saiu da medição'; end if;
  perform public.undo_bill_quote(v_co, v_second);
  if (select count(*) from public.receivables where quote_id = v_quote and deleted_at is null) <> 3 then raise exception 'FALHA medição: desfazer levou parcelas de outra medição'; end if;
  v_second := public.bill_quote(v_co, v_quote, 2000000, current_date, '[]', '102', null, false);

  -- O resto: fecha sozinho quando o faturado chega ao contratado.
  v_third := public.bill_quote(v_co, v_quote, 5000000, current_date, '[]', '103', null, false);
  if (select status from public.quotes where id = v_quote) <> 'closed' then raise exception 'FALHA medição: não fechou no saldo zero'; end if;
  if (select sum(amount_cents) from public.revenues where quote_id = v_quote and deleted_at is null) <> 10000000 then raise exception 'FALHA medição: soma faturada'; end if;

  -- Fechado não fatura mais; aditivo reabre com o saldo do aditivo.
  begin
    perform public.bill_quote(v_co, v_quote, 100, current_date, '[]', null, null, false);
    raise exception 'FALHA medição: faturou fechado' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  v_addendum := public.add_quote_addendum(v_co, v_quote, 'Parede a mais', 1000000, 600000, current_date, 'Engenheiro do cliente');
  if (select status from public.quotes where id = v_quote) <> 'approved' then raise exception 'FALHA aditivo: não reabriu'; end if;
  if (select addenda_cents from public.quotes where id = v_quote) <> 1000000 then raise exception 'FALHA aditivo: soma no orçamento'; end if;
  if (select count(*) from public.revenues where quote_id = v_quote and deleted_at is null) <> 3 then raise exception 'FALHA aditivo: mexeu no faturado'; end if;

  -- Aditivo com data futura: recusa.
  begin
    perform public.add_quote_addendum(v_co, v_quote, 'Futuro', 100, null, current_date + 30, null);
    raise exception 'FALHA aditivo: aceitou data futura' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;

  -- Tirar o aditivo sem faturar nada dele: o saldo zera e o serviço volta a fechado.
  perform public.delete_quote_addendum(v_co, v_addendum);
  if (select status from public.quotes where id = v_quote) <> 'closed' or (select addenda_cents from public.quotes where id = v_quote) <> 0 then
    raise exception 'FALHA aditivo: tirar não voltou a fechado';
  end if;

  -- Com o aditivo faturado, não dá para tirar.
  v_addendum := public.add_quote_addendum(v_co, v_quote, 'Parede a mais', 1000000, null, current_date, null);
  perform public.bill_quote(v_co, v_quote, 1000000, current_date, '[]', null, null, false);
  begin
    perform public.delete_quote_addendum(v_co, v_addendum);
    raise exception 'FALHA aditivo: tirou já faturado' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;

  -- Concluir com menos: fatura parte e conclui (desconto no fim).
  perform public.add_quote_addendum(v_co, v_quote, 'Pintura', 500000, null, current_date, null);
  perform public.bill_quote(v_co, v_quote, 300000, current_date, '[]', null, null, true);
  if (select status from public.quotes where id = v_quote) <> 'closed' then raise exception 'FALHA medição: concluir com menos'; end if;

  -- Cancelar aprovado com faturamento: recusa.
  perform public.add_quote_addendum(v_co, v_quote, 'Extra', 100000, null, current_date, null);
  begin
    perform public.transition_quote(v_co, v_quote, 'cancel');
    raise exception 'FALHA medição: cancelou com faturamento' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Concluir sem faturar o resto.
  perform public.finish_quote(v_co, v_quote);
  if (select status from public.quotes where id = v_quote) <> 'closed' then raise exception 'FALHA medição: concluir sem faturar'; end if;

  -- Fechamento de sempre (close_quote) ainda fatura tudo e fecha; desfazer volta a aprovado.
  perform public.close_quote(v_co, 'e5f09000-0000-4000-8000-000000000002', 5000, current_date, '[]');
  if (select status from public.quotes where id = 'e5f09000-0000-4000-8000-000000000002') <> 'closed' then raise exception 'FALHA medição: close_quote'; end if;
  perform public.undo_close_quote(v_co, 'e5f09000-0000-4000-8000-000000000002');
  if (select status from public.quotes where id = 'e5f09000-0000-4000-8000-000000000002') <> 'approved' then raise exception 'FALHA medição: undo_close_quote'; end if;

  -- Empresa B: a A não fatura, não inclui aditivo, não mexe na NF da B.
  begin
    perform public.bill_quote(v_co, 'e5f09000-0000-4000-8000-000000000003', 100, current_date, '[]', null, null, false);
    raise exception 'FALHA medição: faturou a B' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.add_quote_addendum(v_co, 'e5f09000-0000-4000-8000-000000000003', 'X', 100, null, current_date, null);
    raise exception 'FALHA aditivo: incluiu na B' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.bill_quote('e5f0c000-0000-4000-8000-00000000000b', 'e5f09000-0000-4000-8000-000000000003', 100, current_date, '[]', null, null, false);
    raise exception 'FALHA medição: faturou como B' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
end $$;

-- Dono da B: não vê os aditivos nem os faturamentos da A, e não desfaz nem muda NF da A.
select set_config('request.jwt.claims', '{"sub":"e5f00000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
declare v_revenue uuid;
begin
  if exists (select 1 from public.quote_addenda where company_id = 'e5f0c000-0000-4000-8000-00000000000a') then
    raise exception 'FALHA aditivo: B viu aditivo da A';
  end if;
  if exists (select 1 from public.revenues where company_id = 'e5f0c000-0000-4000-8000-00000000000a') then
    raise exception 'FALHA medição: B viu faturamento da A';
  end if;
  select id into v_revenue from public.revenues where quote_id = 'e5f09000-0000-4000-8000-000000000001' limit 1;
  begin
    perform public.set_revenue_invoice_number('e5f0c000-0000-4000-8000-00000000000b', (select id from public.revenues where company_id = 'e5f0c000-0000-4000-8000-00000000000a' limit 1), '999');
    raise exception 'FALHA medição: B mudou NF da A' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
end $$;

-- Member da A: não vê aditivos (custo previsto) nem faturamentos.
select set_config('request.jwt.claims', '{"sub":"e5f00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.quote_addenda) then raise exception 'FALHA aditivo: member viu aditivo'; end if;
  if exists (select 1 from public.revenues) then raise exception 'FALHA medição: member viu faturamento'; end if;
end $$;

-- Sem escrita direta na tabela de aditivos.
select set_config('request.jwt.claims', '{"sub":"e5f00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$ begin
  insert into public.quote_addenda (company_id, quote_id, description, amount_cents, approved_on)
  values ('e5f0c000-0000-4000-8000-00000000000a', 'e5f09000-0000-4000-8000-000000000001', 'Direto', 100, current_date);
  raise exception 'FALHA aditivo: inseriu direto' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;

rollback;
\echo 'Medição e aditivo: OK'
