-- Nota fiscal do orçamento: só owner/admin da empresa, só aprovado ou fechado, formato conferido.
\set ON_ERROR_STOP on
begin;
set local timezone = 'America/Sao_Paulo';

insert into auth.users (id, email, aud, role, instance_id, email_confirmed_at, raw_user_meta_data) values
  ('d4f00000-0000-4000-8000-000000000001', 'nf-owner-a@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('d4f00000-0000-4000-8000-000000000002', 'nf-member-a@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('d4f00000-0000-4000-8000-000000000003', 'nf-owner-b@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}');
insert into public.companies (id, name, slug, created_by) values
  ('d4f0c000-0000-4000-8000-00000000000a', 'NF A', 'nf-a', 'd4f00000-0000-4000-8000-000000000001'),
  ('d4f0c000-0000-4000-8000-00000000000b', 'NF B', 'nf-b', 'd4f00000-0000-4000-8000-000000000003');
insert into public.company_members (company_id, user_id, role) values
  ('d4f0c000-0000-4000-8000-00000000000a', 'd4f00000-0000-4000-8000-000000000001', 'owner'),
  ('d4f0c000-0000-4000-8000-00000000000a', 'd4f00000-0000-4000-8000-000000000002', 'member'),
  ('d4f0c000-0000-4000-8000-00000000000b', 'd4f00000-0000-4000-8000-000000000003', 'owner');
insert into public.quotes (id, company_id, number, status) values
  ('d4f09000-0000-4000-8000-000000000001', 'd4f0c000-0000-4000-8000-00000000000a', 1, 'closed'),
  ('d4f09000-0000-4000-8000-000000000002', 'd4f0c000-0000-4000-8000-00000000000a', 2, 'draft'),
  ('d4f09000-0000-4000-8000-000000000003', 'd4f0c000-0000-4000-8000-00000000000b', 1, 'closed');

set local role authenticated;

-- Member não informa.
select set_config('request.jwt.claims', '{"sub":"d4f00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  perform public.set_quote_invoice_number('d4f0c000-0000-4000-8000-00000000000a', 'd4f09000-0000-4000-8000-000000000001', '1234');
  raise exception 'FALHA NF: member informou' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;

select set_config('request.jwt.claims', '{"sub":"d4f00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare v_co uuid := 'd4f0c000-0000-4000-8000-00000000000a';
begin
  perform public.set_quote_invoice_number(v_co, 'd4f09000-0000-4000-8000-000000000001', ' 001.234-5 ');
  if (select invoice_number from public.quotes where id = 'd4f09000-0000-4000-8000-000000000001') <> '001.234-5' then
    raise exception 'FALHA NF: não gravou';
  end if;
  -- Vazio tira.
  perform public.set_quote_invoice_number(v_co, 'd4f09000-0000-4000-8000-000000000001', '');
  if (select invoice_number from public.quotes where id = 'd4f09000-0000-4000-8000-000000000001') is not null then
    raise exception 'FALHA NF: vazio não tirou';
  end if;
  begin
    perform public.set_quote_invoice_number(v_co, 'd4f09000-0000-4000-8000-000000000001', '12#34');
    raise exception 'FALHA NF: aceitou caractere inválido' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.set_quote_invoice_number(v_co, 'd4f09000-0000-4000-8000-000000000002', '1234');
    raise exception 'FALHA NF: aceitou rascunho' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Orçamento da B pela A: não acha; empresa B: sem permissão.
  begin
    perform public.set_quote_invoice_number(v_co, 'd4f09000-0000-4000-8000-000000000003', '1234');
    raise exception 'FALHA NF: mexeu na B' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.set_quote_invoice_number('d4f0c000-0000-4000-8000-00000000000b', 'd4f09000-0000-4000-8000-000000000003', '1234');
    raise exception 'FALHA NF: escreveu como B' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo 'Nota fiscal: OK'
