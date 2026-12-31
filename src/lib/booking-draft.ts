/**
 * The booking form, kept on the patient's own device while they book.
 *
 * Facebook's and Instagram's built-in browsers often reload the page when the
 * patient switches to their email app for the 6-digit code, and the form came
 * back empty — most people then gave up. So what they type is kept in this
 * browser's localStorage for a short while and put back when /book reopens:
 * the time they picked, the visit details, "about you" and the ID photo.
 *
 * It never leaves the device, expires after DRAFT_MINUTES, and is wiped as
 * soon as the booking goes through or the patient taps "Start over".
 */

import type { PatientType } from "@/lib/availability";
import type { InsuranceChoice } from "@/lib/practice";

const KEY = "awsp_booking_draft";
const PHOTO_KEY = "awsp_booking_draft_photo";
/** How long a half-filled form is kept. */
export const DRAFT_MINUTES = 120;
const DRAFT_MS = DRAFT_MINUTES * 60_000;
/** An emailed code is good for 10 minutes (src/lib/otp.ts): reopen on the code box only within that. */
const CODE_MS = 10 * 60_000;
/** Bigger photos (rare once shrunk) aren't kept: localStorage holds about 5 MB in all. */
const MAX_PHOTO_CHARS = 3_000_000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type DraftPicked = {
  iso: string;
  slotId: string;
  time: string;
  providerId: string | null;
  officeId: string | null;
};

export type DraftForm = {
  email: string;
  firstName: string;
  lastName: string;
  dob: string;
  phone: string;
  phoneCountry: string;
  street: string;
  unit: string;
  city: string;
  state: string;
  zip: string;
  sex: string;
  genderIdentity: string;
  pronouns: string;
};

export type BookingDraft = {
  savedAt: number;
  picked?: DraftPicked;
  step?: "visit" | "about";
  reason?: string;
  reasonNote?: string;
  insurance?: InsuranceChoice | null;
  insuranceChosen?: boolean;
  patientType?: PatientType;
  form?: DraftForm;
  /** When a code was emailed to form.email — reopen on the code box while it's still good. */
  codeSentAt?: number | null;
  /** The random id this browser holds its time under (src/lib/slot-hold.ts). */
  holdId?: string;
};

function browserStore(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Some in-app browsers and private modes refuse storage outright.
    return null;
  }
}

const isText = (value: unknown): value is string => typeof value === "string";

function validPicked(value: unknown): value is DraftPicked {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return (
    isText(p.iso) &&
    /^\d{4}-\d{2}-\d{2}$/.test(p.iso) &&
    isText(p.slotId) &&
    isText(p.time) &&
    (p.providerId === null || isText(p.providerId)) &&
    (p.officeId === null || isText(p.officeId))
  );
}

/** The kept form, or null when there is none, it is too old, or it can't be read. */
export function loadDraft(now = Date.now(), store: Store | null = browserStore()): BookingDraft | null {
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as BookingDraft;
    if (typeof draft?.savedAt !== "number" || now - draft.savedAt > DRAFT_MS || draft.savedAt > now + 60_000) {
      clearDraft(store);
      return null;
    }
    if (draft.picked !== undefined && !validPicked(draft.picked)) delete draft.picked;
    if (draft.form && typeof draft.form !== "object") delete draft.form;
    return draft;
  } catch {
    clearDraft(store);
    return null;
  }
}

/** Adds to what is kept (a field left out stays as it was) and restarts the clock. */
export function saveDraft(
  patch: Omit<Partial<BookingDraft>, "savedAt">,
  now = Date.now(),
  store: Store | null = browserStore(),
): void {
  if (!store) return;
  try {
    const next: BookingDraft = { ...(loadDraft(now, store) ?? {}), ...patch, savedAt: now };
    store.setItem(KEY, JSON.stringify(next));
  } catch {
    // Full or refused: booking still works, the form just isn't kept.
  }
}

export function clearDraft(store: Store | null = browserStore()): void {
  if (!store) return;
  try {
    store.removeItem(KEY);
    store.removeItem(PHOTO_KEY);
  } catch {
    // Nothing to do.
  }
}

/** True while the code emailed for this draft is still good. */
export function codeStillGood(draft: BookingDraft | null, now = Date.now()): boolean {
  return Boolean(draft?.codeSentAt && now - draft.codeSentAt < CODE_MS);
}

/** Keeps the (already shrunk) ID photo with the draft, or forgets it when null. */
export async function saveDraftPhoto(file: File | null, store: Store | null = browserStore()): Promise<void> {
  if (!store) return;
  try {
    if (!file) {
      store.removeItem(PHOTO_KEY);
      return;
    }
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    if (data.length > MAX_PHOTO_CHARS) {
      store.removeItem(PHOTO_KEY);
      return;
    }
    store.setItem(PHOTO_KEY, JSON.stringify({ savedAt: Date.now(), name: file.name, type: file.type, data }));
  } catch {
    try {
      store.removeItem(PHOTO_KEY);
    } catch {
      // Nothing to do.
    }
  }
}

/** The kept ID photo as a File again, or null. */
export function loadDraftPhoto(now = Date.now(), store: Store | null = browserStore()): File | null {
  if (!store) return null;
  try {
    const raw = store.getItem(PHOTO_KEY);
    if (!raw) return null;
    const kept = JSON.parse(raw) as { savedAt: number; name: string; type: string; data: string };
    if (typeof kept?.savedAt !== "number" || now - kept.savedAt > DRAFT_MS) {
      store.removeItem(PHOTO_KEY);
      return null;
    }
    // Decoded by hand: fetch() of a data: URL is blocked by our CSP (connect-src).
    const base64 = kept.data.slice(kept.data.indexOf(",") + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], kept.name || "id-photo.jpg", { type: kept.type || "image/jpeg" });
  } catch {
    return null;
  }
}
