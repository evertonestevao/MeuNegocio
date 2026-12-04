-- Visita técnica → orçamento: só o escritório liga, só orçamento do mesmo cliente e da mesma empresa,
-- e só visita ainda sem orçamento. Transação com ROLLBACK.
\set ON_ERROR_STOP on
begin;
set local timezone = 'America/Sao_Paulo';

insert into auth.users (id, email, aud, role, instance_id, email_confirmed_at, raw_user_meta_data) values
  ('a1500000-0000-4000-8000-000000000001', 'vq-owner-a@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('a1500000-0000-4000-8000-000000000002', 'vq-tech-a@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('a1500000-0000-4000-8000-000000000003', 'vq-owner-b@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}');
insert into public.companies (id, name, slug, created_by) values
  ('a150c000-0000-4000-8000-00000000000a', 'Visita A', 'visita-a', 'a1500000-0000-4000-8000-000000000001'),
  ('a150c000-0000-4000-8000-00000000000b', 'Visita B', 'visita-b', 'a1500000-0000-4000-8000-000000000003');
insert into public.company_members (company_id, user_id, role) values
  ('a150c000-0000-4000-8000-00000000000a', 'a1500000-0000-4000-8000-000000000001', 'owner'),
  ('a150c000-0000-4000-8000-00000000000a', 'a1500000-0000-4000-8000-000000000002', 'technician'),
  ('a150c000-0000-4000-8000-00000000000b', 'a1500000-0000-4000-8000-000000000003', 'owner');
insert into public.clients (id, company_id, name) values
  ('a150e000-0000-4000-8000-000000000001', 'a150c000-0000-4000-8000-00000000000a', 'Hotel'),
  ('a150e000-0000-4000-8000-000000000002', 'a150c000-0000-4000-8000-00000000000a', 'Fábrica'),
  ('a150e000-0000-4000-8000-000000000003', 'a150c000-0000-4000-8000-00000000000b', 'Cliente B');
insert into public.client_locations (id, company_id, client_id, name, address) values
  ('a150f000-0000-4000-8000-000000000001', 'a150c000-0000-4000-8000-00000000000a', 'a150e000-0000-4000-8000-000000000001', 'Sede', 'Rua A, 1'),
  ('a150f000-0000-4000-8000-000000000003', 'a150c000-0000-4000-8000-00000000000b', 'a150e000-0000-4000-8000-000000000003', 'Sede', 'Rua B, 1');
insert into public.quotes (id, company_id, number, client_id) values
  ('a1509000-0000-4000-8000-000000000001', 'a150c000-0000-4000-8000-00000000000a', 1, 'a150e000-0000-4000-8000-000000000001'),
  ('a1509000-0000-4000-8000-000000000002', 'a150c000-0000-4000-8000-00000000000a', 2, 'a150e000-0000-4000-8000-000000000002'),
  ('a1509000-0000-4000-8000-000000000003', 'a150c000-0000-4000-8000-00000000000b', 1, 'a150e000-0000-4000-8000-000000000003');
insert into public.visits (id, company_id, client_id, location_id, kind, visit_date, starts_at, ends_at, status) values
  ('a1508000-0000-4000-8000-000000000001', 'a150c000-0000-4000-8000-00000000000a', 'a150e000-0000-4000-8000-000000000001',
   'a150f000-0000-4000-8000-000000000001', 'assessment', current_date, '08:00', '09:00', 'completed'),
  ('a1508000-0000-4000-8000-000000000003', 'a150c000-0000-4000-8000-00000000000b', 'a150e000-0000-4000-8000-000000000003',
   'a150f000-0000-4000-8000-000000000003', 'assessment', current_date, '08:00', '09:00', 'completed');

set local role authenticated;

-- Técnico da A não liga.
select set_config('request.jwt.claims', '{"sub":"a1500000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  perform public.link_visit_quote('a150c000-0000-4000-8000-00000000000a', 'a1508000-0000-4000-8000-000000000001', 'a1509000-0000-4000-8000-000000000001');
  raise exception 'FALHA visita-orçamento: técnico ligou' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;

select set_config('request.jwt.claims', '{"sub":"a1500000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  v_co uuid := 'a150c000-0000-4000-8000-00000000000a';
  v_visit uuid := 'a1508000-0000-4000-8000-000000000001';
begin
  -- Orçamento de outro cliente.
  begin
    perform public.link_visit_quote(v_co, v_visit, 'a1509000-0000-4000-8000-000000000002');
    raise exception 'FALHA visita-orçamento: ligou orçamento de outro cliente' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Orçamento da outra empresa, pela empresa A.
  begin
    perform public.link_visit_quote(v_co, v_visit, 'a1509000-0000-4000-8000-000000000003');
    raise exception 'FALHA visita-orçamento: ligou orçamento da B' using errcode = 'MN999';
  exception when sqlstate 'P0001' or foreign_key_violation then null; end;
  -- Visita da B, pela empresa B: sem permissão.
  begin
    perform public.link_visit_quote('a150c000-0000-4000-8000-00000000000b', 'a1508000-0000-4000-8000-000000000003', 'a1509000-0000-4000-8000-000000000003');
    raise exception 'FALHA visita-orçamento: ligou na B' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;

  -- O certo: liga.
  perform public.link_visit_quote(v_co, v_visit, 'a1509000-0000-4000-8000-000000000001');
  if (select quote_id from public.visits where id = v_visit) is distinct from 'a1509000-0000-4000-8000-000000000001' then
    raise exception 'FALHA visita-orçamento: não ligou';
  end if;
  -- Já ligada: não troca.
  begin
    perform public.link_visit_quote(v_co, v_visit, 'a1509000-0000-4000-8000-000000000001');
    raise exception 'FALHA visita-orçamento: religou visita já ligada' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
end $$;
rollback;
\echo 'Visita técnica → orçamento: OK'
