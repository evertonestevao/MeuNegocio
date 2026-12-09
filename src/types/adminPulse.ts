import type { Subscription } from "./database";

export interface PulseCompany {
  id: string;
  name: string;
  created_at: string;
  suspended_at: string | null;
}

export type PulseSubscription = Pick<
  Subscription,
  "company_id" | "status" | "current_period_end" | "cancel_at_period_end" | "renews" | "gateway_provider"
> & Partial<Pick<Subscription, "term_ends_at" | "is_courtesy">> & { plan?: { name: string } | null };
