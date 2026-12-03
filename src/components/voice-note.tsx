"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, RotateCcw, Square, Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button, cx, toast } from "./ui";
import { VOICE_LIMIT } from "@/lib/testimonies";

/** Mono voice at about 24 kbps: roughly 180 KB a minute, so 3 minutes stays around half a megabyte. */
const BITS = 24000;
const MAX_UPLOAD = 2 * 1024 * 1024;
const pickType = () => {
  if (typeof MediaRecorder === "undefined") return "";
  return ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/aac", "audio/webm"].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
};
const extOf = (type: string) => (type.includes("ogg") ? "ogg" : type.includes("mp4") || type.includes("aac") || type.includes("m4a") ? "m4a" : type.includes("mpeg") ? "mp3" : "webm");
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Record straight on Traqi (tap, pause, listen back, record again), up to 3 minutes. If the browser blocks the microphone, upload a small voice note instead. */
export function VoiceRecorder({ value, seconds, onChange }: { value?: string; seconds?: number; onChange: (path: string | undefined, seconds?: number) => void }) {
  const { uploadVoice } = useStore();
  const [state, setState] = useState<"idle" | "rec" | "paused" | "done" | "saving">(value ? "done" : "idle");
  const [t, setT] = useState(seconds ?? 0);
  const [level, setLevel] = useState(0);
  const [url, setUrl] = useState<string>();
  const [blocked, setBlocked] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const raf = useRef<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  useEffect(() => () => stopAll(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function stopAll() {
    if (timer.current) window.clearInterval(timer.current);
    if (raf.current) cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((x) => x.stop());
  }
  async function start() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
      stream.current = s;
      const type = pickType();
      const r = new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: BITS });
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => void finish(new Blob(chunks.current, { type: r.mimeType || type || "audio/webm" }));
      r.start(1000);
      rec.current = r;
      setT(0); setState("rec");
      timer.current = window.setInterval(() => setT((x) => {
        if (rec.current?.state !== "recording") return x;
        if (x + 1 >= VOICE_LIMIT) { rec.current.stop(); stopAll(); }
        if (x + 1 === VOICE_LIMIT - 30) toast("30 seconds left");
        return x + 1;
      }), 1000);
      // A live level so they know it's hearing them
      const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 256;
      ctx.createMediaStreamSource(s).connect(an);
      const data = new Uint8Array(an.frequencyBinCount);
      const tick = () => { an.getByteFrequencyData(data); setLevel(Math.min(1, data.reduce((a, b) => a + b, 0) / data.length / 90)); raf.current = requestAnimationFrame(tick); };
      tick();
    } catch { setBlocked(true); toast("The microphone isn't available here. Open Traqi in Chrome or Safari, or upload a voice note."); }
  }
  async function finish(blob: Blob) {
    if (blob.size > MAX_UPLOAD) { toast("That's over 2 MB. Please record a shorter one."); setState("idle"); return; }
    setUrl(URL.createObjectURL(blob));
    setState("saving");
    try { const path = await uploadVoice(blob, extOf(blob.type)); onChange(path, t); setState("done"); }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn't keep the voice note"); setState("idle"); }
  }
  async function pick(f: File) {
    if (!f.type.startsWith("audio/") && !/\.(opus|ogg|m4a|mp3|aac|webm|wav)$/i.test(f.name)) return toast("Choose an audio file");
    if (f.size > MAX_UPLOAD) return toast("Voice notes up to 2 MB, please (WhatsApp voice notes are usually well under)");
    const secs = await new Promise<number>((res) => { const a = new Audio(URL.createObjectURL(f)); a.onloadedmetadata = () => res(Math.round(a.duration || 0)); a.onerror = () => res(0); });
    if (secs > VOICE_LIMIT + 5) return toast("Voice notes are up to 3 minutes");
    setUrl(URL.createObjectURL(f)); setState("saving");
    try { const path = await uploadVoice(f, extOf(f.type || f.name)); setT(secs); onChange(path, secs); setState("done"); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't keep the voice note"); setState("idle"); }
  }
  return (
    <div className="rounded-2xl bg-page p-3 ring-1 ring-line">
      {state === "idle" && (
        <div className="flex flex-wrap items-center gap-2">
          {supported && !blocked && <Button variant="primary" onClick={() => void start()}><Mic size={16} /> Record a voice note</Button>}
          <Button onClick={() => file.current?.click()}><Upload size={15} /> Upload one (e.g. from WhatsApp)</Button>
          <span className="text-[12.5px] text-muted">Up to 3 minutes · optional</span>
        </div>
      )}
      {(state === "rec" || state === "paused") && (
        <div className="flex items-center gap-3">
          <span className={cx("size-3 rounded-full", state === "rec" ? "animate-pulse bg-alert" : "bg-muted")} />
          <span className="num w-12 text-[15px] font-semibold">{mmss(t)}</span>
          <div className="flex h-8 flex-1 items-center gap-0.5" aria-hidden>{Array.from({ length: 24 }, (_, i) => <span key={i} className="w-1 rounded-full bg-brand transition-all" style={{ height: `${Math.max(8, Math.min(100, level * 100 * (0.5 + Math.abs(Math.sin(i + t)))))}%` }} />)}</div>
          {state === "rec" ? <Button onClick={() => { rec.current?.pause(); setState("paused"); }} aria-label="Pause"><Pause size={15} /></Button> : <Button onClick={() => { rec.current?.resume(); setState("rec"); }} aria-label="Resume"><Play size={15} /></Button>}
          <Button variant="primary" onClick={() => { rec.current?.stop(); stopAll(); }}><Square size={14} /> Done</Button>
        </div>
      )}
      {state === "saving" && <p className="text-[13.5px] text-muted">Keeping your voice note…</p>}
      {state === "done" && (
        <div className="flex flex-wrap items-center gap-2">
          {url ? <audio src={url} controls className="h-10 max-w-full flex-1" /> : value ? <VoicePlayer path={value} /> : null}
          <span className="text-[12.5px] text-muted">{mmss(t || seconds || 0)}</span>
          <Button onClick={() => { onChange(undefined); setUrl(undefined); setState("idle"); }}><RotateCcw size={14} /> Record again</Button>
        </div>
      )}
      <input ref={file} type="file" accept="audio/*,.opus,.ogg,.m4a" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
    </div>
  );
}

/** Plays a stored voice note through a short-lived private link. */
export function VoicePlayer({ path }: { path: string }) {
  const { voiceUrl } = useStore();
  const [src, setSrc] = useState<string>();
  useEffect(() => { let on = true; voiceUrl(path).then((u) => { if (on) setSrc(u); }).catch(() => {}); return () => { on = false; }; }, [path, voiceUrl]);
  return src ? <audio src={src} controls className="h-10 max-w-full" /> : <span className="text-[13px] text-muted">Loading voice note…</span>;
}
