import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { QuoteEditor } from "@/features/quotes/components/quote-editor";
import { VisitBrief } from "@/features/visits/components/visit-brief";
import { addDays, todayInTimezone } from "@/lib/dates";
import { loadQuoteEditorData } from "@/server/quoteEditorData";
import { getVisitService } from "@/server/schedule";
import { getServiceAreaService } from "@/server/serviceAreas";
import { getWorkOrderService } from "@/server/workOrders";
import { getTaxService } from "@/server/tax";
import { getActiveTenant } from "@/server/tenant";
import { permissionService } from "@/services/permissionService";

export const metadata: Metadata = { title: "Novo orçamento" };

/** Ordem de serviço da visita e as fotos assinadas. Sem ordem (visita sem "Cheguei"), só a visita. */
async function loadVisitBrief(actor: { companyId: string; role: Parameters<typeof permissionService.canManageQuotes>[0] }, visitId: string) {
  const service = await getWorkOrderService();
  const sheet = await service.getSheet(actor, visitId).catch(() => null);
  if (!sheet) return { sheet: null, photos: {} };
  const files = await service.signFiles(sheet).catch(() => ({ photos: {} as Record<string, string> }));
  return { sheet, photos: files.photos };
}

export default async function NewQuotePage({ searchParams }: { searchParams: Promise<{ client?: string; visit?: string }> }) {
  const { client, visit: visitParam } = await searchParams;
  const { active } = await getActiveTenant();
  if (!active) return null;
  if (!permissionService.canManageQuotes(active.role)) redirect("/dashboard");

  const actor = { companyId: active.id, role: active.role };
  // Vindo de uma visita técnica ("Fazer orçamento"): cliente e local dela, e o que foi visto lá.
  const visit = visitParam && /^[0-9a-f-]{36}$/i.test(visitParam) ? await (await getVisitService()).get(actor, visitParam) : null;
  if (visit?.quote_id) redirect(`/dashboard/quotes/${visit.quote_id}`);
  const [{ clients, catalog, profile }, taxRateBps, brief, areas] = await Promise.all([
    loadQuoteEditorData(actor),
    (await getTaxService()).getRate(actor),
    visit ? loadVisitBrief(actor, visit.id) : Promise.resolve(null),
    (await getServiceAreaService()).list(actor),
  ]);
  const chosen = clients.find((option) => option.id === (visit?.client_id ?? client)) ?? null;
  const clientId = chosen?.id ?? null;
  // Vindo da tela do cliente: com um local só, ele já vem escolhido. Da visita, o local dela.
  const locationId = visit && chosen ? visit.location_id : chosen?.locations.length === 1 ? chosen.locations[0].id : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link href="/dashboard/quotes" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-4" /> Orçamentos
        </Link>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight">Novo orçamento</h1>
      </div>
      {visit ? <VisitBrief visit={visit} sheet={brief?.sheet ?? null} photoUrls={brief?.photos ?? {}} /> : null}
      <QuoteEditor
        visitId={visit?.id}
        areas={areas.filter((area) => area.active)}
        quote={null}
        items={[]}
        canSeeCost={permissionService.canManageFinance(active.role)}
        taxRateBps={taxRateBps}
        catalog={catalog}
        clients={clients}
        initial={{
          clientId,
          locationId,
          validUntil: addDays(todayInTimezone(profile.timezone), profile.quote_validity_days),
          notes: profile.quote_default_notes ?? "",
        }}
      />
    </div>
  );
}
