import { safeError } from "@/lib/log";
import { isEmailAddress } from "@/lib/email-address";
import { crossSiteBlocked } from "@/lib/csrf";
import { cleanPhone } from "@/lib/phone";
import { BOOKING_SEX, cleanInsurance, REASON_NOTE_MAX } from "@/lib/practice";
import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/auth";
import { manageToken } from "@/lib/booking-links";
import { isLang } from "@/lib/i18n";
import { getBookableProviders } from "@/lib/providers";
import { patientView } from "@/lib/models";
import { fromPrivatePage, sendServerEvent } from "@/lib/meta";
import { isEmailVerified } from "@/lib/otp";
import { sendCancellation, sendConfirmation } from "@/lib/appointment-emails";
import { clientIp, limited } from "@/lib/rate-limit";
import { adSourceFromCookies } from "@/lib/ad-source";
import { BadPhotoError, checkPhoto, copyPhoto, savePhoto } from "@/lib/intake-files";
import type { Address } from "@/lib/models";
import { MAX_REQUEST_BYTES } from "@/lib/upload-limits";
import {
  BookingInPastError,
  cancelBookingById,
  countUpcomingBookings,
  getBookingByToken,
  hasStarted,
  createBooking,
  getSlotProvider,
  markConfirmationSent,
  providersForReason,
  setBookingIdPhoto,
  SlotUnavailableError,
  userIdByEmail,
} from "@/lib/repo";

export const dynamic = "force-dynamic";

/** Upcoming confirmed visits one email address may hold at a time. */
const MAX_UPCOMING = 4;

function str(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** The home address from the form, or null when a required part is missing. */
function cleanAddress(value: unknown): Address | null {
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
 * The booking form sends multipart: the details as JSON in "data" and the
 * photo ID in "idPhoto". Plain JSON is still read (then without a photo).
 */
async function readBody(request: Request): Promise<{ body: Record<string, unknown>; idPhoto: File | null } | null> {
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

export async function POST(request: Request) {
  const csrf = crossSiteBlocked(request);
  if (csrf) return csrf;
  // A photo already shrunk in the browser fits well under this.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "That photo is too large. Please try another.", field: "idPhoto" }, { status: 413 });
  }
  const read = await readBody(request);
  if (!read) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { body, idPhoto } = read;

  const slotId = str(body.slotId, 40);
  const patient = (body.patient ?? {}) as Record<string, unknown>;
  const email = str(patient.email, 120);
  const firstName = str(patient.firstName, 60);
  const lastName = str(patient.lastName, 60);
  const dob = str(patient.dob, 20);
  const sex = str(patient.sex, 20);
  const phone = cleanPhone(patient.phone, patient.phoneCountry);

  if (!/^[a-f\d]{24}$/i.test(slotId)) {
    return NextResponse.json({ error: "Pick an appointment time" }, { status: 400 });
  }
  if (!isEmailAddress(email.toLowerCase()) || !firstName || !lastName || !dob || !sex) {
    return NextResponse.json({ error: "Please fill in every required field" }, { status: 400 });
  }
  if (sex !== BOOKING_SEX) {
    return NextResponse.json({ error: "Please fill in every required field" }, { status: 400 });
  }
  if (!phone) {
    return NextResponse.json({ error: "Enter a mobile phone number we can text or call — check the country and the number", field: "phone" }, { status: 400 });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return NextResponse.json({ error: "Enter your date of birth" }, { status: 400 });
  }

  const address = cleanAddress(patient.address);
  if (!address) {
    return NextResponse.json(
      { error: "Enter your home address — street, city, state and ZIP code", field: "address" },
      { status: 400 },
    );
  }

  const reason = str(body.reason, 120) || "OB-GYN Consultation";
  // Optional free text under the reason. Stored for staff only — never sent
  // to Meta, Google or in emails.
  const reasonNote = str(body.reasonNote, REASON_NOTE_MAX);

  const blocked = await limited([
    { key: `booking:ip:${clientIp(request)}`, limit: 20, windowSeconds: 3600 },
  ]);
  if (blocked) return blocked;

  // Who is booking: a signed-in patient, or a guest who has just proved the
  // email with a 6-digit code (POST /api/auth/otp with purpose "booking").
  // Either way nobody can book in someone else's name without their inbox.
  const session = await getUserSession();
  // A signed-in patient books as themselves: the confirmation (and its
  // manage link) only ever goes to the account's own, verified address.
  const normalisedEmail = session ? session.email.toLowerCase() : email.toLowerCase();
  if (!session && !(await isEmailVerified(normalisedEmail))) {
    return NextResponse.json(
      { error: "Confirm your email with the code we sent first", needsVerification: true },
      { status: 401 },
    );
  }

  // Rescheduling: the signed link of the visit being moved. It is checked
  // before anything is booked, and moved in the same request — the client no
  // longer books and cancels in two steps that could half-succeed.
  const rescheduleToken = str(body.reschedule, 120);
  let moving: Awaited<ReturnType<typeof getBookingByToken>> = null;
  if (rescheduleToken) {
    moving = await getBookingByToken(rescheduleToken).catch(() => null);
    if (!moving || moving.status !== "confirmed" || hasStarted(moving)) {
      return NextResponse.json(
        { error: "The appointment you were moving can't be changed any more. Please call the office." },
        { status: 410 },
      );
    }
  }

  // A photo ID is required — checked now, saved once the booking exists. A
  // moved visit may keep the one uploaded with the booking it replaces.
  if (idPhoto) {
    try {
      await checkPhoto(idPhoto);
    } catch (error) {
      if (error instanceof BadPhotoError) {
        return NextResponse.json({ error: error.message, field: "idPhoto" }, { status: 400 });
      }
      throw error;
    }
  } else if (!moving?.idPhotoId) {
    return NextResponse.json({ error: "Add a photo of your ID", field: "idPhoto" }, { status: 400 });
  }

  // One person can't empty the calendar: a few upcoming visits per address.
  // The visit being moved doesn't count — it is about to be cancelled.
  const upcoming = (await countUpcomingBookings(normalisedEmail)) - (moving?.patient.email === normalisedEmail ? 1 : 0);
  if (upcoming >= MAX_UPCOMING) {
    return NextResponse.json(
      {
        error: `You already have ${MAX_UPCOMING} upcoming appointments. Please call the office to book more.`,
        code: "too-many-upcoming",
      },
      { status: 429 },
    );
  }

  // The provider on this slot must see patients for this visit reason.
  const allowed = await providersForReason(reason);
  const slotProvider = await getSlotProvider(slotId);
  // A provider hidden from the site, or with online booking off (Admin →
  // Doctors), can't be booked online. Staff can still book them.
  if (slotProvider && !getBookableProviders().some((provider) => provider.id === slotProvider)) {
    return NextResponse.json(
      { error: "That provider isn't taking online bookings right now. Pick another time." },
      { status: 409 },
    );
  }
  if (allowed) {
    const provider = slotProvider;
    if (provider && !allowed.includes(provider)) {
      return NextResponse.json(
        { error: "That provider doesn't see patients for this visit reason. Pick another time." },
        { status: 409 },
      );
    }
  }

  try {
    const booking = await createBooking({
      slotId,
      userId: session?.id ?? (await userIdByEmail(normalisedEmail)),
      lang: isLang(body.lang) ? body.lang : "en",
      via: session ? "account" : "guest",
      // Which ad brought them (our own count of bookings per campaign); a
      // moved appointment keeps the one it was first booked from.
      source: moving ? (moving.source ?? null) : adSourceFromCookies(request.headers.get("cookie")),
      reason,
      ...(reasonNote ? { reasonNote } : {}),
      patientType: body.patientType === "new" ? "new" : "existing",
      insurance: cleanInsurance(body.insurance),
      patient: {
        email: normalisedEmail,
        firstName,
        lastName,
        dob,
        sex,
        phone,
        address,
        genderIdentity: str(patient.genderIdentity, 60) || undefined,
        pronouns: str(patient.pronouns, 40) || undefined,
      },
    });

    // The ID photo is filed under the new booking (or copied from the one
    // being moved). If storing it fails the booking still stands — staff see
    // "Not uploaded" and can ask at the front desk.
    try {
      const photoId = idPhoto
        ? await savePhoto(idPhoto, booking.id, "booking-id-photo")
        : await copyPhoto(moving?.idPhotoId, booking.id, "booking-id-photo");
      if (photoId) await setBookingIdPhoto(booking.id, photoId);
    } catch (error) {
      console.error("booking ID photo not saved", booking.id, safeError(error));
    }

    // Server-side truth: this is the only place a booking is provably real.
    // Deliberately sent with no reason, service, patient detail or user id —
    // just "a booking happened", tied to the browser event by eventId.
    // Not for a reschedule, or from a page the pixel stays off — the browser
    // sends nothing there either.
    const eventId = str(body.eventId, 64);
    if (eventId && !moving && !fromPrivatePage(request.headers.get("referer"))) {
      await sendServerEvent(request, "Schedule", {
        eventId,
        sourceUrl: request.headers.get("referer") ?? undefined,
      });
    }

    // Awaited so serverless hosting doesn't freeze the send mid-flight; it
    // never throws, so a mail outage can't fail the booking.
    const emailed = await sendConfirmation(booking);
    if (emailed) await markConfirmationSent(booking.id).catch(() => undefined);

    // The new time is held; now let the old one go. Cancelling is atomic, so a
    // double submit can't free the old seat twice.
    let moved: boolean | null = null;
    if (moving) {
      try {
        const result = await cancelBookingById(moving.id);
        moved = Boolean(result);
        if (result?.changed) await sendCancellation(result.booking);
      } catch (error) {
        moved = false;
        if (!(error instanceof BookingInPastError)) console.error("reschedule cancel failed", (error as Error).message);
      }
    }

    return NextResponse.json(
      { booking: patientView(booking), manageToken: manageToken(booking.id), emailed, moved },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof SlotUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("booking failed", safeError(error));
    return NextResponse.json({ error: "Could not save the booking" }, { status: 500 });
  }
}
