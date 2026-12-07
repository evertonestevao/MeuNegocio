-- Oferta do plano: selo de destaque ("Promocional", "Natal"...) com validade opcional, e período de
-- venda ("À venda a partir de" / "À venda até"). Fora do período, o plano some da oferta sozinho; quem já
-- assina segue normal, com o preço contratado. O selo sem data própria vale até o fim da venda. O preço
-- não muda com nada disso. Sem tabela nova.

alter table public.plans
  add column if not exists highlight_label text check (highlight_label is null or char_length(highlight_label) between 1 and 24),
  add column if not exists highlight_until date,
  add column if not exists sale_starts_on date,
  add column if not exists sale_ends_on date;

do $$ begin
  alter table public.plans add constraint plans_sale_window_check
    check (sale_starts_on is null or sale_ends_on is null or sale_ends_on >= sale_starts_on);
exception when duplicate_object then null; end $$;

drop function if exists public.admin_set_plan_highlight(uuid, text, date, uuid);

-- Gravado junto do histórico do plano, como o resto do catálogo. Só o servidor (service_role).
create or replace function public.admin_set_plan_offer(
  p_plan_id uuid,
  p_label text,
  p_until date,
  p_sale_starts_on date,
  p_sale_ends_on date,
  p_actor uuid
)
returns public.plans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.plans;
  v_new public.plans;
  v_label text := nullif(btrim(p_label), '');
begin
  select * into v_old from public.plans where id = p_plan_id and deleted_at is null for update;
  if not found then
    raise exception 'plan_not_found' using errcode = 'P0002';
  end if;
  update public.plans
  set highlight_label = v_label,
      -- Sem texto, a data do selo não serve para nada.
      highlight_until = case when v_label is null then null else p_until end,
      sale_starts_on = p_sale_starts_on,
      sale_ends_on = p_sale_ends_on
  where id = p_plan_id
  returning * into v_new;

  if (v_old.highlight_label, v_old.highlight_until, v_old.sale_starts_on, v_old.sale_ends_on)
     is distinct from (v_new.highlight_label, v_new.highlight_until, v_new.sale_starts_on, v_new.sale_ends_on) then
    insert into public.plan_audit_log (plan_id, action, changed_by, old_values, new_values)
    values (v_new.id, 'updated', p_actor, to_jsonb(v_old), to_jsonb(v_new));
  end if;
  return v_new;
end;
$$;

revoke execute on function public.admin_set_plan_offer(uuid, text, date, date, date, uuid) from public, anon, authenticated;
grant execute on function public.admin_set_plan_offer(uuid, text, date, date, date, uuid) to service_role;
