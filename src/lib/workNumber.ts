/**
 * Número da obra: a sequência que só o orçamento aprovado ganha. Cada empresa escolhe a palavra (Obra,
 * Serviço, OS, Contrato) ou não usa; sem uso, as telas mostram só o número do orçamento, como antes.
 */
export const WORK_LABEL_OPTIONS = {
  none: "Não usar",
  obra: "Obra",
  servico: "Serviço",
  os: "OS",
  contrato: "Contrato",
} as const;

export type WorkLabel = keyof typeof WORK_LABEL_OPTIONS;

export const WORK_LABELS = Object.keys(WORK_LABEL_OPTIONS) as WorkLabel[];

/** A palavra da empresa, ou null quando ela não usa número de obra. */
export function workWord(label: WorkLabel | null | undefined): string | null {
  return label && label !== "none" ? WORK_LABEL_OPTIONS[label] : null;
}

/** "Obra 129", ou null sem número ou sem uso. */
export function formatWorkNumber(label: WorkLabel | null | undefined, number: number | null | undefined): string | null {
  const word = workWord(label);
  return word && number ? `${word} ${number}` : null;
}
