-- Número da nota fiscal do serviço: informado ao fechar e faturar, ou depois, no orçamento aprovado ou
-- fechado. Fica no orçamento (não no lançamento do faturamento), então desfazer e refazer o fechamento
-- não perde o número. Só quem fecha orçamento (owner e admin). Sem tabela nova.

alter table public.quotes
  add column invoice_number text
    check (invoice_number is null or invoice_number ~ '^[0-9A-Za-z./ -]{1,30}$');

create or replace function public.set_quote_invoice_number(p_company_id uuid, p_quote_id uuid, p_invoice_number text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_number text := nullif(btrim(p_invoice_number), '');
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'Sem permissão para informar a nota fiscal' using errcode = '42501';
  end if;
  if v_number is not null and v_number !~ '^[0-9A-Za-z./ -]{1,30}$' then
    raise exception 'Nota fiscal: use até 30 letras, números, ponto, barra ou traço.' using errcode = 'P0001';
  end if;
  update public.quotes
  set invoice_number = v_number
  where id = p_quote_id
    and company_id = p_company_id
    and deleted_at is null
    and status in ('approved', 'closed');
  if not found then
    raise exception 'A nota fiscal só pode ser informada em orçamento aprovado ou fechado.' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.set_quote_invoice_number(uuid, uuid, text) from public, anon;
grant execute on function public.set_quote_invoice_number(uuid, uuid, text) to authenticated;
