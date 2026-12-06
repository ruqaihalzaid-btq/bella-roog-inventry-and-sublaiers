// Sign-in uses a mobile number and a password. Supabase signs people in by email,
// so each number is turned into a login ID that looks like an email. No email is
// ever sent to it (email confirmation is turned off in Supabase).
export const LOGIN_DOMAIN = "ruqaihalzaid-btq.github.io";

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Digits only, with country code. Kuwait (965) is assumed for 8-digit numbers. "" if not valid. */
export function normalPhone(input: string): string {
  let d = input
    .replace(/[٠-٩]/g, (c) => String(ARABIC_DIGITS.indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String(PERSIAN_DIGITS.indexOf(c)))
    .replace(/[\s\-().]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  if (!/^\d+$/.test(d)) return "";
  if (d.length === 8) d = "965" + d;
  return d.length >= 10 && d.length <= 15 ? d : "";
}

export const phoneLogin = (digits: string) => `${digits}@${LOGIN_DOMAIN}`;

/** "+965 5123 4567" for Kuwait numbers, "+<digits>" otherwise. */
export function showPhone(digits: string): string {
  if (!digits) return "";
  if (digits.startsWith("965") && digits.length === 11) return `+965 ${digits.slice(3, 7)} ${digits.slice(7)}`;
  return `+${digits}`;
}

/** Phone digits from a login ID made by phoneLogin, or "" for a real email. */
export const phoneFromLogin = (login: string) =>
  login.endsWith("@" + LOGIN_DOMAIN) ? login.slice(0, -LOGIN_DOMAIN.length - 1) : "";
