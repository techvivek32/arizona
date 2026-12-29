/**
 * How far visitors from our Facebook / Instagram ads get on /book, counted in
 * our own database (Admin → Meta ads). Totals only: each step adds 1 to that
 * day's number for the ad. No name, IP address, cookie value or anything else
 * about the person is stored or sent to Meta. Shared by the browser helper,
 * the API route and the admin page.
 */
export const AD_STEPS = ["visit", "stay", "call", "time", "form", "code"] as const;
/** "stay": had the page in front of them this long. Fewer means a mis-tap, or no real person. */
export const STAY_SECONDS = 10;
export type AdStep = (typeof AD_STEPS)[number];

export const isAdStep = (value: unknown): value is AdStep =>
  typeof value === "string" && (AD_STEPS as readonly string[]).includes(value);

/** One day's totals for one ad. */
export type AdVisitRow = { day: string; campaign: string; ad: string } & Record<AdStep, number>;

const KEY = "awsp_ad_steps";
/** Only visitors from a Meta ad are counted; AdVisit switches this on. */
let counting = false;

/** Marks a step as counted for today; false when it already was (a reload, a second try). */
export function firstToday(
  step: AdStep,
  day: string,
  store: Pick<Storage, "getItem" | "setItem"> | null,
): boolean {
  if (!store) return true;
  try {
    const kept = JSON.parse(store.getItem(KEY) ?? "null") as { day?: string; steps?: string[] } | null;
    const steps = kept?.day === day && Array.isArray(kept.steps) ? kept.steps : [];
    if (steps.includes(step)) return false;
    store.setItem(KEY, JSON.stringify({ day, steps: [...steps, step] }));
  } catch {
    // Storage refused: count it anyway.
  }
  return true;
}

/** Browser only. Counts a step once per browser per day; never throws. */
export function countAdStep(step: AdStep): void {
  if (typeof window === "undefined") return;
  if (step === "visit") counting = true;
  if (!counting) return;
  let store: Storage | null = null;
  try {
    store = window.localStorage;
  } catch {
    // Some in-app browsers refuse storage.
  }
  const day = new Date(Date.now() - 7 * 3_600_000).toISOString().slice(0, 10);
  if (!firstToday(step, day, store)) return;
  void fetch("/api/ad-visits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ step }),
    keepalive: true,
  }).catch(() => undefined);
}
