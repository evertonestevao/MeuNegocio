-- Áreas do serviço: isolamento entre empresas, papéis e classificação do orçamento. Transação com ROLLBACK.
\set ON_ERROR_STOP on
begin;
set local timezone = 'America/Sao_Paulo';

insert into auth.users (id, email, aud, role, instance_id, email_confirmed_at, raw_user_meta_data) values
  ('c3a00000-0000-4000-8000-000000000001', 'area-owner-a@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('c3a00000-0000-4000-8000-000000000002', 'area-member-a@test.local', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('c3a00000-0000-4000-8000-000000000004', 'area-tech-a@test.local',   'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}'),
  ('c3a00000-0000-4000-8000-000000000003', 'area-owner-b@test.local',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now(), '{}');
insert into public.companies (id, name, slug, created_by) values
  ('c3a0c000-0000-4000-8000-00000000000a', 'Areas A', 'areas-a', 'c3a00000-0000-4000-8000-000000000001'),
  ('c3a0c000-0000-4000-8000-00000000000b', 'Areas B', 'areas-b', 'c3a00000-0000-4000-8000-000000000003');
-- Três pessoas numa empresa sem plano passariam do limite de membros: só o cadastro do teste pula os gatilhos.
set local session_replication_role = replica;
insert into public.company_members (company_id, user_id, role) values
  ('c3a0c000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-000000000001', 'owner'),
  ('c3a0c000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-000000000002', 'member'),
  ('c3a0c000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-000000000004', 'technician'),
  ('c3a0c000-0000-4000-8000-00000000000b', 'c3a00000-0000-4000-8000-000000000003', 'owner');
set local session_replication_role = origin;
insert into public.service_areas (id, company_id, name) values
  ('c3a0a000-0000-4000-8000-00000000000a', 'c3a0c000-0000-4000-8000-00000000000a', 'Elétrica'),
  ('c3a0a000-0000-4000-8000-00000000000b', 'c3a0c000-0000-4000-8000-00000000000b', 'Civil B');
insert into public.quotes (id, company_id, number, status) values
  ('c3a09000-0000-4000-8000-00000000000a', 'c3a0c000-0000-4000-8000-00000000000a', 1, 'closed'),
  ('c3a09000-0000-4000-8000-00000000000b', 'c3a0c000-0000-4000-8000-00000000000b', 1, 'draft');

set local role anon;
do $$ begin
  perform 1 from public.service_areas;
  raise exception 'FALHA áreas: anon leu' using errcode = 'MN999';
exception when insufficient_privilege then null; end $$;
reset role;
set local role authenticated;

-- Técnico: não lê nem classifica.
select set_config('request.jwt.claims', '{"sub":"c3a00000-0000-4000-8000-000000000004","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.service_areas) then raise exception 'FALHA áreas: técnico leu'; end if;
  begin
    perform public.set_quote_area('c3a0c000-0000-4000-8000-00000000000a', 'c3a09000-0000-4000-8000-00000000000a', 'c3a0a000-0000-4000-8000-00000000000a');
    raise exception 'FALHA áreas: técnico classificou' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
end $$;

-- Member: lê e classifica (inclusive orçamento fechado), não cadastra.
select set_config('request.jwt.claims', '{"sub":"c3a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.service_areas;
  if n <> 1 then raise exception 'FALHA áreas: member vê % áreas', n; end if;
  begin
    insert into public.service_areas (company_id, name) values ('c3a0c000-0000-4000-8000-00000000000a', 'Do member');
    raise exception 'FALHA áreas: member cadastrou' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
  perform public.set_quote_area('c3a0c000-0000-4000-8000-00000000000a', 'c3a09000-0000-4000-8000-00000000000a', 'c3a0a000-0000-4000-8000-00000000000a');
  if (select area_id from public.quotes where id = 'c3a09000-0000-4000-8000-00000000000a') is distinct from 'c3a0a000-0000-4000-8000-00000000000a' then
    raise exception 'FALHA áreas: member não classificou';
  end if;
end $$;

-- Owner da A: cadastra; não usa área da B; não mexe na B.
select set_config('request.jwt.claims', '{"sub":"c3a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare v_new uuid;
begin
  insert into public.service_areas (company_id, name) values ('c3a0c000-0000-4000-8000-00000000000a', 'Civil') returning id into v_new;
  begin
    insert into public.service_areas (company_id, name) values ('c3a0c000-0000-4000-8000-00000000000a', 'civil');
    raise exception 'FALHA áreas: nome repetido aceito' using errcode = 'MN999';
  exception when unique_violation then null; end;
  begin
    insert into public.service_areas (company_id, name) values ('c3a0c000-0000-4000-8000-00000000000b', 'Invasora');
    raise exception 'FALHA áreas: cadastrou na B' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
  -- Área da B no orçamento da A.
  begin
    perform public.set_quote_area('c3a0c000-0000-4000-8000-00000000000a', 'c3a09000-0000-4000-8000-00000000000a', 'c3a0a000-0000-4000-8000-00000000000b');
    raise exception 'FALHA áreas: usou área da B' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Gravar direto também não passa (FK composta pela empresa).
  begin
    update public.quotes set area_id = 'c3a0a000-0000-4000-8000-00000000000b' where id = 'c3a09000-0000-4000-8000-00000000000a';
  exception when foreign_key_violation or insufficient_privilege then null; end;
  if (select area_id from public.quotes where id = 'c3a09000-0000-4000-8000-00000000000a') = 'c3a0a000-0000-4000-8000-00000000000b' then
    raise exception 'FALHA áreas: orçamento da A ficou com área da B';
  end if;
  -- Área desativada não é oferecida para classificar de novo.
  update public.service_areas set active = false where id = v_new;
  begin
    perform public.set_quote_area('c3a0c000-0000-4000-8000-00000000000a', 'c3a09000-0000-4000-8000-00000000000a', v_new);
    raise exception 'FALHA áreas: usou área inativa' using errcode = 'MN999';
  exception when sqlstate 'P0001' then null; end;
  -- Orçamento da B pela A.
  begin
    perform public.set_quote_area('c3a0c000-0000-4000-8000-00000000000b', 'c3a09000-0000-4000-8000-00000000000b', null);
    raise exception 'FALHA áreas: classificou na B' using errcode = 'MN999';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.service_areas where company_id = 'c3a0c000-0000-4000-8000-00000000000b') then
    raise exception 'FALHA áreas: A leu áreas da B';
  end if;
end $$;
rollback;
\echo 'Áreas do serviço: OK'
