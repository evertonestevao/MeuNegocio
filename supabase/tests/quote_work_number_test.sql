-- Número da obra: entra sozinho na aprovação (o próximo da sequência), não se repete na empresa, só o
-- escritório troca, só em aprovado ou fechado, e uma empresa não mexe na outra. Transação com ROLLBACK.
\set ON_ERROR_STOP on
begin;
set local timezone = 'America/Sao_Paulo';

insert into auth.users (id, email, aud, role, instance_id, email_confirmed_at, raw_user_meta_data) values
  ('b2600000-0000-4000-8000-000000000001', 'wn-owner-a@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('b2600000-0000-4000-8000-000000000002', 'wn-tech-a@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('b2600000-0000-4000-8000-000000000003', 'wn-owner-b@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}');
insert into public.companies (id, name, slug, created_by) values
  ('b260c000-0000-4000-8000-00000000000a', 'Obras A', 'obras-a', 'b2600000-0000-4000-8000-000000000001'),
  ('b260c000-0000-4000-8000-00000000000b', 'Obras B', 'obras-b', 'b2600000-0000-4000-8000-000000000003');
insert into public.company_members (company_id, user_id, role) values
  ('b260c000-0000-4000-8000-00000000000a', 'b2600000-0000-4000-8000-000000000001', 'owner'),
  ('b260c000-0000-4000-8000-00000000000a', 'b2600000-0000-4000-8000-000000000002', 'technician'),
  ('b260c000-0000-4000-8000-00000000000b', 'b2600000-0000-4000-8000-000000000003', 'owner');
insert into public.quotes (id, company_id, number, status) values
  ('b2609000-0000-4000-8000-000000000001', 'b260c000-0000-4000-8000-00000000000a', 1, 'sent'),
  ('b2609000-0000-4000-8000-000000000002', 'b260c000-0000-4000-8000-00000000000a', 2, 'sent'),
  ('b2609000-0000-4000-8000-000000000003', 'b260c000-0000-4000-8000-00000000000a', 3, 'draft'),
  ('b2609000-0000-4000-8000-000000000004', 'b260c000-0000-4000-8000-00000000000b', 1, 'sent');

-- Aprovar dá o próximo número da empresa; cada empresa tem a sua sequência.
update public.quotes set status = 'approved', approved_at = now() where id = 'b2609000-0000-4000-8000-000000000001';
update public.quotes set status = 'approved', approved_at = now() where id = 'b2609000-0000-4000-8000-000000000004';
do $$ begin
  if (select work_number from public.quotes where id = 'b2609000-0000-4000-8000-000000000001') <> 1 then raise exception 'FALHA obra: primeira aprovação não ganhou 1'; end if;
  if (select work_number from public.quotes where id = 'b2609000-0000-4000-8000-000000000004') <> 1 then raise exception 'FALHA obra: a B não começou do 1'; end if;
  if (select work_number from public.quotes where id = 'b2609000-0000-4000-8000-000000000003') is not null then raise exception 'FALHA obra: rascunho com número'; end if;
end $$;

set local role authenticated;

-- Técnico não troca.
select set_config('request.jwt.claims', '{"sub":"b2600000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  perform public.set_quote_work_number('b260c000-0000-4000-8000-00000000000a', 'b2609000-0000-4000-8000-000000000001', 129);
  raise exception 'FALHA obra: técnico trocou' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;

select set_config('request.jwt.claims', '{"sub":"b2600000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  v_co uuid := 'b260c000-0000-4000-8000-00000000000a';
begin
  -- Número da planilha: 129. A próxima aprovação segue dele.
  perform public.set_quote_work_number(v_co, 'b2609000-0000-4000-8000-000000000001', 129);
  if (select work_number from public.quotes where id = 'b2609000-0000-4000-8000-000000000001') <> 129 then raise exception 'FALHA obra: não trocou'; end if;
end $$;
reset role;
update public.quotes set status = 'approved', approved_at = now() where id = 'b2609000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b2600000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  v_co uuid := 'b260c000-0000-4000-8000-00000000000a';
begin
  if (select work_number from public.quotes where id = 'b2609000-0000-4000-8000-000000000002') <> 130 then raise exception 'FALHA obra: não seguiu do 129'; end if;
  -- Repetido na mesma empresa.
  begin
    perform public.set_quote_work_number(v_co, 'b2609000-0000-4000-8000-000000000002', 129);
    raise exception 'FALHA obra: aceitou número repetido' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Rascunho não tem número.
  begin
    perform public.set_quote_work_number(v_co, 'b2609000-0000-4000-8000-000000000003', 200);
    raise exception 'FALHA obra: deu número a rascunho' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Fora da faixa.
  begin
    perform public.set_quote_work_number(v_co, 'b2609000-0000-4000-8000-000000000002', 0);
    raise exception 'FALHA obra: aceitou zero' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Orçamento da B pela empresa A: não acha.
  begin
    perform public.set_quote_work_number(v_co, 'b2609000-0000-4000-8000-000000000004', 500);
    raise exception 'FALHA obra: mexeu na B' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Empresa B pela A: sem permissão.
  begin
    perform public.set_quote_work_number('b260c000-0000-4000-8000-00000000000b', 'b2609000-0000-4000-8000-000000000004', 500);
    raise exception 'FALHA obra: escreveu como B' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo 'Número da obra: OK'
