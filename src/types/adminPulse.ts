import type { Subscription } from "./database";

export interface PulseCompany {
  id: string;
  name: string;
  created_at: string;
}

export type PulseSubscription = Pick<
  Subscription,
  "company_id" | "status" | "current_period_end" | "cancel_at_period_end" | "renews" | "gateway_provider"
>;
