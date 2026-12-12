import QRCode from "qrcode";

/** Round 17: a ticket's QR code as a PNG, for emails (email apps can't draw it themselves). Carries only the ticket code. */
export async function GET(req: Request) {
  const v = (new URL(req.url).searchParams.get("v") ?? "").slice(0, 64);
  if (!/^[\w-]{3,64}$/.test(v)) return new Response("Not found", { status: 404 });
  const png = await QRCode.toBuffer(v, { width: 336, margin: 1, errorCorrectionLevel: "M" });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable" } });
}
