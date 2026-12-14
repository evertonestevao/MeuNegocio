import type { WorkLabel } from "@/lib/workNumber";
/**
 * Types das linhas do banco (espelham supabase/migrations).
 * Fonte única — não redeclarar essas interfaces em outros arquivos.
 */

import type { QuotePaymentPlan } from "./finance";
import type { SimplesAnnex } from "./tax";

export type RoleCode = "owner" | "admin" | "member" | "technician";

export type InviteStatus = "pending" | "accepted" | "revoked" | "expired";

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "incomplete";

export type BillingInterval = "month" | "year";

export interface Profile {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Company {
  id: string;
  name: string;
  slug: string;
  /** NULL se quem criou excluiu a conta. */
  created_by: string | null;
  /** Criada pelo cadastro em etapas: o nome é provisório até a pessoa preencher os dados essenciais. */
  onboarding_pending: boolean;
  /** Suspensa pelo super admin (fraude, denúncia): sem acesso ao painel e sem link de orçamento. */
  suspended_at?: string | null;
  suspension_reason?: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompanyMember {
  id: string;
  company_id: string;
  user_id: string;
  role: RoleCode;
  invited_by: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompanyInvite {
  id: string;
  company_id: string;
  email: string;
  role: RoleCode;
  /** NULL se quem convidou excluiu a conta. */
  invited_by: string | null;
  token: string;
  status: InviteStatus;
  expires_at: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  company_id: string;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  deleted_at: string | null;
  created_at: string;
}

export interface Plan {
  id: string;
  code: string;
  name: string;
  price_cents: number;
  currency: string;
  billing_interval: BillingInterval;
  /** Limites e flags do plano, ex.: { max_members: 5, hours: true }; limite null é ilimitado */
  features: Record<string, unknown>;
  /** Preço mensal (centavos) por seat além de features.max_members; 0 = não vende extra. */
  extra_seat_price_cents: number;
  /** Texto livre do super admin, exibido na oferta do plano. */
  custom_text: string | null;
  /** Selo de destaque ("Promocional"), até 24 caracteres; null sem selo. */
  highlight_label?: string | null;
  /** Último dia do selo (AAAA-MM-DD); null = vale até o fim da venda, ou sem prazo. O preço não muda com ele. */
  highlight_until?: string | null;
  /** Período de venda (AAAA-MM-DD, Brasília): fora dele o plano some da oferta; quem já assina segue. */
  sale_starts_on?: string | null;
  sale_ends_on?: string | null;
  /** Meios de pagamento aceitos no checkout (credit_card, pix, boleto). Padrão: só cartão. */
  payment_methods: string[];
  /** Dias de teste grátis antes da 1ª cobrança. 0 = sem teste. Padrão 7. */
  trial_days: number;
  /** Plano sem cobrança: dias de cortesia (1 a 365). null = sem prazo, até o super admin encerrar. */
  courtesy_days?: number | null;
  /** Cobranças mensais do ciclo do plano anual (1 a 12; padrão 12). No mensal vale 12 e é ignorado. Não muda depois de criado. */
  term_payments: number;
  /** Plano privado (false) só aparece para os e-mails liberados pelo super admin. */
  is_public: boolean;
  is_active: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Client {
  id: string;
  company_id: string;
  name: string;
  document: string | null;
  notes: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientListItem extends Client {
  primary_contact_name: string | null;
  primary_contact_phone: string | null;
  location_count: number;
}

export interface ClientContact {
  id: string;
  company_id: string;
  client_id: string;
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
  is_primary: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientLocation {
  id: string;
  company_id: string;
  client_id: string;
  name: string;
  address: string;
  notes: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientPickerOption {
  id: string;
  name: string;
  /** CPF ou CNPJ, para achar o cliente pelo número também. */
  document?: string | null;
  locations: { id: string; name: string }[];
}

/** Regime tributário para o imposto estimado do serviço. */
export type TaxRegime = "mei" | "simples" | "other";

/** Empresa no cabeçalho dos documentos que vão para o cliente (orçamento, ordem de serviço, recibo). */
export interface DocumentCompany {
  name: string;
  cnpj: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  /** Link público do logo; null sem logo enviado. */
  logoUrl: string | null;
}

export interface CompanyProfile {
  company_id: string;
  /** Logo no bucket público company-logos: <company_id>/<uuid>.png. */
  logo_path?: string | null;
  cnpj: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  quote_validity_days: number;
  quote_default_notes: string | null;
  timezone: string;
  /** Margem que a empresa considera boa, em %. Abaixo dela o resultado aparece em alerta. */
  target_margin_percent?: number;
  /** Palavra do número da obra (Obra, Serviço, OS, Contrato) ou "none": a empresa não usa. */
  work_label?: WorkLabel;
  /** Regime para o imposto estimado do serviço; null é não informado. */
  tax_regime?: TaxRegime | null;
  /** Alíquota padrão em centésimos de ponto percentual (8,43% = 843). */
  tax_rate_bps?: number;
  /** Simples Nacional: alíquota calculada pelo RBT12 no lugar de tax_rate_bps. */
  tax_rate_auto?: boolean;
  simples_annex?: SimplesAnnex | null;
  fator_r?: boolean;
  activity_started_on?: string | null;
  /** Simples Nacional pelo regime de caixa: o RBT12 soma o recebido. */
  tax_cash_basis?: boolean;
  card_fee_credit_bps?: number;
  card_fee_debit_bps?: number;
  /** Quando owner/admin dispensou o cartão "Primeiros passos" com "Não mostrar mais"; null = ainda aparece. */
  first_steps_dismissed_at?: string | null;
}

/**
 * Subconjunto não sensível do perfil, liberado a qualquer membro (inclusive o
 * técnico) para a ordem de serviço e o cabeçalho dos documentos. Sem imposto,
 * taxa de cartão ou margem — ver get_company_doc_profile.
 */
export type CompanyDocProfile = Pick<
  CompanyProfile,
  "company_id" | "logo_path" | "cnpj" | "phone" | "email" | "address" | "timezone" | "quote_validity_days" | "quote_default_notes"
>;

export type CatalogKind = "product" | "service";
export type PricingMode = "fixed" | "hourly";

export interface CatalogItem {
  id: string;
  company_id: string;
  kind: CatalogKind;
  name: string;
  description: string | null;
  unit: string;
  pricing_mode: PricingMode;
  price_cents: number;
  active: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  /** Só preenchido parao proprietário e ao administrador; a tabela de custos é restrita a eles. */
  cost_cents: number | null;
}

export type QuoteStatus = "draft" | "sent" | "approved" | "refused" | "expired" | "closed" | "canceled";

export interface Quote {
  id: string;
  company_id: string;
  number: number;
  /** Número da obra: só depois de aprovado, em sequência própria da empresa. */
  work_number?: number | null;
  /** Área do serviço (Civil, Elétrica...): classificação para o resultado por área. */
  area_id?: string | null;
  /**
   * Nota fiscal guardada no orçamento antes da medição. Hoje a nota fica em cada faturamento
   * (Revenue.invoice_number); esta só sugere a nota do primeiro faturamento.
   */
  invoice_number?: string | null;
  /** Soma dos aditivos: o contratado é total_cents + addenda_cents. */
  addenda_cents?: number;
  client_id: string | null;
  location_id: string | null;
  title: string | null;
  status: QuoteStatus;
  valid_until: string | null;
  discount_cents: number;
  subtotal_cents: number;
  total_cents: number;
  notes: string | null;
  public_token: string;
  sent_at: string | null;
  approved_at: string | null;
  refused_at: string | null;
  canceled_at?: string | null;
  closed_at: string | null;
  /** Alíquota congelada na aprovação; null segue a da empresa. */
  tax_rate_bps?: number | null;
  /** Condições de pagamento combinadas; null é "a combinar". */
  payment_plan?: QuotePaymentPlan | null;
  created_at: string;
  updated_at: string;
}

/** Um registro do histórico do orçamento (vem da auditoria). */
export interface QuoteHistoryEntry {
  action: string;
  created_at: string;
  /** Quem fez no sistema; null quando foi o cliente pelo link ou o próprio sistema. */
  user_name: string | null;
  metadata: { requested_by?: string; note?: string; automatic?: boolean; source_quote_id?: string } & Record<string, unknown>;
}

/** Aberturas do link pelo cliente (sem a própria empresa nem robôs de prévia). */
export interface QuoteView {
  first_viewed_at: string;
  last_viewed_at: string;
  view_count: number;
}

export interface QuoteListItem extends Quote {
  client_name: string | null;
  view: QuoteView | null;
  /** Já faturado (medições) do aprovado; só para owner e admin, nas listas em aberto. */
  billed_cents?: number;
}

export interface QuoteItem {
  id: string;
  quote_id: string;
  catalog_item_id: string | null;
  sort_order: number;
  description: string;
  unit: string;
  pricing_mode: PricingMode;
  quantity: number;
  people: number;
  unit_price_cents: number;
  line_total_cents: number;
  /** Custo do item neste orçamento. Só chega para owner e admin; o cliente nunca vê. */
  cost_cents?: number | null;
}

export interface QuoteResponse {
  id: string;
  quote_id: string;
  decision: "approved" | "refused";
  name: string;
  comment: string | null;
  /** Assinatura de quem aprovou pelo link, no bucket privado quote-signatures. */
  signature_path?: string | null;
  created_at: string;
}

/** Um faturamento do serviço: o único, ou uma das medições. */
export interface Revenue {
  id: string;
  quote_id: string;
  amount_cents: number;
  competence_date: string;
  invoice_number?: string | null;
  /** Descrição da medição (ex.: "Etapa 1"). */
  note?: string | null;
  /** Ordem dos faturamentos do orçamento. */
  seq?: number;
  created_at?: string;
}

/** Valor a mais combinado depois da aprovação; soma ao contratado. Só owner e admin leem. */
export interface QuoteAddendum {
  id: string;
  quote_id: string;
  description: string;
  amount_cents: number;
  planned_cost_cents: number | null;
  approved_on: string;
  approved_by: string | null;
  created_at: string;
}

export type ContractType = "clt" | "pj" | "freelancer";

export interface Employee {
  id: string;
  company_id: string;
  name: string;
  job_title: string | null;
  active: boolean;
  user_id: string | null;
}

/** Só o proprietário e o administrador leem. */
export interface EmployeePaymentDetails {
  employee_id: string;
  phone: string | null;
  contract_type: ContractType;
  hourly_cost_cents: number;
  hourly_pay_cents: number;
  legal_name: string | null;
  tax_id: string | null;
  pix_key: string | null;
  /** Salário (CLT) ou valor fixo por mês (PJ e autônomo). Com ele, o custo por hora é calculado e a pessoa tem uma recorrência em Gastos. */
  monthly_pay_cents: number | null;
  /** Encargos em % do valor mensal, só para o custo por hora. Null quando não informado. */
  charges_percent: number | null;
  monthly_hours: number | null;
  /** Dia do pagamento, de 1 a 28 (existe em todo mês). */
  pay_day: number | null;
}

export interface EmployeeListItem extends Employee {
  /** Null para quem não é owner nem admin. */
  details: EmployeePaymentDetails | null;
  next_visit: { visit_date: string; starts_at: string; client_name: string } | null;
  upcoming_count: number;
  /**
   * Recorrências feitas à mão em Gastos para esta pessoa, que podem virar a da Equipe (para não lançar o
   * pagamento em dobro). Vazio para quem não é owner nem admin.
   */
  linkable_templates: LinkableTemplate[];
  /** Como a recorrência da Equipe é paga (débito automático ou marcar quando pagar). Null sem ela. */
  monthly_auto_pay: boolean | null;
}

export interface LinkableTemplate {
  id: string;
  employee_id: string;
  description: string;
  amount_cents: number;
  day_of_month: number;
}

/** Recorrência de Gastos ligada a alguém da equipe: a da própria Equipe ou uma feita à mão. */
export interface EmployeeTemplate extends LinkableTemplate {
  team_managed: boolean;
  auto_pay: boolean;
}

export type VisitKind = "assessment" | "execution";
export type VisitStatus = "scheduled" | "in_progress" | "completed" | "canceled";

export interface Visit {
  id: string;
  company_id: string;
  client_id: string;
  location_id: string;
  quote_id: string | null;
  kind: VisitKind;
  visit_date: string;
  starts_at: string;
  ends_at: string;
  status: VisitStatus;
  notes: string | null;
  /** Lista só deste atendimento. Nula: usa o modelo da empresa. */
  checklist_labels?: string[] | null;
}

export interface VisitListItem extends Visit {
  client_name: string;
  location_name: string;
  employees: { id: string; name: string }[];
}

export interface VisitBusySlot {
  visit_id: string;
  employee_id: string;
  visit_date: string;
  starts_at: string;
  ends_at: string;
  client_name: string;
}

export interface QuotePickerOption {
  id: string;
  number: number;
  title: string | null;
  client_id: string;
  location_id: string | null;
  status: QuoteStatus;
}

/** Quanto um plano é usado: o que impede a exclusão. */
export interface PlanUsage {
  plan_id: string;
  /** Empresas com assinatura neste plano (qualquer status, ainda não apagada). */
  subscribers: number;
  /** Clientes de vendedor ligados ao plano. */
  reseller_links: number;
  /** Regras de comissão deste plano. */
  commission_rules: number;
}

/** E-mail liberado para ver um plano privado. */
export interface PlanAccessEntry {
  plan_id: string;
  email: string;
  created_at: string;
}

export interface PlanAuditEntry {
  id: string;
  plan_id: string;
  action: "created" | "updated" | "activated" | "deactivated" | "access_granted" | "access_revoked" | "deleted";
  changed_by: string | null;
  changed_by_name: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown>;
  changed_at: string;
}

export interface Subscription {
  id: string;
  company_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  /** IDs do gateway são neutros — nunca colunas stripe_* no schema. */
  external_subscription_id: string | null;
  external_customer_id: string | null;
  /** Preços do plano na contratação, gravados pelo banco: editar o plano não os altera. */
  contracted_price_cents: number;
  contracted_extra_seat_price_cents: number;
  /**
   * false: não renova. Vale até current_period_end. Na compra parcelada antiga, o período não muda; no plano
   * em ciclo com a renovação desligada (term_ends_at preenchido), as parcelas seguem até o fim do ciclo.
   */
  renews: boolean;
  /** Gateway que criou a assinatura (asaas, stripe...). Suporte a multigateway. */
  gateway_provider: string | null;
  /** Legado: token do cartão da renovação antiga. Não é mais gravado (a assinatura no gateway não acaba). */
  payment_method_token: string | null;
  /** Ids dos termos já encerrados no gateway (renovados). Evento de termo encerrado é ignorado. */
  ended_external_ids: string[];
  /** Troca de plano agendada para o fim do período pago: plano que entra, quando, e a assinatura dele já criada no gateway. */
  scheduled_plan_id: string | null;
  scheduled_change_at: string | null;
  scheduled_external_subscription_id: string | null;
  /** Fim do ciclo contratado (plano em parcelas, com fidelidade). Nulo no mensal. */
  term_ends_at: string | null;
  /** Cortesia (plano sem cobrança), com ou sem prazo. */
  is_courtesy?: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SignupStage = "contact" | "account" | "done";

/** Conclusão da conferência do CNPJ na base pública. */
export type CnpjCheckResult = "match" | "name_mismatch" | "inactive" | "not_found" | "unavailable";

/** Cadastro em etapas: nome, e-mail e aceite guardados já na primeira tela (tabela da plataforma). */
export interface SignupLead {
  id: string;
  email: string;
  full_name: string;
  stage: SignupStage;
  terms_version_id: string | null;
  accepted_at: string;
  email_consent: boolean;
  ip_address: string | null;
  user_agent: string | null;
  user_id: string | null;
  company_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Declaração de responsabilidade pela empresa, guardada como prova (só inclusão). */
export interface CompanyDeclaration {
  id: string;
  company_id: string;
  user_id: string | null;
  user_name: string;
  user_email: string;
  company_name: string;
  cnpj: string | null;
  statement: string;
  terms_version_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  declared_at: string;
}

export interface CompanyCnpjCheck {
  id: string;
  company_id: string;
  cnpj: string;
  informed_name: string;
  result: CnpjCheckResult;
  official_name: string | null;
  trade_name: string | null;
  situation: string | null;
  opened_on: string | null;
  city: string | null;
  state: string | null;
  declarant_in_partners: boolean | null;
  source: string;
  checked_at: string;
}

export interface AbuseReport {
  id: string;
  company_id: string | null;
  quote_id: string | null;
  company_name: string | null;
  reason: "impersonation" | "suspicious_charge" | "other";
  message: string;
  reporter_name: string | null;
  reporter_contact: string;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface CompanySuspensionEvent {
  id: string;
  company_id: string;
  action: "suspended" | "reactivated";
  reason: string;
  actor_id: string | null;
  actor_email: string;
  created_at: string;
}

export interface TermsVersion {
  id: string;
  version: number;
  content: string;
  published_at: string;
  is_current: boolean;
}

export interface TermsAcceptance {
  id: string;
  user_id: string;
  terms_version_id: string;
  accepted_at: string;
  ip_address: string | null;
  user_agent: string | null;
}

/** Finalidades de consentimento LGPD. Novas finalidades: migration + aqui. */
export type ConsentType = "email_communications";

export interface UserConsent {
  id: string;
  user_id: string;
  consent_type: ConsentType;
  granted: boolean;
  created_at: string;
  ip_address: string | null;
  user_agent: string | null;
}

export interface Setting {
  id: string;
  company_id: string;
  key: string;
  value: unknown;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Área do serviço da empresa (Civil, Elétrica, Mecânica...). */
export interface ServiceArea {
  id: string;
  name: string;
  active: boolean;
}
