import { createServerClient } from "@supabase/ssr";
import { isAuthApiError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE, isDemoPath } from "@/config/demo";
import { getClientEnv } from "@/config/env";
import { buildRefRewrite } from "@/modules/resellers/referralCookie";

/**
 * Proxy (o "middleware" do Next 16): mantém a sessão Supabase renovada nos
 * cookies e faz a checagem OTIMISTA de auth para redirecionar cedo. A
 * autorização real (membership, papel, empresa ativa) acontece nos layouts
 * de servidor e services — proxy nunca é a única barreira.
 */

/** Rotas que exigem usuário logado. */
const PROTECTED_PREFIXES = [
  "/dashboard",
  "/onboarding",
  "/invites",
  "/reset-password",
  "/accept-terms",
  "/admin",
  "/vendedor",
  "/escolher-area",
  "/acesso-suspenso",
  "/assinar",
  "/empresa-suspensa",
];
/** Rotas de auth que usuário logado não deve rever. */
const AUTH_ONLY_ANONYMOUS = ["/login", "/signup", "/forgot-password"];

/** Usa nextUrl, que já vem com o host público: em request.url, atrás de túnel, ele é o interno. */
function redirectTo(request: NextRequest, destination: string) {
  const [pathname, search] = destination.split("?");
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = search ? `?${search}` : "";
  return NextResponse.redirect(url);
}

export async function proxy(request: NextRequest) {
  // Link de afiliado por ?ref=: vai para /r/[codigo], que grava o cookie e limpa a URL.
  const refRewrite = buildRefRewrite(request.nextUrl.pathname, request.nextUrl.searchParams);
  if (refRewrite) {
    return redirectTo(request, refRewrite);
  }

  const { pathname: requestedPath } = request.nextUrl;
  if (requestedPath === "/demo" || requestedPath.startsWith("/demo/")) {
    return NextResponse.next({ request });
  }

  // Demonstração: resolve aqui, sem criar client nem falar com o Supabase.
  if (request.cookies.has(DEMO_COOKIE)) {
    if (isDemoPath(requestedPath)) return NextResponse.next({ request });
    if (PROTECTED_PREFIXES.some((prefix) => requestedPath.startsWith(prefix))) {
      return redirectTo(request, "/dashboard");
    }
    // Saiu para o site ou para criar conta: a demonstração termina aqui. Só em navegação de
    // verdade: o Next pré-busca os links visíveis, e isso não pode encerrar a demonstração.
    // O modo, e não o destino, porque o service worker repassa a navegação com outro destino.
    request.cookies.delete(DEMO_COOKIE);
    const leaving = NextResponse.next({ request });
    if (request.headers.get("sec-fetch-mode") === "navigate") leaving.cookies.delete(DEMO_COOKIE);
    return leaving;
  }

  let response = NextResponse.next({ request });

  const env = getClientEnv();
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // getClaims valida o JWT localmente (rápido) e renova a sessão se preciso.
  const { data } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(data?.claims);
  const { pathname } = request.nextUrl;

  if (!isAuthenticated && PROTECTED_PREFIXES.some((p) => pathname.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }

  if (isAuthenticated && AUTH_ONLY_ANONYMOUS.some((p) => pathname.startsWith(p))) {
    // getClaims só confere o JWT, que segue válido até expirar mesmo depois de a sessão ser
    // encerrada no servidor (saiu em outro aparelho, conta excluída). O painel confere de
    // verdade e manda para o login; mandar de volta sem conferir aqui fazia um loop.
    const { data: userData, error } = await supabase.auth.getUser();
    if (userData.user) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      url.search = "";
      return NextResponse.redirect(url);
    }
    if (isAuthApiError(error) && (error.status === 401 || error.status === 403)) {
      return clearSessionCookies(request);
    }
  }

  return response;
}

/** Cookies da sessão Supabase (`sb-<ref>-auth-token`, inteiro ou em pedaços `.0`, `.1`…). */
const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

/** Sessão recusada pelo servidor: some com os cookies dela e deixa a tela de login abrir. */
function clearSessionCookies(request: NextRequest) {
  const names = request.cookies.getAll().map((cookie) => cookie.name).filter((name) => SESSION_COOKIE.test(name));
  for (const name of names) request.cookies.delete(name);
  const response = NextResponse.next({ request });
  for (const name of names) response.cookies.delete(name);
  return response;
}

export const config = {
  // Tudo, exceto estáticos, o webhook de pagamento (autenticado por assinatura), a rotina diária
  // (autenticada por segredo) e o link de afiliado (público e de alto tráfego: não precisa de sessão).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw\\.js|offline\\.html|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|opengraph-image|api/webhooks|api/cron|r/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
