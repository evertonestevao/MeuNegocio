import type { RoleCode } from "./database";

/**
 * Como o passo avança:
 * - "next": a pessoa lê e toca em Próximo;
 * - "click": a pessoa toca no ponto destacado (um item do menu, um botão);
 * - "gone": o ponto destacado some (o formulário salvou e fechou);
 * - { until }: aparece outro ponto (a tela seguinte abriu depois de salvar).
 */
export type TourAdvance = "next" | "click" | "gone" | { until: string };

export interface TourStep {
  /**
   * O ponto destacado: o valor de `data-tour` na tela. "nav:<rota>" é um item do menu; no
   * celular, se ele estiver dentro de "Mais", o tour aponta primeiro para "Mais".
   */
  target: string;
  title: string;
  text: string;
  advance: TourAdvance;
  /** Tela do passo, para o botão "Ir para lá" quando a pessoa estiver em outra. */
  route?: string;
  /** Texto quando o ponto não existe na conta (ainda não há visita, serviço...). */
  missing?: string;
  /** Sem o ponto, os passos seguintes não têm o que mostrar: o tour termina aqui. */
  stopIfMissing?: boolean;
  /** Só para estes papéis; sem isso, todos os papéis do tour. */
  roles?: RoleCode[];
}

export interface Tour {
  id: string;
  title: string;
  /** Uma frase: o que a pessoa aprende. */
  summary: string;
  roles: RoleCode[];
  /** Tela em que o tour começa; sem isso, começa onde a pessoa está. */
  startAt?: string;
  steps: TourStep[];
}
