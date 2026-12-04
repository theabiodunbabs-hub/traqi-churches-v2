import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** The Supabase address and publishable key are set, so real accounts can be used. */
export const CONFIGURED = !!(url && key);

/** On your laptop only: "1" in this key means "use the test data" even though real accounts are set up. */
export const LOCAL_DEMO_KEY = "traqi-local-demo";
export const isLocalhost = () => typeof window !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
const localDemo = () => { try { return isLocalhost() && localStorage.getItem(LOCAL_DEMO_KEY) === "1"; } catch { return false; } };
/** Localhost: switch between real accounts (the default, exactly like the live site) and the test data, then reload. */
export function switchLocalData(which: "live" | "demo") {
  try { if (which === "demo") localStorage.setItem(LOCAL_DEMO_KEY, "1"); else localStorage.removeItem(LOCAL_DEMO_KEY); } catch {}
  window.location.assign("/login");
}

/**
 * Live mode when the Supabase address and publishable key are set; demo mode
 * (data in this browser only) when they're not, as in the shareable preview,
 * or when someone on localhost chose the test data.
 */
export const supabase: SupabaseClient | null =
  CONFIGURED && !localDemo() ? createClient(url!, key!, { auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true, autoRefreshToken: true } }) : null;

export const LIVE = !!supabase;

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
