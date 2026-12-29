// Sobe o build de produção numa porta própria (3200), com o gateway de pagamento e o e-mail de
// teste, contra o Supabase LOCAL. Não encosta no app do stage (porta 3000).
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const SERVICE_ROLE_LOCAL =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const ANON_LOCAL =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

function localSupabaseUrl() {
  const line = existsSync(".env.local")
    ? readFileSync(".env.local", "utf8").split("\n").find((row) => row.startsWith("NEXT_PUBLIC_SUPABASE_URL="))
    : undefined;
  const url = line?.slice(line.indexOf("=") + 1).trim();
  if (!url || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) {
    throw new Error("O passo a passo só grava contra o Supabase LOCAL (NEXT_PUBLIC_SUPABASE_URL do .env.local).");
  }
  return url;
}

export async function startServer(port = 3200) {
  if (!existsSync(".next/BUILD_ID")) throw new Error("Rode `npx next build` antes de gravar.");
  const baseURL = `http://localhost:${port}`;
  // Grupo de processos próprio: ao parar, o next-server filho sai junto.
  const server = spawn("node_modules/.bin/next", ["start", "-p", String(port)], {
    detached: true,
    stdio: ["ignore", "ignore", "ignore"],
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: localSupabaseUrl(),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_LOCAL,
      NEXT_PUBLIC_BACKEND_PROVIDER: "supabase",
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_LOCAL,
      PAYMENT_GATEWAY: "fake",
      EMAIL_PROVIDER: "console",
      COMPANY_REGISTRY: "fake",
      RATE_LIMIT_STORE: "memory",
      APP_URL: baseURL,
      SIGNUP_ENABLED: "true",
      SIGNUP_RATE_LIMIT_PER_IP: "1000",
    },
  });
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      const response = await fetch(`${baseURL}/login`);
      if (response.ok) return {
        baseURL,
        stop: () => {
          try {
            process.kill(-server.pid, "SIGTERM");
          } catch {
            // Já tinha saído.
          }
        },
      };
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  process.kill(-server.pid, "SIGTERM");
  throw new Error(`O app não respondeu em ${baseURL}.`);
}
