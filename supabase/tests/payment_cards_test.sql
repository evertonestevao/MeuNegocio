-- Cartões da empresa: isolamento entre empresas, papéis e cartão no gasto. Transação com ROLLBACK.
\set ON_ERROR_STOP on
begin;
set local timezone = 'America/Sao_Paulo';

insert into auth.users (id, email, aud, role, instance_id, email_confirmed_at, raw_user_meta_data) values
  ('cb700000-0000-4000-8000-000000000001', 'card-owner-a@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('cb700000-0000-4000-8000-000000000002', 'card-member-a@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('cb700000-0000-4000-8000-000000000003', 'card-owner-b@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}');
insert into public.companies (id, name, slug, created_by) values
  ('cb70c000-0000-4000-8000-00000000000a', 'Cartao A', 'card-a', 'cb700000-0000-4000-8000-000000000001'),
  ('cb70c000-0000-4000-8000-00000000000b', 'Cartao B', 'card-b', 'cb700000-0000-4000-8000-000000000003');
insert into public.company_members (company_id, user_id, role) values
  ('cb70c000-0000-4000-8000-00000000000a', 'cb700000-0000-4000-8000-000000000001', 'owner'),
  ('cb70c000-0000-4000-8000-00000000000a', 'cb700000-0000-4000-8000-000000000002', 'member'),
  ('cb70c000-0000-4000-8000-00000000000b', 'cb700000-0000-4000-8000-000000000003', 'owner');
insert into public.payment_cards (id, company_id, name) values
  ('cb70d000-0000-4000-8000-00000000000a', 'cb70c000-0000-4000-8000-00000000000a', 'Nubank'),
  ('cb70d000-0000-4000-8000-00000000000b', 'cb70c000-0000-4000-8000-00000000000b', 'Visa');

-- Sem sessão: nada.
set local role anon;
do $$ begin
  perform 1 from public.payment_cards;
  raise exception 'FALHA cartões: anon leu a tabela' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;
reset role;

set local role authenticated;
-- Member da A: não vê nem cria.
select set_config('request.jwt.claims', '{"sub":"cb700000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.payment_cards) then raise exception 'FALHA cartões: member leu'; end if;
  begin
    insert into public.payment_cards (company_id, name) values ('cb70c000-0000-4000-8000-00000000000a', 'Do member');
    raise exception 'FALHA cartões: member criou' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
end $$;

-- Owner da A: só os dela; não escreve na B; cartão da B é recusado no gasto.
select set_config('request.jwt.claims', '{"sub":"cb700000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  v_co uuid := 'cb70c000-0000-4000-8000-00000000000a';
  v_card uuid := 'cb70d000-0000-4000-8000-00000000000a';
  v_cat uuid := (select id from public.expense_categories where company_id = 'cb70c000-0000-4000-8000-00000000000a' limit 1);
  v_fields jsonb;
  v_inst jsonb := jsonb_build_array(jsonb_build_object('due_date', current_date, 'amount_cents', 1000, 'paid_on', null));
  v_id uuid;
  n integer;
begin
  select count(*) into n from public.payment_cards;
  if n <> 1 then raise exception 'FALHA cartões: owner A vê % cartões', n; end if;
  begin
    insert into public.payment_cards (company_id, name) values ('cb70c000-0000-4000-8000-00000000000b', 'Invasor');
    raise exception 'FALHA cartões: criou na empresa B' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
  update public.payment_cards set name = 'Invadido' where id = 'cb70d000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA cartões: alterou cartão da B'; end if;
  begin
    insert into public.payment_cards (company_id, name) values (v_co, '4111 1111 1111 1111');
    raise exception 'FALHA cartões: aceitou número de cartão' using errcode = 'MN999';
  exception when check_violation then null; end;

  v_fields := jsonb_build_object('description', 'Compra', 'category_id', v_cat, 'amount_cents', 1000, 'expense_date', current_date, 'payment_method', 'credit');
  begin
    perform public.save_expense(v_co, null, v_fields || '{"card_id":"cb70d000-0000-4000-8000-00000000000b"}', v_inst);
    raise exception 'FALHA cartões: usou cartão da B' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;

  v_id := public.save_expense(v_co, null, v_fields || jsonb_build_object('card_id', v_card), v_inst);
  if (select card_id from public.expenses where id = v_id) is distinct from v_card then raise exception 'FALHA cartões: não gravou o cartão'; end if;
  -- Código antigo, sem card_id, não apaga o cartão.
  perform public.save_expense(v_co, v_id, v_fields, null);
  if (select card_id from public.expenses where id = v_id) is distinct from v_card then raise exception 'FALHA cartões: edição sem card_id apagou o cartão'; end if;
  -- Cartão excluído continua no gasto que já o usava, mas não entra em gasto novo.
  update public.payment_cards set deleted_at = now() where id = v_card;
  perform public.save_expense(v_co, v_id, v_fields || jsonb_build_object('card_id', v_card), null);
  begin
    perform public.save_expense(v_co, null, v_fields || jsonb_build_object('card_id', v_card), v_inst);
    raise exception 'FALHA cartões: usou cartão excluído' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Fora do crédito, sem cartão.
  perform public.save_expense(v_co, v_id, v_fields || jsonb_build_object('payment_method', 'pix', 'card_id', v_card), null);
  if (select card_id from public.expenses where id = v_id) is not null then raise exception 'FALHA cartões: pix com cartão'; end if;
end $$;

-- Owner da B não vê o da A.
select set_config('request.jwt.claims', '{"sub":"cb700000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.payment_cards where company_id = 'cb70c000-0000-4000-8000-00000000000a') then raise exception 'FALHA cartões: B leu a A'; end if;
end $$;
rollback;
\echo 'Cartões: OK'
