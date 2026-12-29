import { z } from "zod";
import { AppError } from "@/lib/errors";
import type { Profile } from "@/types/database";

/** Perfil do usuário logado (dados pessoais, não de empresa). */

/** Na conta (metadados do login): a escolha de tours guiados já foi oferecida. */
export const TOURS_OFFERED_KEY = "tours_offered_at";

export function wereToursOffered(metadata: Record<string, unknown> | undefined): boolean {
  return typeof metadata?.[TOURS_OFFERED_KEY] === "string";
}

export interface UserRepository {
  getMyProfile(): Promise<Profile | null>;
  updateMyProfile(data: { full_name: string }): Promise<void>;
  /** Guarda na conta que a escolha de tours já apareceu (abre sozinha só no primeiro acesso). */
  markToursOffered(at: string): Promise<void>;
}

const fullNameSchema = z.string().trim().min(2, "Informe seu nome").max(120);

export function createUserService(repo: UserRepository) {
  async function getMyProfile(): Promise<Profile | null> {
    return repo.getMyProfile();
  }

  async function updateMyProfile(input: { fullName: unknown }): Promise<void> {
    const parsed = fullNameSchema.safeParse(input.fullName);
    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        parsed.error.issues[0]?.message ?? "Nome inválido",
      );
    }
    await repo.updateMyProfile({ full_name: parsed.data });
  }

  async function markToursOffered(now: Date = new Date()): Promise<void> {
    await repo.markToursOffered(now.toISOString());
  }

  return { getMyProfile, updateMyProfile, markToursOffered };
}

export type UserService = ReturnType<typeof createUserService>;
