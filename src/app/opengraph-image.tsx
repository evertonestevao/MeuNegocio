import { ImageResponse } from "next/og";
import { brand } from "@/config/brand";

/** Prévia exibida quando o link é compartilhado (WhatsApp, Facebook, LinkedIn) e em buscadores. */
export const alt = `${brand.name}: ${brand.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#17222f";
const YELLOW = "#f0b429";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: NAVY,
          color: "#ffffff",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <svg width="112" height="112" viewBox="0 0 100 100">
            <rect width="100" height="100" rx="22" fill={YELLOW} />
            <path d="M22 28h14l26 32V36h-9l16-20 16 20h-9v44H62L36 48v28H22z" fill={NAVY} />
          </svg>
          <span style={{ fontSize: 68, fontWeight: 700, letterSpacing: -1 }}>{brand.name}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <span style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.15, letterSpacing: -1 }}>{brand.tagline}</span>
          <span style={{ fontSize: 32, color: "#c9d2dc", lineHeight: 1.3 }}>
            Orçamento aprovado pelo celular, agenda, ordem de serviço e quanto sobrou em cada serviço.
          </span>
        </div>
        <div style={{ display: "flex", height: 10, width: 160, borderRadius: 5, background: YELLOW }} />
      </div>
    ),
    size,
  );
}
