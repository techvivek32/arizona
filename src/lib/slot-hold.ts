/**
 * Keeping a picked time for the patient while they fill in the booking form
 * (browser side; the rules are in repo.ts → holdSlot).
 *
 * The browser makes up a random id and holds one time under it. The id says
 * nothing about the patient and lives only while a time is held: it sits with
 * the kept form (booking-draft.ts), so a page reload still owns the hold, and
 * goes when the form is closed or the visit is booked.
 */
import { loadDraft, saveDraft } from "@/lib/booking-draft";

/** How long one hold lasts. Asking for the email code starts it again. */
export const HOLD_MINUTES = 10;
/** Sent with availability requests, so a patient still sees the time they hold. */
export const HOLD_HEADER = "x-booking-hold";

export const isHoldId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f\d]{32}$/.test(value);

/** Also in memory: some in-app browsers refuse storage. */
let current: string | null = null;

/** This browser's hold id, if it is holding a time. */
export function holdId(): string | null {
  if (current) return current;
  const kept = loadDraft()?.holdId;
  current = isHoldId(kept) ? kept : null;
  return current;
}

function newHoldId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Holds a time (or starts its 10 minutes again) and lets go of any other.
 * "unknown" — no answer, or too many tries from this network — never stops a
 * patient: they carry on without a hold, as everyone did before.
 */
export async function keepHold(
  slotId: string,
): Promise<{ state: "held"; until: number } | { state: "taken" | "unknown" }> {
  const hold = holdId() ?? newHoldId();
  current = hold;
  saveDraft({ holdId: hold });
  try {
    const response = await fetch("/api/slot-holds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slotId, hold }),
    });
    if (response.status === 409) return { state: "taken" };
    if (!response.ok) return { state: "unknown" };
    const data = (await response.json()) as { seconds: number };
    // Counted from this device's own clock, which may be wrong.
    return { state: "held", until: Date.now() + data.seconds * 1000 };
  } catch {
    return { state: "unknown" };
  }
}

/** The form was closed: the time opens for everyone again. */
export function letGo(): void {
  const hold = holdId();
  if (!hold) return;
  forgetHold();
  saveDraft({ holdId: undefined });
  void fetch("/api/slot-holds", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hold }),
    keepalive: true,
  }).catch(() => undefined);
}

/** Booked: the server has already swapped the hold for the visit. */
export function forgetHold(): void {
  current = null;
}
