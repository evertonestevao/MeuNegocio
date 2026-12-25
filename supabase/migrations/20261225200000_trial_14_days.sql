-- Teste grátis de 14 dias em todos os planos pagos à venda (Mensal e Anual; decisão do dono em
-- 25/12/2026), e como padrão dos planos novos. Só vale para contratações novas: quem já está em teste
-- ou assinando guarda as datas na própria assinatura. Planos privados e sem cobrança não mudam.
alter table public.plans alter column trial_days set default 14;

update public.plans
set trial_days = 14
where price_cents > 0
  and is_public
  and deleted_at is null
  and trial_days < 14;
