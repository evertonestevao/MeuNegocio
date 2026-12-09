-- Cortesia pública: o plano sem cobrança pode ser aberto a todos se tiver prazo (courtesy_days). Sem prazo,
-- continua só privado, liberado por e-mail.
--
-- Quem ativa a cortesia pública: o proprietário que nunca teve assinatura (nem teste, nem plano pago, nem
-- outra cortesia, em nenhuma empresa dele), a mesma regra do teste grátis. Quem está na lista de e-mails do
-- plano ativa mesmo já tendo usado o sistema. Continua valendo uma vez por proprietário e plano.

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
  v_listed boolean;
begin
  select * into v_plan from public.plans
  where id = p_plan_id
    and deleted_at is null
    and is_active
    and price_cents = 0
    and code <> 'free'
    and billing_interval = 'month'
    -- Aberto a todos, só com prazo.
    and (not is_public or courtesy_days is not null);
  if not found then
    raise exception 'plan_not_found' using errcode = 'P0002';
  end if;

  perform 1 from public.company_members
  where company_id = p_company_id and user_id = p_user_id and role = 'owner' and deleted_at is null;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- E-mail confirmado na lista do plano.
  select exists (
    select 1
    from public.plan_access_emails a
    join auth.users u on lower(u.email) = a.email
    where a.plan_id = p_plan_id and u.id = p_user_id and u.email_confirmed_at is not null
  ) into v_listed;

  if not v_plan.is_public then
    -- Privado: só quem o super admin liberou.
    if not v_listed then
      raise exception 'plan_not_found' using errcode = 'P0002';
    end if;
  elsif not v_listed then
    -- Público: só para quem nunca usou o sistema (e-mail confirmado, sem assinatura em nenhuma empresa dele).
    perform 1 from auth.users where id = p_user_id and email_confirmed_at is not null;
    if not found or public.owner_has_subscription_history(p_company_id) then
      raise exception 'courtesy_not_eligible' using errcode = 'P0001';
    end if;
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

-- Criar empresa com plano (super admin): aceita também a cortesia pública (com prazo).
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
      and (price_cents > 0
           or (price_cents = 0 and code <> 'free' and billing_interval = 'month' and (not is_public or courtesy_days is not null)));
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
