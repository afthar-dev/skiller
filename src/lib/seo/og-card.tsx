import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_ALT = "Skiller: learn it, sell it, be known for it";

/** The default share card: shown when a page has no picture of its own. */
export function ogCard() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0a0a0a", color: "#ffffff", padding: 80 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 72, height: 72, borderRadius: 16, background: "#b91c1c", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 900 }}>S</div>
          <div style={{ fontSize: 48, fontWeight: 800 }}>skiller</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 96, fontWeight: 900, lineHeight: 1.02 }}>
          <div>Learn it.</div>
          <div style={{ color: "#ef4444" }}>Sell it.</div>
          <div>Be known for it.</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
