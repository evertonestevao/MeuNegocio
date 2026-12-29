import { describe, expect, it } from "vitest";
import type { Profile } from "@/types/database";
import { createUserService, wereToursOffered, type UserRepository } from "./userService";

function makeRepo(updates: Array<Record<string, unknown>>): UserRepository {
  return {
    async getMyProfile() {
      return null as Profile | null;
    },
    async updateMyProfile(data) {
      updates.push(data);
    },
    async markToursOffered(at) {
      updates.push({ tours_offered_at: at });
    },
  };
}

describe("userService.updateMyProfile", () => {
  it("grava só o nome, sem espaços nas pontas", async () => {
    const updates: Array<Record<string, unknown>> = [];
    await createUserService(makeRepo(updates)).updateMyProfile({ fullName: "  Ana Lima " });
    expect(updates).toEqual([{ full_name: "Ana Lima" }]);
  });

  it("recusa nome curto demais ou que não é texto", async () => {
    const updates: Array<Record<string, unknown>> = [];
    const service = createUserService(makeRepo(updates));
    await expect(service.updateMyProfile({ fullName: "A" })).rejects.toMatchObject({ code: "validation_error" });
    await expect(service.updateMyProfile({ fullName: 123 })).rejects.toMatchObject({ code: "validation_error" });
    expect(updates).toEqual([]);
  });
});

describe("tours guiados oferecidos", () => {
  it("grava a data em que a escolha de tours apareceu", async () => {
    const updates: Array<Record<string, unknown>> = [];
    await createUserService(makeRepo(updates)).markToursOffered(new Date("2026-12-29T15:00:00Z"));
    expect(updates).toEqual([{ tours_offered_at: "2026-12-29T15:00:00.000Z" }]);
  });

  it("só conta como oferecido com a data gravada", () => {
    expect(wereToursOffered(undefined)).toBe(false);
    expect(wereToursOffered({})).toBe(false);
    expect(wereToursOffered({ tours_offered_at: true })).toBe(false);
    expect(wereToursOffered({ tours_offered_at: "2026-12-29T15:00:00.000Z" })).toBe(true);
  });
});
