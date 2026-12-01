/** Phone numbers with their country code. The database does the same for every registration (intl_phone, phone_key). */
import { COUNTRIES } from "./templates";

export const PHONE_EXAMPLE = "+234 803 123 4567";
export const PHONE_HINT = "include country code";

const LENGTH: Record<string, number> = { Nigeria: 10, "United Kingdom": 10, "United States": 10, Canada: 10 };

/** 0803 123 4567 in a Nigerian church becomes +2348031234567. A number that already has a code keeps it. */
export function intlPhone(p: string | undefined, country = "Nigeria"): string {
  const t = (p ?? "").trim(), d = t.replace(/\D/g, "");
  const dial = COUNTRIES.find((c) => c.name === country)?.dial;
  const n = LENGTH[country] ?? 9;
  if (!d) return t;
  if (t.startsWith("+")) return dial && dial !== "1" && d.startsWith(`${dial}0`) ? `+${dial}${d.slice(dial.length + 1)}` : `+${d}`;
  if (d.startsWith("00")) return `+${d.slice(2)}`;
  if (!dial) return t;
  if (d.startsWith(dial) && d.length === dial.length + n) return `+${d}`;
  if (d.startsWith("0") && d.length === n + 1 && dial !== "1") return `+${dial}${d.slice(1)}`;
  if (d.length === n && !d.startsWith("0")) return `+${dial}${d}`;
  return t;
}
/** What numbers are compared by: the last 10 digits, once both have their country code. */
export const phoneKey = (p: string | undefined, country = "Nigeria") => intlPhone(p, country).replace(/\D/g, "").slice(-10);
