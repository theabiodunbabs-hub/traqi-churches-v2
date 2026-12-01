import { ImageResponse } from "next/og";
import { eventDateLine, pictureFor, publicEvent, publicInviter } from "./server-public";

export const OG_SIZE = { width: 1200, height: 630 };

/**
 * The preview card WhatsApp and others show: the flyer if there is one, else the church's colours.
 * On someone's invite link it also carries their picture (when they share it) and "is inviting you".
 */
export async function eventCard(church: string, event: string, code?: string) {
  const [d, by] = await Promise.all([publicEvent(church, event), code ? publicInviter(church, event, code) : null]);
  const color = d?.church.profile?.color ?? "#4f46e5";
  const e = d?.event;
  const theme = e?.theme || e?.tagline;
  const [flyer, photo] = await Promise.all([pictureFor(e?.flyer, 900), pictureFor(by?.photo, 400)]);
  const radius = by?.frame === "square" ? 36 : 75;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: `linear-gradient(135deg, #0f0d1a 0%, ${color} 60%, #f59e0b 130%)`, color: "white", fontFamily: "sans-serif" }}>
        {flyer ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={flyer} alt="" style={{ height: 630, width: 470, objectFit: "cover" }} />
        ) : null}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: flyer ? 52 : 64, flex: 1 }}>
          {by && photo ? (
            <div style={{ display: "flex", alignItems: "center", gap: 24, background: "rgba(255,255,255,0.16)", border: "2px solid rgba(255,255,255,0.28)", borderRadius: 44, padding: 18, paddingRight: 34 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt="" width={150} height={150} style={{ width: 150, height: 150, objectFit: "cover", borderRadius: radius, border: "6px solid white" }} />
              <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ display: "flex", fontSize: by.name.length > 18 ? 36 : 44, fontWeight: 800, lineHeight: 1.05 }}>{by.name}</div>
                <div style={{ display: "flex", fontSize: 28, opacity: 0.88, marginTop: 8 }}>is inviting you</div>
              </div>
            </div>
          ) : <div style={{ display: "flex", fontSize: 28, opacity: 0.85, textTransform: "uppercase", letterSpacing: 4 }}>{d?.church.name ?? "Traqi"}</div>}
          <div style={{ display: "flex", flexDirection: "column" }}>
            {theme && !photo ? <div style={{ display: "flex", fontSize: 32, fontStyle: "italic", opacity: 0.9, marginBottom: 16 }}>{`“${theme}”`}</div> : null}
            <div style={{ display: "flex", fontSize: flyer || photo ? 60 : 84, fontWeight: 800, lineHeight: 1.02 }}>{e?.title ?? "Event"}</div>
            <div style={{ display: "flex", fontSize: 30, marginTop: 20, opacity: 0.9 }}>{e ? eventDateLine(e.days) : ""}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 26 }}>
            <div style={{ display: "flex", background: "white", color: "#111", padding: "12px 24px", borderRadius: 999, fontWeight: 700 }}>Register free</div>
            <div style={{ display: "flex", opacity: 0.75 }}>Powered by Traqi</div>
          </div>
        </div>
      </div>
    ),
    { ...OG_SIZE, headers: { "cache-control": code ? "public, max-age=60" : "public, max-age=300" } },
  );
}
