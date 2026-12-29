import Image from "next/image";
import Link from "next/link";
import { Check, ClipboardList, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import type { VisitListItem } from "@/types/database";
import type { VisitSheet } from "@/types/workOrders";

/**
 * O que foi visto na visita técnica, ao lado do orçamento que nasce dela: observações, relatório da
 * ordem de serviço, checklist e fotos. Só leitura; a ordem de serviço completa abre na tela dela.
 */
export function VisitBrief({ visit, sheet, photoUrls }: { visit: VisitListItem; sheet: VisitSheet | null; photoUrls: Record<string, string> }) {
  const order = sheet?.work_order ?? null;
  const done = order?.checklist.filter((item) => item.done) ?? [];
  const photos = (order?.photos ?? []).filter((photo) => photoUrls[photo.id]);
  return (
    <Card role="region" aria-label="Da visita técnica">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="size-4 text-muted-foreground" aria-hidden /> Da visita técnica de {formatDate(visit.visit_date)}
          </CardTitle>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            {visit.location_name}
            {visit.employees.length > 0 ? (
              <>
                <span aria-hidden>·</span>
                <Users className="size-3.5" aria-hidden /> {visit.employees.map((person) => person.name).join(", ")}
              </>
            ) : null}
          </p>
        </div>
        {order ? (
          <Link href={`/dashboard/work-orders/${visit.id}`} data-tour="wo-link" className="text-sm font-medium text-primary hover:underline">
            Abrir ordem de serviço
          </Link>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {visit.notes ? (
          <div>
            <p className="font-medium">Observações da visita</p>
            <p className="whitespace-pre-line text-muted-foreground">{visit.notes}</p>
          </div>
        ) : null}
        {order?.report ? (
          <div>
            <p className="font-medium">Relatório do técnico</p>
            <p className="whitespace-pre-line text-muted-foreground">{order.report}</p>
          </div>
        ) : null}
        {done.length > 0 ? (
          <div>
            <p className="font-medium">Checklist feito</p>
            <ul className="mt-1 flex flex-col gap-0.5 text-muted-foreground">
              {done.map((item) => (
                <li key={item.id} className="flex items-center gap-1.5">
                  <Check className="size-3.5 shrink-0 text-success" aria-hidden /> {item.label}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {photos.length > 0 ? (
          <div>
            <p className="font-medium">Fotos ({photos.length})</p>
            <ul className="mt-1.5 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
              {photos.map((photo) => (
                <li key={photo.id}>
                  <a href={photoUrls[photo.id]} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border">
                    <Image src={photoUrls[photo.id]} alt={photo.caption ?? "Foto da visita"} width={160} height={120} unoptimized className="aspect-[4/3] w-full object-cover" />
                  </a>
                  {photo.caption ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{photo.caption}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {!visit.notes && !order?.report && done.length === 0 && photos.length === 0 ? (
          <p className="text-muted-foreground">A visita não tem observações, relatório nem fotos registrados.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
