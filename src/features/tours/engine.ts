import type { RoleCode } from "@/types/database";
import type { Tour, TourStep } from "@/types/tour";
import { TOURS } from "./tours";

/** Regras do tour sem tela: quais tours e passos cada papel vê e onde desenhar texto e seta. */

export function toursFor(role: RoleCode | string): Tour[] {
  return TOURS.filter((tour) => (tour.roles as string[]).includes(role));
}

export function findTour(id: string): Tour | undefined {
  return TOURS.find((tour) => tour.id === id);
}

/** Passos do tour que valem para o papel (alguns são só do escritório, outros só de quem vai a campo). */
export function stepsFor(tour: Tour, role: RoleCode | string): TourStep[] {
  return tour.steps.filter((step) => !step.roles || (step.roles as string[]).includes(role));
}

/** "nav:/dashboard/clients" → "/dashboard/clients"; null quando o ponto não é um item do menu. */
export function navHref(target: string): string | null {
  return target.startsWith("nav:") ? target.slice(4) : null;
}

/** Valor de `data-tour` do botão "Mais" do celular. */
export const MORE_TARGET = "nav:more";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface TourLayout {
  card: { left: number; top: number; width: number };
  /** Seta: começa perto do texto, curva e termina na borda do ponto destacado. Sem seta quando o texto cobre o ponto. */
  arrow: { from: Point; control: Point; to: Point; head: [Point, Point] } | null;
  /** Sem espaço fora do ponto (um formulário que ocupa a tela): o texto fica no topo e pode ser recolhido. */
  overlaps: boolean;
}

const EDGE = 16;
const GAP = 64;
const MOBILE = 640;
const SIDE_MIN = 300;
const SIDE_MAX = 440;

/** O recorte aceso não passa da tela: um cartão alto demais fica cortado nas bordas da tela. */
export function clampBox(box: Box, viewport: { width: number; height: number }, pad = 6): Box {
  const left = Math.max(pad, box.left - pad);
  const top = Math.max(pad, box.top - pad);
  const right = Math.min(viewport.width - pad, box.left + box.width + pad);
  const bottom = Math.min(viewport.height - pad, box.top + box.height + pad);
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Onde ficam o texto e a seta. No computador, ao lado do ponto (direita, senão esquerda, com a
 * largura que couber); no celular ou sem espaço do lado, em cima ou embaixo, no lado com espaço.
 * Sem espaço em lugar nenhum, o texto vai para o topo da tela: os botões de salvar ficam embaixo.
 */
export function layoutFor(hole: Box, cardHeight: number, viewport: { width: number; height: number }): TourLayout {
  const { width: vw, height: vh } = viewport;
  const centerX = hole.left + hole.width / 2;
  const centerY = hole.top + hole.height / 2;
  const right = hole.left + hole.width;
  const bottom = hole.top + hole.height;

  if (vw >= MOBILE) {
    const roomRight = vw - EDGE - right - GAP;
    const roomLeft = hole.left - GAP - EDGE;
    const onRight = roomRight >= SIDE_MIN;
    if (onRight || roomLeft >= SIDE_MIN) {
      const width = Math.min(SIDE_MAX, onRight ? roomRight : roomLeft);
      const left = onRight ? right + GAP : hole.left - GAP - width;
      const top = clamp(centerY - 40, EDGE, vh - cardHeight - EDGE);
      const from = { x: onRight ? left - 10 : left + width + 10, y: clamp(centerY, top + 24, top + 60) };
      const to = { x: onRight ? right + 10 : hole.left - 10, y: centerY };
      return { card: { left, top, width }, arrow: curve(from, to), overlaps: false };
    }
  }

  const width = vw < MOBILE ? vw - 2 * EDGE : Math.min(520, vw - 2 * EDGE);
  const left = clamp(centerX - width / 2, EDGE, vw - width - EDGE);
  const need = cardHeight + GAP;
  const roomAbove = hole.top - EDGE >= need;
  const roomBelow = vh - bottom - EDGE >= need;
  if (!roomAbove && !roomBelow) return { card: { left, top: EDGE, width }, arrow: null, overlaps: true };
  const above = roomAbove && (centerY > vh / 2 || !roomBelow);
  const top = above ? hole.top - GAP - cardHeight : bottom + GAP;
  const fromX = clamp(centerX, left + 40, left + width - 40);
  const from = { x: fromX, y: above ? top + cardHeight + 10 : top - 10 };
  const to = { x: centerX, y: above ? hole.top - 10 : bottom + 10 };
  return { card: { left, top, width }, arrow: curve(from, to), overlaps: false };
}

/** Curva de mão: o ponto de controle sai para o lado, e a ponta abre em duas linhas. */
function curve(from: Point, to: Point): NonNullable<TourLayout["arrow"]> {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const bend = Math.min(60, length * 0.35);
  const control = { x: (from.x + to.x) / 2 - (dy / length) * bend, y: (from.y + to.y) / 2 + (dx / length) * bend * (dx >= 0 ? -1 : 1) };
  const angle = Math.atan2(to.y - control.y, to.x - control.x);
  const wing = (offset: number): Point => ({ x: to.x - 16 * Math.cos(angle + offset), y: to.y - 16 * Math.sin(angle + offset) });
  return { from, control, to, head: [wing(0.5), wing(-0.5)] };
}
