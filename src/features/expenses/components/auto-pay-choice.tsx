/**
 * Como a recorrência é paga. Usado na recorrência de Gastos e no pagamento mensal da Equipe.
 * "Eu marco quando pagar" (padrão do que é novo): o lançamento do mês entra em A pagar. "Débito
 * automático": conta como pago sozinho no dia.
 */
export function AutoPayChoice({ name = "autoPay", defaultAuto }: { name?: string; defaultAuto: boolean }) {
  const options = [
    { value: "manual", label: "Eu marco quando pagar", hint: "Entra em A pagar. Se passar do dia, aparece atrasado." },
    { value: "auto", label: "Débito automático", hint: "Sai sozinho do banco: conta como pago no dia." },
  ] as const;
  return (
    <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
      <legend className="mb-1.5 text-sm font-medium">Como paga</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
          >
            <input type="radio" name={name} value={option.value} defaultChecked={(option.value === "auto") === defaultAuto} className="mt-1" />
            <span className="flex flex-col">
              {option.label}
              <span className="text-xs text-muted-foreground">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
