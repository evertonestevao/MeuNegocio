-- Plano em ciclo (anual em 12x, semestral, trimestral) com fidelidade.
--
-- A assinatura no gateway passa a ser mensal e sem fim: o ciclo contratado (o compromisso) é controlado
-- aqui. term_ends_at é o fim do ciclo atual:
--   - a cada parcela paga que abre um ciclo novo, avança o número de meses do plano (renovação);
--   - cancelar no meio do ciclo desliga só a renovação (renews = false): as parcelas restantes seguem até
--     term_ends_at e o acesso também;
--   - nulo no plano mensal e nas assinaturas antigas.
-- Só acrescenta uma coluna, sem dado sensível: entra antes do código que a usa. A tabela já tem RLS e a
-- leitura é a mesma das outras colunas (proprietário e administradores da empresa).

alter table public.subscriptions
  add column if not exists term_ends_at timestamptz;

comment on column public.subscriptions.term_ends_at is
  'Fim do ciclo contratado (plano em parcelas). Nulo no mensal. Cancelar no meio do ciclo mantém as parcelas até aqui.';
