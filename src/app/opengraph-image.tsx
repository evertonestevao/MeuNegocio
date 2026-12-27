import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { brand } from "@/config/brand";
import { LANDING_SCREENS } from "@/features/marketing/content";

/** Prévia exibida quando o link é compartilhado (WhatsApp, Facebook, LinkedIn) e em buscadores. */
export const alt = `${brand.name}: ${brand.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#17222f";
const YELLOW = "#f0b429";
// Captura real do Financeiro no celular (demonstração), gerada por scripts/generate-landing-screens.mjs.
const PHONE_SCREEN = "financeiro-celular.jpg";
const SCREEN_WIDTH = 250;
const SCREEN_HEIGHT = Math.round((SCREEN_WIDTH * 900) / 390);

export default async function OpengraphImage() {
  const screen = await readFile(join(process.cwd(), "public", LANDING_SCREENS, PHONE_SCREEN));
  const screenSrc = `data:image/jpeg;base64,${screen.toString("base64")}`;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: NAVY, color: "#ffffff", position: "relative", overflow: "hidden" }}>
        {/* Brilho amarelo atrás do celular. */}
        <div
          style={{
            position: "absolute",
            right: -110,
            top: 5,
            width: 620,
            height: 620,
            borderRadius: 310,
            background: "radial-gradient(circle, rgba(240,180,41,0.45) 0%, rgba(240,180,41,0) 68%)",
          }}
        />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 760, padding: "64px 0 64px 72px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <svg width="96" height="96" viewBox="0 0 100 100">
              <rect width="100" height="100" rx="22" fill={YELLOW} />
              <path d="M22 28h14l26 32V36h-9l16-20 16 20h-9v44H62L36 48v28H22z" fill={NAVY} />
            </svg>
            <span style={{ fontSize: 60, letterSpacing: -1 }}>{brand.name}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <span style={{ fontSize: 54, lineHeight: 1.15, letterSpacing: -1 }}>{brand.tagline}</span>
            <span style={{ fontSize: 29, color: "#c9d2dc", lineHeight: 1.35 }}>
              Orçamento aprovado pelo celular, agenda, ordem de serviço e quanto sobrou em cada serviço.
            </span>
          </div>
          <div style={{ display: "flex", height: 10, width: 160, borderRadius: 5, background: YELLOW }} />
        </div>
        {/* Celular inteiro à direita, com a tela real. */}
        <div
          style={{
            position: "absolute",
            left: 862,
            top: 22,
            display: "flex",
            padding: 12,
            borderRadius: 48,
            background: "#0b1119",
            border: "2px solid #3a4756",
            boxShadow: "0 30px 60px rgba(0,0,0,0.5)",
          }}
        >
          <img src={screenSrc} width={SCREEN_WIDTH} height={SCREEN_HEIGHT} style={{ borderRadius: 36 }} alt="" />
        </div>
      </div>
    ),
    size,
  );
}
