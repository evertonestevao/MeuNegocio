import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { navItems } from "@/components/app-shell/nav-items";
import type { RoleCode } from "@/types/database";
import { clampBox, layoutFor, navHref, stepsFor, toursFor } from "./engine";
import { TOURS } from "./tours";

const ROLES: RoleCode[] = ["owner", "admin", "member", "technician"];

/** Todos os pontos marcados no código: data-tour="x" e tourId="x" (botões que repassam o ponto). */
function markedTargets(): Set<string> {
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx$/.test(name)) {
        for (const match of readFileSync(path, "utf8").matchAll(/(?:data-tour|tourId)="([^"]+)"/g)) found.add(match[1]);
      }
    }
  };
  walk(join(process.cwd(), "src"));
  return found;
}

describe("tours guiados", () => {
  it("cada tour tem id único e passos para todos os papéis dele", () => {
    expect(new Set(TOURS.map((tour) => tour.id)).size).toBe(TOURS.length);
    for (const tour of TOURS) {
      for (const role of tour.roles) expect(stepsFor(tour, role).length, `${tour.id} / ${role}`).toBeGreaterThan(1);
      for (const step of tour.steps) for (const role of step.roles ?? []) expect(tour.roles, `${tour.id}: ${step.title}`).toContain(role);
    }
  });

  it("todo papel tem ao menos um tour, e o técnico só vê o da ordem de serviço", () => {
    for (const role of ROLES) expect(toursFor(role).length).toBeGreaterThan(0);
    expect(toursFor("technician").map((tour) => tour.id)).toEqual(["ordem-de-servico"]);
    expect(toursFor("member").map((tour) => tour.id)).not.toContain("financeiro");
  });

  it("item do menu apontado existe e aparece para quem faz o passo", () => {
    for (const tour of TOURS) {
      for (const role of tour.roles) {
        for (const step of stepsFor(tour, role)) {
          const href = navHref(step.target);
          if (!href) continue;
          const item = navItems.find((candidate) => candidate.href === href);
          expect(item, `${tour.id}: ${step.target}`).toBeDefined();
          expect(item?.roles, `${tour.id}: ${step.target} para ${role}`).toContain(role);
        }
      }
    }
  });

  it("todo ponto dos passos está marcado em alguma tela", () => {
    const marked = markedTargets();
    for (const tour of TOURS) {
      for (const step of tour.steps) {
        if (!navHref(step.target)) expect(marked, `${tour.id}: ${step.target}`).toContain(step.target);
        if (typeof step.advance === "object") expect(marked, `${tour.id}: ${step.advance.until}`).toContain(step.advance.until);
      }
    }
  });

  it("a rota do passo e o início do tour são telas do sistema", () => {
    const routes = new Set(navItems.map((item) => item.href));
    for (const tour of TOURS) {
      if (tour.startAt) expect(routes).toContain(tour.startAt);
      for (const step of tour.steps) if (step.route) expect(routes, `${tour.id}: ${step.route}`).toContain(step.route);
    }
  });
});

describe("onde ficam o texto e a seta", () => {
  const desktop = { width: 1440, height: 900 };
  const phone = { width: 390, height: 844 };

  it("no computador, o texto fica ao lado do item do menu, e a seta termina nele", () => {
    const hole = { left: 8, top: 220, width: 224, height: 40 };
    const layout = layoutFor(hole, 180, desktop);
    expect(layout.card.left).toBeGreaterThan(hole.left + hole.width);
    expect(layout.card.left + layout.card.width).toBeLessThanOrEqual(desktop.width);
    expect(layout.arrow?.to.x).toBeGreaterThan(hole.left + hole.width);
    expect(layout.arrow?.to.y).toBe(hole.top + hole.height / 2);
  });

  it("formulário no meio da tela: o texto usa o espaço do lado, mais estreito", () => {
    const hole = { left: 458, top: 230, width: 524, height: 440 };
    const layout = layoutFor(hole, 220, desktop);
    expect(layout.overlaps).toBe(false);
    expect(layout.card.left).toBeGreaterThanOrEqual(hole.left + hole.width);
    expect(layout.card.left + layout.card.width).toBeLessThanOrEqual(desktop.width - 16);
  });

  it("formulário que ocupa a tela do celular: o texto vai para o topo, sem seta", () => {
    const hole = { left: 0, top: 70, width: 390, height: 774 };
    const layout = layoutFor(hole, 200, phone);
    expect(layout.overlaps).toBe(true);
    expect(layout.card.top).toBe(16);
    expect(layout.arrow).toBeNull();
  });

  it("no celular, o ponto embaixo deixa o texto em cima, sem sair da tela", () => {
    const hole = { left: 300, top: 780, width: 78, height: 56 };
    const layout = layoutFor(hole, 220, phone);
    expect(layout.card.left).toBe(16);
    expect(layout.card.width).toBe(phone.width - 32);
    expect(layout.card.top + 220).toBeLessThan(hole.top);
    expect(layout.arrow?.to.y).toBeLessThan(hole.top);
  });

  it("no celular, o ponto em cima deixa o texto embaixo", () => {
    const hole = { left: 16, top: 120, width: 358, height: 60 };
    const layout = layoutFor(hole, 200, phone);
    expect(layout.card.top).toBeGreaterThan(hole.top + hole.height);
    expect(layout.card.top + 200).toBeLessThanOrEqual(phone.height);
  });

  it("o recorte aceso não passa das bordas da tela", () => {
    const box = clampBox({ left: -20, top: 700, width: 500, height: 600 }, phone);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.left + box.width).toBeLessThanOrEqual(phone.width);
    expect(box.top + box.height).toBeLessThanOrEqual(phone.height);
  });
});
