import { z } from "zod";

/** Nome da área do serviço: valida no navegador e de novo no servidor. */
export const serviceAreaNameSchema = z
  .string()
  .trim()
  .min(2, "Informe o nome da área, com pelo menos 2 letras.")
  .max(60, "Use até 60 caracteres.");
