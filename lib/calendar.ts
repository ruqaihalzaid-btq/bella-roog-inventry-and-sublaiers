/** An exhibition. Days are written "2027-01-06", with no clock time, so they never shift between countries. */
export type Show = { id: string; name: string; starts: string; ends: string; place: string; booth: string; staff: string; notes: string };
export type Task = { id: string; showId: string; text: string; done: boolean; by: string };
export type ShowFields = Omit<Show, "id">;

const DAY = 86_400_000;
const two = (n: number) => String(n).padStart(2, "0");
/** Today on this phone. */
export const dayOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const dayNumber = (day: string) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d) / DAY; };
const say = (day: string, lang: "en" | "ar", o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn-ca-gregory" : "en-GB", { ...o, timeZone: "UTC" }).format(dayNumber(day) * DAY);
export const sayDay = (day: string, lang: "en" | "ar") => say(day, lang, { day: "numeric", month: "long" });
export const sayMonth = (day: string, lang: "en" | "ar") => say(day, lang, { month: "long", year: "numeric" });
export const weekLetters = (lang: "en" | "ar") => ["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"].map((d) => say(d, lang, { weekday: lang === "ar" ? "short" : "narrow" }));
export const daysAway = (day: string, today: string, lang: "en" | "ar") =>
  new Intl.RelativeTimeFormat(lang === "ar" ? "ar-u-nu-latn" : "en", { numeric: "auto" }).format(dayNumber(day) - dayNumber(today), "day");
/** The first day of the month that is n months after this day's. */
export const monthAfter = (day: string, n: number) => { const [y, m] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10); };
/** The month's days in weeks that start on Sunday; "" is an empty place. */
export function monthDays(first: string): string[] {
  const start = dayNumber(first);
  const count = dayNumber(monthAfter(first, 1)) - start;
  const blank = new Date(start * DAY).getUTCDay();
  return [...Array(blank).fill(""), ...Array.from({ length: count }, (_, i) => new Date((start + i) * DAY).toISOString().slice(0, 10))];
}
/** Pairs of exhibitions that are on at the same time. */
export const overlaps = (shows: Show[]) =>
  shows.flatMap((a, i) => shows.slice(i + 1).filter((b) => b.starts <= a.ends && a.starts <= b.ends).map((b) => [a, b] as const));
/** Exhibitions to remind everyone about: they start today or within `days` days. */
export const startingSoon = (shows: Show[], today: string, days = 2) =>
  shows.filter((x) => x.starts >= today && dayNumber(x.starts) - dayNumber(today) <= days).sort((a, b) => a.starts.localeCompare(b.starts));
export function checkShow(x: ShowFields): string {
  if (!x.name.trim()) return "Enter the exhibition name";
  if (!x.starts || !x.ends) return "Choose the first and last day";
  if (x.ends < x.starts) return "The last day is before the first day";
  return "";
}
