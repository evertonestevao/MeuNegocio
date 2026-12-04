import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { visitQuoteLink } from "@/features/visits/components/visit-row";
import { WorkOrderSheet } from "@/features/work-orders/components/work-order-sheet";
import { getCompanyProfileService } from "@/server/quotes";
import { getActiveTenant } from "@/server/tenant";
import { companyLogoUrl } from "@/server/companyLogo";
import { getWorkOrderService } from "@/server/workOrders";
import { getVisitService } from "@/server/schedule";
import { permissionService } from "@/services/permissionService";

export const metadata: Metadata = { title: "Ordem de serviço" };

export default async function WorkOrderPage({ params }: { params: Promise<{ visitId: string }> }) {
  const { visitId } = await params;
  const { active } = await getActiveTenant();
  if (!active) return null;
  if (!/^[0-9a-f-]{36}$/i.test(visitId)) notFound();

  const actor = { companyId: active.id, role: active.role };
  const service = await getWorkOrderService();
  // A função do banco só devolve a visita para o escritório ou para quem está escalado nela.
  const sheet = await service.getSheet(actor, visitId);
  if (!sheet) notFound();

  // Visita técnica vista pelo escritório: atalho para o orçamento que sai dela.
  const canQuote = sheet.kind === "assessment" && permissionService.canManageQuotes(active.role);
  const [profile, files, planAllows, visit] = await Promise.all([
    (await getCompanyProfileService()).getForDocument(active.id),
    service.signFiles(sheet),
    service.canUse(actor),
    canQuote ? (await getVisitService()).get(actor, visitId) : Promise.resolve(null),
  ]);
  const toQuote = visit ? visitQuoteLink(visit) : null;
  const nowTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: profile.timezone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

  return (
    <div className="flex flex-col gap-4">
      <Link
        href={active.role === "technician" ? "/dashboard/my-visits" : "/dashboard/schedule"}
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" /> {active.role === "technician" ? "Minhas visitas" : "Agenda"}
      </Link>
      {toQuote ? (
        <Button render={<Link href={toQuote.href} />} nativeButton={false} variant={visit?.quote_id ? "outline" : "default"} className="w-fit">
          <FileText className="size-4" /> {toQuote.label}
        </Button>
      ) : null}
      <WorkOrderSheet
        key={sheet.work_order?.status ?? "none"}
        sheet={sheet}
        company={{
          name: active.name,
          cnpj: profile.cnpj,
          phone: profile.phone,
          email: profile.email,
          address: profile.address,
          logoUrl: companyLogoUrl(profile.logo_path),
        }}
        photoUrls={files.photos}
        signatureUrl={files.signature}
        canStart={sheet.is_mine && (sheet.status === "scheduled" || sheet.status === "in_progress")}
        planAllows={planAllows}
        nowTime={nowTime}
      />
    </div>
  );
}
