import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BarChartCard } from "@/components/charts/bar-chart-card";
import { BaseSituation } from "@/features/admin-overview/components/base-situation";
import { UpcomingDates } from "@/features/admin-overview/components/upcoming-dates";
import { AttentionList } from "@/features/admin-overview/components/attention-list";
import { OverviewTiles } from "@/features/admin-overview/components/overview-tiles";
import { getAdminOverview, getAdminPulse } from "@/server/adminOverview";
import { getPlatformAdminId } from "@/server/plans";
import { withCourtesyAttention } from "@/services/adminOverviewService";

export const metadata: Metadata = { title: "Visão geral" };

/** Porta de entrada do super admin: o negócio em números e o que precisa da atenção dele. */
export default async function AdminOverviewPage() {
  if (!(await getPlatformAdminId())) redirect("/dashboard");
  const [overview, pulse] = await Promise.all([getAdminOverview(), getAdminPulse()]);
  const updatedAt = new Date(overview.generatedAt).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight">Visão geral</h1>
        <p className="text-sm text-muted-foreground">O negócio em números e o que pede a sua atenção. Atualizado em {updatedAt}.</p>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="indicadores">
        <h2 id="indicadores" className="text-sm font-semibold text-muted-foreground">
          Indicadores
        </h2>
        <OverviewTiles tiles={overview.tiles} />
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="atencao">
        <h2 id="atencao" className="text-sm font-semibold text-muted-foreground">
          Precisa da sua atenção
        </h2>
        <AttentionList items={withCourtesyAttention(overview.attention, pulse.courtesiesEnding)} />
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="plataforma">
        <h2 id="plataforma" className="text-sm font-semibold text-muted-foreground">
          A plataforma
        </h2>
        <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
          <div className="min-w-0 lg:col-span-2 xl:col-span-1 [&>*]:h-full">
            <BarChartCard
              title="Novas empresas por mês"
              description="Últimos 6 meses"
              data={pulse.growth}
              xKey="month"
              series={[{ key: "companies", label: "Novas empresas" }]}
              integerValues
              height={270}
            />
          </div>
          <BaseSituation base={pulse.base} total={pulse.total} />
          <UpcomingDates items={pulse.upcoming} />
        </div>
      </section>
    </div>
  );
}
