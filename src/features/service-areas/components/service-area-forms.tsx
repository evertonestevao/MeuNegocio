"use client";

import { Pencil, Plus, Shapes, Trash2 } from "lucide-react";
import { DialogForm } from "@/components/dialog-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { serviceAreaNameSchema } from "@/features/service-areas/schemas";
import { deleteServiceAreaAction, saveServiceAreaAction, setQuoteAreaAction, toggleServiceAreaAction } from "@/server/actions/serviceAreas";
import type { ServiceArea } from "@/types/database";

const SELECT_CLASS =
  "border-input h-11 md:h-9 w-full rounded-lg border bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

function validateArea(formData: FormData) {
  serviceAreaNameSchema.parse(formData.get("name") ?? "");
}

export function ServiceAreaFormButton({ area }: { area?: ServiceArea }) {
  const id = `${area?.id ?? "new-area"}-name`;
  return (
    <DialogForm
      title={area ? "Renomear área" : "Nova área"}
      action={saveServiceAreaAction}
      validate={validateArea}
      submitLabel="Salvar área"
      trigger={(open) =>
        area ? (
          <Button variant="edit" size="icon-sm" aria-label={`Renomear ${area.name}`} onClick={open}>
            <Pencil className="size-4" />
          </Button>
        ) : (
          <Button variant="outline" size="sm" onClick={open}>
            <Plus className="size-4" /> Nova área
          </Button>
        )
      }
    >
      {area ? <input type="hidden" name="areaId" value={area.id} /> : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>Nome da área</Label>
        <Input id={id} name="name" defaultValue={area?.name ?? ""} autoComplete="off" autoFocus placeholder="Ex.: Elétrica" />
        <p className="text-xs text-muted-foreground">Renomear muda também nos orçamentos que já usam esta área.</p>
      </div>
    </DialogForm>
  );
}

export function ToggleServiceAreaButton({ area }: { area: ServiceArea }) {
  return (
    <DialogForm
      title={area.active ? "Desativar área" : "Ativar área"}
      description={
        area.active
          ? `Desativar ${area.name}? Os orçamentos que já usam continuam com ela, mas ela deixa de ser oferecida.`
          : `Ativar ${area.name}? Ela volta a ser oferecida nos orçamentos.`
      }
      action={toggleServiceAreaAction}
      submitLabel={area.active ? "Desativar" : "Ativar"}
      trigger={(open) => (
        <Button variant="ghost" size="sm" onClick={open}>
          {area.active ? "Desativar" : "Ativar"}
        </Button>
      )}
    >
      <input type="hidden" name="areaId" value={area.id} />
      <input type="hidden" name="active" value={area.active ? "0" : "1"} />
    </DialogForm>
  );
}

export function DeleteServiceAreaButton({ area }: { area: ServiceArea }) {
  return (
    <DialogForm
      title="Excluir área"
      description={`Excluir ${area.name}? Os orçamentos que já usam continuam com o nome dela no resultado.`}
      action={deleteServiceAreaAction}
      submitLabel="Excluir"
      variant="destructive"
      trigger={(open) => (
        <Button variant="destructive" size="icon-sm" aria-label={`Excluir ${area.name}`} onClick={open}>
          <Trash2 className="size-4" />
        </Button>
      )}
    >
      <input type="hidden" name="areaId" value={area.id} />
    </DialogForm>
  );
}

/** Lista das áreas em Configurações: nomes, situação e, para quem administra, os botões. */
export function ServiceAreaList({ areas, canManage }: { areas: ServiceArea[]; canManage: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {areas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma área ainda. Exemplos: Civil, Elétrica, Mecânica.</p>
      ) : (
        <ul className="flex flex-col divide-y text-sm">
          {areas.map((area) => (
            <li key={area.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <span className="flex min-w-0 items-center gap-2">
                <span className="break-words font-medium">{area.name}</span>
                {area.active ? null : <Badge variant="outline">Inativa</Badge>}
              </span>
              {canManage ? (
                <span className="flex shrink-0 items-center">
                  <ToggleServiceAreaButton area={area} />
                  <ServiceAreaFormButton area={area} />
                  <DeleteServiceAreaButton area={area} />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div>
          <ServiceAreaFormButton />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Área do orçamento, na página dele: classifica em qualquer situação (não muda valores). Mostra a área
 * atual (mesmo inativa ou excluída) e oferece só as ativas.
 */
export function QuoteAreaButton({ quoteId, current, areas }: { quoteId: string; current: { id: string; name: string } | null; areas: ServiceArea[] }) {
  const options = areas.filter((area) => area.active);
  return (
    <DialogForm
      title="Área do serviço"
      description="Classifica o serviço para o resultado por área, no Financeiro. Não muda nenhum valor."
      action={setQuoteAreaAction}
      submitLabel="Salvar"
      trigger={(open) => (
        <Button variant="outline" size="sm" onClick={open}>
          <Shapes className="size-4" /> {current ? `Área: ${current.name}` : "Escolher área"}
        </Button>
      )}
    >
      <input type="hidden" name="quoteId" value={quoteId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${quoteId}-area`}>Área</Label>
        <select id={`${quoteId}-area`} name="areaId" defaultValue={current && options.some((area) => area.id === current.id) ? current.id : ""} className={SELECT_CLASS}>
          <option value="">Sem área</option>
          {options.map((area) => (
            <option key={area.id} value={area.id}>
              {area.name}
            </option>
          ))}
        </select>
        {current && !options.some((area) => area.id === current.id) ? (
          <p className="text-xs text-muted-foreground">A área atual ({current.name}) não está mais ativa. Escolha outra ou deixe como está, fechando esta janela.</p>
        ) : null}
      </div>
    </DialogForm>
  );
}
