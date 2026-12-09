import { ImageResponse } from "next/og";
import { artSvg } from "@/lib/email/art";

/**
 * Round 16: the pictures inside message emails (header panel, footer pattern, social and contact icons), as PNG in
 * the church's colours. Public, because email apps fetch them without signing in; the link carries only two colours.
 */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const q = new URL(req.url).searchParams;
  const col = (v: string | null) => (v && /^[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);
  const art = artSvg(kind.replace(/\.png$/, ""), col(q.get("c")), col(q.get("a")));
  if (!art) return new Response("Not found", { status: 404 });
  const w = art.w * 2, h = art.h * 2;
  const src = `data:image/svg+xml;base64,${Buffer.from(art.svg).toString("base64")}`;
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    <div style={{ display: "flex", width: w, height: h }}><img src={src} width={w} height={h} alt="" /></div>,
    { width: w, height: h, headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
  );
}
