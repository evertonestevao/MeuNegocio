-- Selo do plano ("Promocional", "Oferta de lançamento"...): um destaque curto que o super admin escreve,
-- com validade opcional. Depois do dia, o selo some sozinho; o preço não muda. Sem tabela nova.

alter table public.plans
  add column highlight_label text check (highlight_label is null or char_length(highlight_label) between 1 and 24),
  add column highlight_until date;

-- Gravado junto do histórico do plano, como o resto do catálogo. Só o servidor (service_role).
create or replace function public.admin_set_plan_highlight(p_plan_id uuid, p_label text, p_until date, p_actor uuid)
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
  -- Sem texto, a data não serve para nada.
  update public.plans
  set highlight_label = v_label,
      highlight_until = case when v_label is null then null else p_until end
  where id = p_plan_id
  returning * into v_new;

  if v_old.highlight_label is distinct from v_new.highlight_label or v_old.highlight_until is distinct from v_new.highlight_until then
    insert into public.plan_audit_log (plan_id, action, changed_by, old_values, new_values)
    values (v_new.id, 'updated', p_actor, to_jsonb(v_old), to_jsonb(v_new));
  end if;
  return v_new;
end;
$$;

revoke execute on function public.admin_set_plan_highlight(uuid, text, date, uuid) from public, anon, authenticated;
grant execute on function public.admin_set_plan_highlight(uuid, text, date, uuid) to service_role;
