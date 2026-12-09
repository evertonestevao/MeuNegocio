-- Cortesia com prazo: o plano sem cobrança (Cortesia) pode ter "dias de cortesia". A empresa usa de
-- graça até o último dia; no dia seguinte o acesso pausa sozinho e ela escolhe um plano pago em /assinar.
--
-- Como funciona:
--   * plans.courtesy_days: nulo = sem prazo (o piloto de antes, até o super admin encerrar); 1 a 365 = prazo.
--   * subscriptions.is_courtesy marca a assinatura de cortesia (com ou sem prazo). Com prazo, ela nasce
--     `active`, sem gateway, `renews = false` e com current_period_end na meia-noite (Brasília) depois do
--     último dia. As regras de acesso que já existem (hasPlanAccess e company_plan_terms) já fazem o resto:
--     sem renovar, vale até current_period_end.
--   * A cortesia com prazo vale uma vez por proprietário e plano: acabou, o plano não volta para ele.
--   * Aviso por e-mail 2 dias antes, pela mesma rotina do fim do teste grátis (run_trial_ending_notifier,
--     às 10h de Brasília). A marca de "avisado" é a mesma coluna do teste (trial_ending_notified_at): uma
--     assinatura é teste ou cortesia, nunca as duas.
--   * O super admin prorroga (+N dias) ou encerra antes, pelo servidor (service_role).

-- ---------------------------------------------------------------------------
-- Colunas
-- ---------------------------------------------------------------------------
alter table public.plans
  add column courtesy_days integer,
  add constraint plans_courtesy_days_check check (courtesy_days is null or (courtesy_days between 1 and 365 and price_cents = 0));

alter table public.subscriptions add column is_courtesy boolean not null default false;

-- O que já existe de piloto (ativa, sem gateway, sem fim) é cortesia sem prazo.
update public.subscriptions
set is_courtesy = true
where status = 'active'
  and renews
  and external_subscription_id is null
  and gateway_provider is null
  and current_period_end is null;

-- ---------------------------------------------------------------------------
-- Datas: o prazo conta em dias de Brasília. Último dia = hoje + N; o acesso vai até o fim dele.
-- ---------------------------------------------------------------------------
create or replace function public.courtesy_period_end(p_last_day date)
returns timestamptz
language sql
immutable
set search_path = public
as $$
  select ((p_last_day + 1)::timestamp at time zone 'America/Sao_Paulo')
$$;

create or replace function public.courtesy_last_day(p_end timestamptz)
returns date
language sql
immutable
set search_path = public
as $$
  select ((p_end - interval '1 second') at time zone 'America/Sao_Paulo')::date
$$;

revoke execute on function public.courtesy_period_end(date), public.courtesy_last_day(timestamptz) from public, anon;
grant execute on function public.courtesy_period_end(date), public.courtesy_last_day(timestamptz) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Ativar a cortesia (o proprietário escolhe em /assinar). Igual ao piloto de antes, mais o prazo.
-- ---------------------------------------------------------------------------
create or replace function public.activate_pilot_plan(p_company_id uuid, p_plan_id uuid, p_user_id uuid)
returns public.subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan public.plans;
  v_current public.subscriptions;
  v_new public.subscriptions;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into v_plan from public.plans
  where id = p_plan_id
    and deleted_at is null
    and is_active
    and price_cents = 0
    and not is_public
    and code <> 'free'
    and billing_interval = 'month';
  if not found then
    raise exception 'plan_not_found' using errcode = 'P0002';
  end if;

  perform 1 from public.company_members
  where company_id = p_company_id and user_id = p_user_id and role = 'owner' and deleted_at is null;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- O plano só vale para quem o super admin liberou: e-mail confirmado na lista do plano.
  perform 1
  from public.plan_access_emails a
  join auth.users u on lower(u.email) = a.email
  where a.plan_id = p_plan_id and u.id = p_user_id and u.email_confirmed_at is not null;
  if not found then
    raise exception 'plan_not_found' using errcode = 'P0002';
  end if;

  -- Cortesia com prazo: uma vez por proprietário (em qualquer empresa dele), incluindo o histórico.
  if v_plan.courtesy_days is not null then
    perform 1
    from public.subscriptions s
    join public.company_members m on m.company_id = s.company_id and m.role = 'owner' and m.user_id = p_user_id
    where s.plan_id = p_plan_id;
    if found then
      raise exception 'courtesy_used' using errcode = 'P0001';
    end if;
  end if;

  select * into v_current
  from public.subscriptions
  where company_id = p_company_id and deleted_at is null
  for update;

  if found then
    -- Mesma regra de company_plan_terms: assinatura com acesso não se troca por aqui.
    if (v_current.renews and v_current.status in ('trialing', 'active', 'past_due'))
       or (v_current.status in ('trialing', 'active', 'past_due', 'canceled') and v_current.current_period_end > now()) then
      raise exception 'already_subscribed';
    end if;
    -- Sem acesso (cancelada, vencida): vai para o histórico, que não se apaga.
    update public.subscriptions set deleted_at = now() where id = v_current.id;
  end if;

  if v_plan.courtesy_days is null then
    insert into public.subscriptions (company_id, plan_id, status, current_period_start, current_period_end, renews, is_courtesy)
    values (p_company_id, p_plan_id, 'active', now(), null, true, true)
    returning * into v_new;
  else
    insert into public.subscriptions (company_id, plan_id, status, current_period_start, current_period_end, renews, is_courtesy)
    values (p_company_id, p_plan_id, 'active', now(), public.courtesy_period_end(v_today + v_plan.courtesy_days), false, true)
    returning * into v_new;
  end if;
  return v_new;
end;
$$;

revoke execute on function public.activate_pilot_plan(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.activate_pilot_plan(uuid, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Planos de cortesia com prazo que o proprietário da empresa já usou (para /assinar não oferecê-los de novo).
-- ---------------------------------------------------------------------------
create or replace function public.owner_used_courtesy_plans(p_company_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct s.plan_id
  from public.company_members target_owner
  join public.company_members owned
    on owned.user_id = target_owner.user_id and owned.role = 'owner'
  join public.subscriptions s on s.company_id = owned.company_id and s.is_courtesy
  join public.plans p on p.id = s.plan_id and p.courtesy_days is not null
  where target_owner.company_id = p_company_id
    and target_owner.role = 'owner'
    and target_owner.deleted_at is null
$$;

revoke execute on function public.owner_used_courtesy_plans(uuid) from public, anon, authenticated;
grant execute on function public.owner_used_courtesy_plans(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Encerrar a cortesia (com ou sem prazo, vencida ou não). Mesmo efeito de antes.
-- ---------------------------------------------------------------------------
create or replace function public.end_pilot_plan(p_company_id uuid, p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.subscriptions;
  v_removed text[];
begin
  select * into v_sub
  from public.subscriptions
  where company_id = p_company_id
    and deleted_at is null
    and status = 'active'
    and is_courtesy
    and external_subscription_id is null
  for update;
  if not found then
    raise exception 'pilot_not_found' using errcode = 'P0002';
  end if;

  update public.subscriptions
  set status = 'canceled', current_period_end = least(coalesce(current_period_end, now()), now()), renews = false, deleted_at = now()
  where id = v_sub.id;

  with owners as (
    select lower(u.email) as email
    from public.company_members cm
    join auth.users u on u.id = cm.user_id
    where cm.company_id = p_company_id and cm.role = 'owner' and cm.deleted_at is null
  ), removed as (
    delete from public.plan_access_emails
    where plan_id = v_sub.plan_id and email in (select email from owners)
    returning email
  )
  select array_agg(email order by email) into v_removed from removed;

  if v_removed is not null then
    insert into public.plan_audit_log (plan_id, action, changed_by, new_values)
    values (v_sub.plan_id, 'access_revoked', p_actor, jsonb_build_object('emails', to_jsonb(v_removed), 'reason', 'pilot_ended'));
  end if;

  return jsonb_build_object(
    'subscription_id', v_sub.id,
    'plan_id', v_sub.plan_id,
    'removed_emails', to_jsonb(coalesce(v_removed, array[]::text[]))
  );
end;
$$;

revoke execute on function public.end_pilot_plan(uuid, uuid) from public, anon, authenticated;
grant execute on function public.end_pilot_plan(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Prorrogar a cortesia com prazo (só o super admin, pelo servidor). Vencida há pouco também volta:
-- os dias contam a partir de hoje. O aviso de "acaba em 2 dias" pode sair de novo para o prazo novo.
-- ---------------------------------------------------------------------------
create or replace function public.extend_courtesy(p_company_id uuid, p_days integer)
returns public.subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.subscriptions;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_days is null or p_days < 1 or p_days > 90 then
    raise exception 'invalid_days' using errcode = '22023';
  end if;

  select * into v_sub
  from public.subscriptions
  where company_id = p_company_id
    and deleted_at is null
    and status = 'active'
    and is_courtesy
    and external_subscription_id is null
    and current_period_end is not null
  for update;
  if not found then
    raise exception 'courtesy_not_found' using errcode = 'P0002';
  end if;

  update public.subscriptions
  set current_period_end = public.courtesy_period_end(greatest(public.courtesy_last_day(current_period_end), v_today - 1) + p_days),
      trial_ending_notified_at = null
  where id = v_sub.id
  returning * into v_sub;
  return v_sub;
end;
$$;

revoke execute on function public.extend_courtesy(uuid, integer) from public, anon, authenticated;
grant execute on function public.extend_courtesy(uuid, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Dias de cortesia do plano (super admin, pelo servidor, logo depois de salvar o plano).
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_plan_courtesy_days(p_plan_id uuid, p_days integer, p_actor uuid)
returns public.plans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.plans;
  v_new public.plans;
begin
  select * into v_old from public.plans where id = p_plan_id and deleted_at is null for update;
  if not found then
    raise exception 'plan_not_found' using errcode = 'P0002';
  end if;
  update public.plans
  -- Só o plano sem cobrança tem cortesia; nos outros, o campo fica vazio.
  set courtesy_days = case when price_cents = 0 and code <> 'free' then p_days else null end
  where id = p_plan_id
  returning * into v_new;

  if v_old.courtesy_days is distinct from v_new.courtesy_days then
    insert into public.plan_audit_log (plan_id, action, changed_by, old_values, new_values)
    values (v_new.id, 'updated', p_actor, to_jsonb(v_old), to_jsonb(v_new));
  end if;
  return v_new;
end;
$$;

revoke execute on function public.admin_set_plan_courtesy_days(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.admin_set_plan_courtesy_days(uuid, integer, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Criar empresa com plano (super admin): a cortesia com prazo já nasce com a data de fim.
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_company(
  p_name text,
  p_slug text,
  p_owner uuid,
  p_plan_id uuid,
  p_actor uuid
)
returns public.companies
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company public.companies;
  v_plan public.plans;
begin
  insert into public.companies (name, slug, created_by)
  values (p_name, p_slug, p_owner)
  returning * into v_company;

  insert into public.company_members (company_id, user_id, role, invited_by)
  values (v_company.id, p_owner, 'owner', p_actor);

  if p_plan_id is not null then
    select * into v_plan
    from public.plans
    where id = p_plan_id
      and deleted_at is null
      and is_active
      and (price_cents > 0 or (price_cents = 0 and not is_public and code <> 'free' and billing_interval = 'month'));
    if not found then
      raise exception 'plan_not_found' using errcode = 'P0002';
    end if;

    if v_plan.price_cents = 0 and v_plan.courtesy_days is null then
      -- Cortesia sem prazo: sem gateway, até o super admin encerrar.
      insert into public.subscriptions (company_id, plan_id, status, current_period_start, current_period_end, renews, is_courtesy)
      values (v_company.id, p_plan_id, 'active', now(), null, true, true);
    elsif v_plan.price_cents = 0 then
      -- Cortesia com prazo: até o último dia, sem renovar.
      insert into public.subscriptions (company_id, plan_id, status, current_period_start, current_period_end, renews, is_courtesy)
      values (
        v_company.id, p_plan_id, 'active', now(),
        public.courtesy_period_end((now() at time zone 'America/Sao_Paulo')::date + v_plan.courtesy_days), false, true
      );
    else
      insert into public.subscriptions (company_id, plan_id, status, current_period_start, current_period_end, renews)
      values (
        v_company.id, p_plan_id, 'active', now(),
        now() + case when v_plan.billing_interval = 'year' then interval '1 year' else interval '1 month' end,
        false
      );
    end if;
  end if;

  insert into public.audit_logs (company_id, user_id, action, entity_type, entity_id, metadata)
  values (v_company.id, p_actor, 'company.created', 'company', v_company.id, jsonb_build_object('plan_id', p_plan_id));

  return v_company;
end;
$$;

-- ---------------------------------------------------------------------------
-- Aviso de "a cortesia acaba em 2 dias": cortesias com prazo cujo último dia é hoje + p_days.
-- ---------------------------------------------------------------------------
create or replace function public.courtesy_ending_notices(p_days integer default 2)
returns table (subscription_id uuid, company_id uuid, owner_email text, owner_name text, ends_on date)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.company_id, u.email::text, p.full_name, public.courtesy_last_day(s.current_period_end)
  from public.subscriptions s
  join public.companies c on c.id = s.company_id and c.deleted_at is null
  join public.company_members m on m.company_id = s.company_id and m.role = 'owner' and m.deleted_at is null
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where s.deleted_at is null
    and s.is_courtesy
    and s.status = 'active'
    and not s.renews
    and s.trial_ending_notified_at is null
    and s.current_period_end is not null
    and u.email is not null
    and public.courtesy_last_day(s.current_period_end) = (now() at time zone 'America/Sao_Paulo')::date + p_days
$$;

revoke execute on function public.courtesy_ending_notices(integer) from public, anon, authenticated;
grant execute on function public.courtesy_ending_notices(integer) to service_role;

-- A rotina diária agora também acorda o app quando há cortesia acabando.
create or replace function public.run_trial_ending_notifier()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.trial_ending_notices(2))
     and not exists (select 1 from public.courtesy_ending_notices(2)) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'app_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    raise warning 'trial-ending: cadastre app_url e cron_secret no Vault para enviar os avisos';
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/api/cron/trial-ending',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke execute on function public.run_trial_ending_notifier() from public, anon, authenticated;
