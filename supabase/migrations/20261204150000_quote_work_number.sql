-- Número da obra (ou do serviço, OS, contrato: a empresa escolhe a palavra, ou não usa). O orçamento continua com o
-- número dele; o número da obra só existe depois da aprovação e segue uma sequência própria: ao aprovar,
-- entra o próximo (maior já usado + 1), e o escritório pode trocar (para lançar obras antigas com o
-- número da planilha, por exemplo). Não se repete na empresa. Sem tabela nova.

alter table public.company_profiles
  -- 'none': a empresa não usa número de obra (o padrão; nada muda nas telas dela).
  add column work_label text not null default 'none' check (work_label in ('none', 'obra', 'servico', 'os', 'contrato'));

alter table public.quotes
  add column work_number integer check (work_number between 1 and 999999);

create unique index quotes_work_number_idx
  on public.quotes (company_id, work_number)
  where work_number is not null and deleted_at is null;

-- Próximo número da obra: o maior já usado + 1 (inclui os excluídos, para não reaproveitar).
create or replace function public.next_work_number(p_company_id uuid)
returns integer
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(max(work_number), 0) + 1 from public.quotes where company_id = p_company_id;
$$;

revoke execute on function public.next_work_number(uuid) from public, anon, authenticated;

-- Aprovado (pelo escritório ou pelo cliente no link): ganha o próximo número, se ainda não tem.
create or replace function public.assign_work_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and new.work_number is null then
    -- Duas aprovações ao mesmo tempo não pegam o mesmo número.
    perform pg_advisory_xact_lock(hashtext('quote_work_number:' || new.company_id::text));
    new.work_number := public.next_work_number(new.company_id);
  end if;
  return new;
end;
$$;

revoke execute on function public.assign_work_number() from public, anon, authenticated;

create trigger assign_work_number
  before update of status on public.quotes
  for each row execute function public.assign_work_number();

-- Trocar o número da obra de um orçamento aprovado ou fechado. Escritório (quem aprova).
create or replace function public.set_quote_work_number(p_company_id uuid, p_quote_id uuid, p_number integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_company_office(p_company_id) then
    raise exception 'Sem permissão para alterar o número' using errcode = '42501';
  end if;
  if p_number is null or p_number < 1 or p_number > 999999 then
    raise exception 'Informe um número de 1 a 999999.' using errcode = 'P0001';
  end if;
  begin
    update public.quotes
    set work_number = p_number
    where id = p_quote_id
      and company_id = p_company_id
      and deleted_at is null
      and status in ('approved', 'closed');
  exception when unique_violation then
    raise exception 'O número % já é de outro serviço.', p_number using errcode = 'P0001';
  end;
  if not found then
    raise exception 'Só orçamento aprovado ou fechado tem número.' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.set_quote_work_number(uuid, uuid, integer) from public, anon;
grant execute on function public.set_quote_work_number(uuid, uuid, integer) to authenticated;

-- Obras que já estavam aprovadas ou fechadas ganham número na ordem em que foram aprovadas, para a
-- sequência começar inteira. A empresa troca depois, se quiser os números da planilha.
with ordered as (
  select id, row_number() over (partition by company_id order by coalesce(approved_at, created_at), number) as n
  from public.quotes
  where status in ('approved', 'closed') and deleted_at is null and work_number is null
)
update public.quotes q set work_number = ordered.n from ordered where q.id = ordered.id;
