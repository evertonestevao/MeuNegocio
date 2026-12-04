-- Visita técnica → orçamento. "Fazer orçamento" na visita técnica cria o orçamento já ligado a ela:
-- a visita passa a ter o quote_id do orçamento novo. Só o escritório, só orçamento do mesmo cliente
-- e da mesma empresa, e só visita que ainda não tem orçamento. Sem tabela nova.

create or replace function public.link_visit_quote(p_company_id uuid, p_visit_id uuid, p_quote_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_company_office(p_company_id) then
    raise exception 'Sem permissão para ligar a visita ao orçamento' using errcode = '42501';
  end if;

  update public.visits v
  set quote_id = p_quote_id
  where v.id = p_visit_id
    and v.company_id = p_company_id
    and v.deleted_at is null
    and v.quote_id is null
    and exists (
      select 1 from public.quotes q
      where q.id = p_quote_id
        and q.company_id = p_company_id
        and q.deleted_at is null
        and q.client_id = v.client_id
    );
  if not found then
    raise exception 'A visita não pôde ser ligada a este orçamento.' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.link_visit_quote(uuid, uuid, uuid) from public, anon;
grant execute on function public.link_visit_quote(uuid, uuid, uuid) to authenticated;
