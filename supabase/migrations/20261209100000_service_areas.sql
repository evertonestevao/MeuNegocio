-- Área do serviço (Civil, Elétrica, Mecânica...): cada empresa cadastra as suas e classifica o
-- orçamento/obra. Os gastos ligados à obra entram na área dela, e o Financeiro mostra o resultado por
-- área. Classificação: trocar a área não muda valor nenhum.

create table public.service_areas (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 60),
  active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, id)
);

create unique index service_areas_company_name_key on public.service_areas (company_id, lower(trim(name))) where deleted_at is null;

create trigger set_service_areas_updated_at before update on public.service_areas
  for each row execute function public.set_updated_at();

-- Lê quem faz orçamento (escritório); cadastra quem administra (owner e admin).
alter table public.service_areas enable row level security;
revoke all on public.service_areas from anon, authenticated;
grant select, insert, update on public.service_areas to authenticated;

create policy "service_areas_select_office" on public.service_areas
  for select to authenticated using (public.is_company_office(company_id));
create policy "service_areas_insert_admin" on public.service_areas
  for insert to authenticated with check (public.is_company_admin(company_id));
create policy "service_areas_update_admin" on public.service_areas
  for update to authenticated using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

alter table public.quotes
  add column area_id uuid,
  add constraint quotes_area_fkey foreign key (company_id, area_id) references public.service_areas (company_id, id);

create index quotes_area_idx on public.quotes (company_id, area_id) where area_id is not null and deleted_at is null;

-- Classificar o orçamento: em qualquer situação, por quem edita orçamentos. Área nova precisa estar
-- ativa e não excluída; null tira a área.
create or replace function public.set_quote_area(p_company_id uuid, p_quote_id uuid, p_area_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_company_office(p_company_id) then
    raise exception 'Sem permissão para classificar o orçamento' using errcode = '42501';
  end if;
  if p_area_id is not null and not exists (
    select 1 from public.service_areas
    where id = p_area_id and company_id = p_company_id and active and deleted_at is null
  ) then
    raise exception 'Área não encontrada.' using errcode = 'P0001';
  end if;
  update public.quotes set area_id = p_area_id
  where id = p_quote_id and company_id = p_company_id and deleted_at is null;
  if not found then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.set_quote_area(uuid, uuid, uuid) from public, anon;
grant execute on function public.set_quote_area(uuid, uuid, uuid) to authenticated;
