"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { DialogForm } from "@/components/dialog-form";
import { Button } from "@/components/ui/button";
import { MaskedInput } from "@/components/masked-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AutoPayChoice } from "@/features/expenses/components/auto-pay-choice";
import { CONTRACT_LABEL, parseEmployeeForm } from "@/features/team/schemas";
import { centsToMoneyInput, formatCents, parseMoneyToCents } from "@/lib/money";
import { DEFAULT_MONTHLY_HOURS, hourlyCostFromMonthly } from "@/lib/monthlyPay";
import { deleteEmployeeAction, saveEmployeeAction } from "@/server/actions/team";
import type { ContractType, EmployeeListItem } from "@/types/database";

const SELECT_CLASS =
  "border-input h-11 md:h-9 w-full rounded-lg border bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export interface LinkableUser {
  id: string;
  name: string;
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function PayModeChoice({ value, onChange }: { value: PayMode; onChange: (value: PayMode) => void }) {
  return (
    <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
      <legend className="mb-1.5 text-sm font-medium">Como recebe</legend>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["hourly", "Por hora"],
            ["monthly", "Valor fixo por mês"],
          ] as const
        ).map(([mode, label]) => (
          <label
            key={mode}
            className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
          >
            <input type="radio" name="payMode" value={mode} checked={value === mode} onChange={() => onChange(mode)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type PayMode = "hourly" | "monthly";

function EmployeeFields({ employee, users }: { employee?: EmployeeListItem; users: LinkableUser[] }) {
  const prefix = employee?.id ?? "new-employee";
  const details = employee?.details;
  const [contract, setContract] = useState<ContractType>(details?.contract_type ?? "clt");
  const [payMode, setPayMode] = useState<PayMode>(details?.monthly_pay_cents ? "monthly" : "hourly");
  const [monthlyPay, setMonthlyPay] = useState(details?.monthly_pay_cents ? centsToMoneyInput(details.monthly_pay_cents) : "");
  const [charges, setCharges] = useState(details?.charges_percent != null ? String(details.charges_percent).replace(".", ",") : "");
  const [hours, setHours] = useState(String(details?.monthly_hours ?? DEFAULT_MONTHLY_HOURS));
  const [payDay, setPayDay] = useState(details?.pay_day ? String(details.pay_day) : "5");

  const clt = contract === "clt";
  // CLT recebe por mês; PJ e autônomo escolhem.
  const monthly = clt || payMode === "monthly";
  const monthlyCents = parseMoneyToCents(monthlyPay) ?? 0;
  const hasMonthly = monthly && monthlyCents > 0;
  const chargesNumber = charges.trim() === "" ? null : Number(charges.replace(",", "."));
  const hoursNumber = Number(hours) || DEFAULT_MONTHLY_HOURS;
  const previewCost = hasMonthly && (chargesNumber === null || Number.isFinite(chargesNumber)) ? hourlyCostFromMonthly(monthlyCents, chargesNumber, hoursNumber) : null;
  // Recorrência feita à mão em Gastos para esta pessoa: oferecida para virar a da Equipe, em vez de criar outra.
  const linkable = details?.monthly_pay_cents ? [] : (employee?.linkable_templates ?? []);

  return (
    <div className="flex flex-col gap-4">
      {employee ? <input type="hidden" name="employeeId" value={employee.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${prefix}-name`} label="Nome">
          <Input id={`${prefix}-name`} name="name" defaultValue={employee?.name ?? ""} autoFocus />
        </Field>
        <Field id={`${prefix}-job`} label="Função">
          <Input id={`${prefix}-job`} name="jobTitle" defaultValue={employee?.job_title ?? ""} />
        </Field>
        <Field id={`${prefix}-phone`} label="Telefone">
          <MaskedInput mask="phone" id={`${prefix}-phone`} name="phone" defaultValue={details?.phone ?? ""} />
        </Field>
        <Field id={`${prefix}-contract`} label="Contrato">
          <select
            id={`${prefix}-contract`}
            name="contractType"
            value={contract}
            onChange={(event) => setContract(event.target.value as ContractType)}
            className={SELECT_CLASS}
          >
            {Object.entries(CONTRACT_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>

        {clt ? null : <PayModeChoice value={payMode} onChange={setPayMode} />}

        {monthly ? (
          <>
            <Field
              id={`${prefix}-monthly`}
              label={clt ? "Salário mensal" : "Valor pago por mês"}
              hint={clt ? "Opcional. Com ele, o custo por hora é calculado e o salário entra em Gastos todo mês." : undefined}
            >
              <MaskedInput mask="money" id={`${prefix}-monthly`} name="monthlyPay" value={monthlyPay} onChange={(event) => setMonthlyPay(event.target.value)} />
            </Field>
            <Field id={`${prefix}-day`} label="Dia do pagamento" hint="De 1 a 28, para existir em todo mês.">
              <Input id={`${prefix}-day`} name="payDay" inputMode="numeric" value={payDay} onChange={(event) => setPayDay(event.target.value)} />
            </Field>
            <Field
              id={`${prefix}-charges`}
              label="Encargos (%)"
              hint={
                clt
                  ? "Férias, 13º, FGTS e INSS da empresa, em % do salário. Varia com o regime: confirme com o seu contador. Vazio conta como 0."
                  : "Normalmente vazio para prestador. Vazio conta como 0."
              }
            >
              <Input id={`${prefix}-charges`} name="chargesPercent" inputMode="decimal" value={charges} onChange={(event) => setCharges(event.target.value)} />
            </Field>
            <Field id={`${prefix}-hours`} label="Horas por mês" hint="Para o custo por hora. 220 é a jornada de 44 horas por semana.">
              <Input id={`${prefix}-hours`} name="monthlyHours" inputMode="numeric" value={hours} onChange={(event) => setHours(event.target.value)} />
            </Field>
            {/* Salário novo: a pessoa marca quando pagar. Quem já tem, mantém o que escolheu. */}
            <AutoPayChoice defaultAuto={employee?.monthly_auto_pay ?? false} />
            {hasMonthly ? null : clt ? (
              <Field id={`${prefix}-cost`} label="Custo por hora" hint="Sem salário: informe o custo por hora (salário e encargos divididos pelas horas do mês).">
                <MaskedInput mask="money" id={`${prefix}-cost`} name="hourlyCost" defaultValue={details ? centsToMoneyInput(details.hourly_cost_cents) : ""} />
              </Field>
            ) : null}
          </>
        ) : (
          <>
            <Field id={`${prefix}-pay`} label="Valor pago por hora" hint="Pago no fechamento das horas do mês.">
              <MaskedInput mask="money" id={`${prefix}-pay`} name="hourlyPay" defaultValue={details ? centsToMoneyInput(details.hourly_pay_cents) : ""} />
            </Field>
            <Field id={`${prefix}-cost`} label="Custo por hora" hint="Opcional. Sem ele, o custo dos serviços usa o valor pago por hora.">
              <MaskedInput mask="money" id={`${prefix}-cost`} name="hourlyCost" defaultValue={details ? centsToMoneyInput(details.hourly_cost_cents) : ""} />
            </Field>
          </>
        )}

        {hasMonthly ? (
          <div className="flex flex-col gap-1 rounded-lg bg-muted px-3 py-2 text-xs sm:col-span-2">
            <span>
              Custo por hora: <span className="font-medium text-foreground">{previewCost !== null ? formatCents(previewCost) : "—"}</span>, usado no custo
              dos serviços.
            </span>
            <span>
              Em Gastos entra {formatCents(monthlyCents)} todo dia {payDay || "—"}, como recorrência, já neste mês se o dia
              ainda não passou{clt ? ". Encargos pagos em guia (FGTS, INSS) você lança à parte." : "."} Para mudar o valor, altere aqui.
            </span>
          </div>
        ) : null}

        {hasMonthly && linkable.length > 0 ? (
          <Field
            id={`${prefix}-link`}
            label="Recorrência que já existe em Gastos"
            hint="Esta pessoa já tem pagamento mensal cadastrado em Gastos. Use o que existe para não lançar em dobro."
          >
            <select id={`${prefix}-link`} name="linkTemplateId" defaultValue={linkable.length === 1 ? linkable[0].id : ""} className={SELECT_CLASS}>
              <option value="">Criar uma nova</option>
              {linkable.map((template) => (
                <option key={template.id} value={template.id}>
                  Usar “{template.description}” ({formatCents(template.amount_cents)}, dia {template.day_of_month})
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        <Field id={`${prefix}-legal`} label="Razão social">
          <Input id={`${prefix}-legal`} name="legalName" defaultValue={details?.legal_name ?? ""} />
        </Field>
        <Field id={`${prefix}-tax`} label="CPF ou CNPJ">
          <MaskedInput mask="cpfCnpj" id={`${prefix}-tax`} name="taxId" defaultValue={details?.tax_id ?? ""} />
        </Field>
        <Field id={`${prefix}-pix`} label="Pix">
          <Input id={`${prefix}-pix`} name="pixKey" defaultValue={details?.pix_key ?? ""} />
        </Field>
        <Field id={`${prefix}-user`} label="Usuário vinculado" hint="Opcional. É o que dá ao técnico acesso às próprias visitas.">
          <select id={`${prefix}-user`} name="userId" defaultValue={employee?.user_id ?? ""} className={SELECT_CLASS}>
            <option value="">Sem acesso</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={employee?.active ?? true} className="size-4" />
        Ativo (pode ser escalado em visitas)
      </label>
      <p className="rounded-lg bg-muted px-3 py-2 text-xs">
        Para prestadores, registre horas por serviço realizado. Evite exigir jornada fixa ou controle de ponto: isso pode
        caracterizar vínculo de emprego.
      </p>
    </div>
  );
}

export function NewEmployeeButton({ users }: { users: LinkableUser[] }) {
  return (
    <DialogForm
      title="Nova pessoa"
      action={saveEmployeeAction}
      validate={parseEmployeeForm}
      submitLabel="Salvar"
      trigger={(open) => (
        <Button data-tour="team-new" onClick={open}>
          <Plus className="size-4" /> Nova pessoa
        </Button>
      )}
    >
      <EmployeeFields users={users} />
    </DialogForm>
  );
}

export function EditEmployeeButton({ employee, users }: { employee: EmployeeListItem; users: LinkableUser[] }) {
  return (
    <DialogForm
      title={`Editar ${employee.name}`}
      action={saveEmployeeAction}
      validate={parseEmployeeForm}
      submitLabel="Salvar"
      trigger={(open) => (
        <Button variant="edit" size="icon-sm" aria-label={`Editar ${employee.name}`} onClick={open}>
          <Pencil className="size-4" />
        </Button>
      )}
    >
      <EmployeeFields employee={employee} users={users} />
    </DialogForm>
  );
}

export function DeleteEmployeeButton({ employee }: { employee: EmployeeListItem }) {
  return (
    <DialogForm
      title="Excluir cadastro"
      description={`Excluir ${employee.name}? Quem aparece em visitas não pode ser excluído, só desativado.`}
      action={deleteEmployeeAction}
      submitLabel="Excluir"
      variant="destructive"
      trigger={(open) => (
        <Button variant="destructive" size="icon-sm" aria-label={`Excluir ${employee.name}`} onClick={open}>
          <Trash2 className="size-4" />
        </Button>
      )}
    >
      <input type="hidden" name="employeeId" value={employee.id} />
    </DialogForm>
  );
}
