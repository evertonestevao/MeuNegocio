"use client";

import { startTransition, useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { extendCourtesyAction } from "@/server/actions/platformCompanies";

/** Prorrogar a cortesia com prazo em +7 dias. Vencida também volta: os dias contam de hoje. */
export function ExtendCourtesyForm({ companyId, days }: { companyId: string; days: number }) {
  const [state, dispatch, pending] = useActionState(extendCourtesyAction, undefined);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => dispatch(data));
      }}
      className="flex flex-col gap-3 print:hidden"
    >
      {state?.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {state?.success ? (
        <Alert>
          <AlertDescription>{state.success}</AlertDescription>
        </Alert>
      ) : null}
      <input type="hidden" name="companyId" value={companyId} />
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Prorrogando..." : `+${days} dias`}
        </Button>
      </div>
    </form>
  );
}
