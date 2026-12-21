import type { Address } from "./models";

/**
 * Reading what the booking form and the patient's "Edit details" form send.
 * Shared by POST /api/bookings and PUT /api/my/bookings/[id] so both check
 * the same things.
 */

export function str(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** The home address from the form, or null when a required part is missing. */
export function cleanAddress(value: unknown): Address | null {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const street = str(raw.street, 120);
  const unit = str(raw.unit, 40);
  const city = str(raw.city, 60);
  const state = str(raw.state, 30);
  const zip = str(raw.zip, 12);
  // US ZIPs ("85031", "85031-1234"), loose enough for a postal code from abroad.
  if (!street || !city || !state || !/^[A-Za-z0-9][A-Za-z0-9 -]{2,9}$/.test(zip)) return null;
  return { street, ...(unit ? { unit } : {}), city, state, zip };
}

/**
 * The forms send multipart: the details as JSON in "data" and the photo ID in
 * "idPhoto". Plain JSON is still read (then without a photo).
 */
export async function readBookingBody(
  request: Request,
): Promise<{ body: Record<string, unknown>; idPhoto: File | null } | null> {
  try {
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await request.formData();
      const body: unknown = JSON.parse(String(form.get("data") ?? ""));
      if (!body || typeof body !== "object") return null;
      const file = form.get("idPhoto");
      return { body: body as Record<string, unknown>, idPhoto: file instanceof File && file.size > 0 ? file : null };
    }
    const body: unknown = await request.json();
    return body && typeof body === "object" ? { body: body as Record<string, unknown>, idPhoto: null } : null;
  } catch {
    return null;
  }
}
