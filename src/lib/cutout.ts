/* Cut a person (or a couple, or a family) out of their photo, in the browser, so a card can stand them in
   front of its lettering like a designer would. Uses MediaPipe selfie segmentation (Apache-2.0), served from
   our own /mediapipe/selfie; nothing leaves the phone. Results are cached for the session. */
"use client";

import { useEffect, useState } from "react";

type Results = { segmentationMask: CanvasImageSource; image: CanvasImageSource };
type Segmenter = { onResults: (f: (r: Results) => void) => void; send: (x: { image: CanvasImageSource }) => Promise<void>; initialize: () => Promise<void>; setOptions: (o: object) => void };

let seg: Promise<Segmenter> | null = null;
function segmenter(): Promise<Segmenter> {
  if (!seg) seg = new Promise<Segmenter>((ok, fail) => {
    const w = window as unknown as { SelfieSegmentation?: new (o: object) => Segmenter };
    const make = () => {
      const s = new w.SelfieSegmentation!({ locateFile: (f: string) => `/mediapipe/selfie/${f}` });
      s.setOptions({ modelSelection: 0, selfieMode: false });
      s.initialize().then(() => ok(s), fail);
    };
    if (w.SelfieSegmentation) return make();
    const tag = document.createElement("script");
    tag.src = "/mediapipe/selfie/selfie_segmentation.js";
    tag.onload = make;
    tag.onerror = () => fail(new Error("Couldn't load the photo cutter"));
    document.head.appendChild(tag);
  }).catch((e) => { seg = null; throw e; });
  return seg;
}

let queue: Promise<unknown> = Promise.resolve();
const cache = new Map<string, Promise<string | null>>();

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error("Couldn't open the photo"));
    i.src = src;
  });
}

/** The photo with the background made transparent, as a PNG data URL, at the photo's own size (up to 1200px). */
export function cutOut(src: string): Promise<string | null> {
  const hit = cache.get(src);
  if (hit) return hit;
  const job = (queue = queue.then(async () => {
    try {
      const img = await loadImage(src);
      const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
      const W = Math.round(img.naturalWidth * k), H = Math.round(img.naturalHeight * k);
      const s = await segmenter();
      const mask = await new Promise<CanvasImageSource>((ok) => { s.onResults((r) => ok(r.segmentationMask)); void s.send({ image: img }); });
      // Smooth the low-resolution mask, then firm up its edge so hair and shoulders read cleanly
      const m = document.createElement("canvas"); m.width = W; m.height = H;
      const mc = m.getContext("2d", { willReadFrequently: true })!;
      mc.filter = `blur(${Math.max(1.5, W / 500)}px)`;
      mc.drawImage(mask, 0, 0, W, H);
      const px = mc.getImageData(0, 0, W, H);
      let kept = 0;
      for (let i = 3; i < px.data.length; i += 4) {
        const a = px.data[i] / 255, t = Math.min(1, Math.max(0, (a - 0.32) / 0.4));
        const v = t * t * (3 - 2 * t);
        px.data[i] = v * 255;
        if (v > 0.5) kept++;
      }
      // Nobody found (or the whole frame): keep the plain photo
      const share = kept / (W * H);
      if (share < 0.04 || share > 0.96) return null;
      mc.putImageData(px, 0, 0);
      const out = document.createElement("canvas"); out.width = W; out.height = H;
      const oc = out.getContext("2d")!;
      oc.drawImage(m, 0, 0);
      oc.globalCompositeOperation = "source-in";
      oc.drawImage(img, 0, 0, W, H);
      return out.toDataURL("image/png");
    } catch {
      return null;
    }
  })) as Promise<string | null>;
  cache.set(src, job);
  return job;
}

/** The cut-out for a photo, once it's ready; undefined while working or when it can't be cut out. */
export function useCutout(src?: string, off?: boolean) {
  const [url, setUrl] = useState<{ src: string; out: string | null }>();
  useEffect(() => {
    if (!src || off) return;
    let live = true;
    void cutOut(src).then((out) => { if (live) setUrl({ src, out }); });
    return () => { live = false; };
  }, [src, off]);
  return !off && url && url.src === src ? url.out ?? undefined : undefined;
}
