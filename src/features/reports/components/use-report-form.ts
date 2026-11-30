"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { NO_CARD, reportFilterSchema } from "@/features/reports/schemas";
import { downloadReport } from "@/features/reports/report-file";
import { reportPeriods } from "@/features/reports/periods";
import { buildReportAction } from "@/server/actions/reports";
import type { PaymentCard } from "@/types/finance";
import type { ReportKind } from "@/types/report";

export function useReportForm({ companyName, cards, today, onDone }: { companyName: string; cards: PaymentCard[]; today: string; onDone: () => void }) {
  const periods = reportPeriods(today);
  const [kind, setKind] = useState<ReportKind>("statement");
  const [from, setFrom] = useState(periods[0].from);
  const [to, setTo] = useState(periods[0].to);
  const [includeIn, setIncludeIn] = useState(true);
  const [includeOut, setIncludeOut] = useState(true);
  const [method, setMethod] = useState("");
  /** Desmarcados: assim um cartão novo já entra marcado. */
  const [unchecked, setUnchecked] = useState<string[]>([]);
  const [format, setFormat] = useState<"pdf" | "xlsx">("pdf");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const options = [...cards, { id: NO_CARD, name: "Sem cartão informado" }];

  function toggleCard(id: string) {
    setUnchecked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function submit() {
    setError(null);
    const selected = options.filter((option) => !unchecked.includes(option.id)).map((option) => option.id);
    const parsed = reportFilterSchema.safeParse({ kind, from, to, includeIn, includeOut, method, cardIds: kind === "cards" && selected.length < options.length ? selected : null });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Confira os filtros.");
    startTransition(async () => {
      try {
        const result = await buildReportAction(parsed.data);
        if (!result.report) return setError(result.error ?? "Não foi possível gerar o relatório.");
        if (result.report.rows.length === 0) return setError("Nenhum lançamento com esses filtros. Confira o período.");
        await downloadReport(result.report, companyName, format);
        toast.success("Relatório baixado");
        onDone();
      } catch {
        setError("Não foi possível gerar o relatório. Tente de novo.");
      }
    });
  }

  return { periods, kind, setKind, from, setFrom, to, setTo, includeIn, setIncludeIn, includeOut, setIncludeOut, method, setMethod, options, unchecked, toggleCard, format, setFormat, error, pending, submit };
}
