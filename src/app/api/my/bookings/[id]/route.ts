import { safeError } from "@/lib/log";
import { crossSiteBlocked } from "@/lib/csrf";
import { after, NextResponse } from "next/server";
import { patientView, type Booking } from "@/lib/models";
import { getUserSession } from "@/lib/auth";
import { sendCancellation } from "@/lib/appointment-emails";
import { cleanAddress, readBookingBody, str } from "@/lib/booking-input";
import { BadPhotoError, checkPhoto, deletePhoto, savePhoto } from "@/lib/intake-files";
import { notifyOffice } from "@/lib/office-emails";
import { cleanPhone } from "@/lib/phone";
import { cleanInsurance, REASON_NOTE_MAX, type InsuranceChoice } from "@/lib/practice";
import { clientIp, limited } from "@/lib/rate-limit";
import { arizonaTodayIso } from "@/lib/scheduling";
import { MAX_REQUEST_BYTES } from "@/lib/upload-limits";
import {
  BookingInPastError,
  cancelUserBooking,
  getProviderReasons,
  getUserBooking,
  getVisitReasonCatalog,
  hasStarted,
  setBookingIdPhoto,
  updatePatientDetails,
} from "@/lib/repo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Patients can only cancel — never resurrect — and only their own bookings. */
export async function PATCH(request: Request, ctx: Ctx) {
  const csrf = crossSiteBlocked(request);
  if (csrf) return csrf;
  const session = await getUserSession();
  if (!session) return NextResponse.json({ error: "Sign in first" }, { status: 401 });

  const { id } = await ctx.params;

  let body: { status?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (body.status !== "cancelled") {
    return NextResponse.json(
      { error: "Call the office to rebook a cancelled appointment" },
      { status: 400 },
    );
  }

  try {
    const result = await cancelUserBooking(id, session.id, session.email);
    if (!result) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    if (result.changed) {
      await sendCancellation(result.booking);
      after(() => notifyOffice({ kind: "cancelled", by: "patient" }, result.booking));
    }
    return NextResponse.json({ booking: patientView(result.booking) });
  } catch (error) {
    if (error instanceof BookingInPastError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("cancel failed", safeError(error));
    return NextResponse.json({ error: "Could not cancel the booking" }, { status: 503 });
  }
}

function sameAddress(a: Booking["patient"]["address"], b: Booking["patient"]["address"]): boolean {
  const key = (x: typeof a) => [x?.street, x?.unit ?? "", x?.city, x?.state, x?.zip].join("|").toLowerCase();
  return key(a) === key(b);
}

function sameInsurance(a: InsuranceChoice | null, b: InsuranceChoice | null): boolean {
  const key = (x: InsuranceChoice | null) => (x ? [x.carrier, x.plan, x.memberId ?? ""].join("|") : "");
  return key(a) === key(b);
}

/**
 * PUT — the patient changes the details of one of their own upcoming visits
 * (My bookings → Edit details): name, date of birth, phone, home address,
 * photo ID, visit reason, note and insurance. The time, provider and office
 * change by rescheduling instead. Multipart, like the booking form.
 */
export async function PUT(request: Request, ctx: Ctx) {
  const csrf = crossSiteBlocked(request);
  if (csrf) return csrf;
  const session = await getUserSession();
  if (!session) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "That photo is too large. Please try another.", field: "idPhoto" }, { status: 413 });
  }

  const blocked = await limited([
    { key: `booking-edit:user:${session.id}`, limit: 30, windowSeconds: 3600 },
    { key: `booking-edit:ip:${clientIp(request)}`, limit: 60, windowSeconds: 3600 },
  ]);
  if (blocked) return blocked;

  const { id } = await ctx.params;
  const booking = await getUserBooking(id, session.id, session.email);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (booking.status !== "confirmed" || hasStarted(booking)) {
    return NextResponse.json(
      { error: "This appointment can't be changed any more. Please call the office." },
      { status: 409 },
    );
  }

  const read = await readBookingBody(request);
  if (!read) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { body, idPhoto } = read;
  const patient = (body.patient ?? {}) as Record<string, unknown>;

  const firstName = str(patient.firstName, 60);
  const lastName = str(patient.lastName, 60);
  if (!firstName || !lastName) {
    return NextResponse.json({ error: "Enter your first and last name", field: "name" }, { status: 400 });
  }
  const dob = str(patient.dob, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob < "1900-01-01" || dob > arizonaTodayIso()) {
    return NextResponse.json({ error: "Enter your date of birth", field: "dob" }, { status: 400 });
  }
  const phone = cleanPhone(patient.phone, patient.phoneCountry);
  if (!phone) {
    return NextResponse.json(
      { error: "Enter a mobile phone number we can text or call — check the country and the number", field: "phone" },
      { status: 400 },
    );
  }
  const address = cleanAddress(patient.address);
  if (!address) {
    return NextResponse.json(
      { error: "Enter your home address — street, city, state and ZIP code", field: "address" },
      { status: 400 },
    );
  }

  // The visit reason must be one this provider sees patients for (Admin →
  // Doctors). The current one may stay even if it has since been unticked.
  const reason = str(body.reason, 120) || booking.reason;
  if (reason !== booking.reason) {
    const offered = booking.providerId
      ? (await getProviderReasons())[booking.providerId]
      : await getVisitReasonCatalog();
    if (!offered?.includes(reason)) {
      return NextResponse.json(
        { error: "That provider doesn't see patients for this visit reason. Pick another one.", field: "reason" },
        { status: 400 },
      );
    }
  }
  const reasonNote = str(body.reasonNote, REASON_NOTE_MAX);
  // null = Self Pay. A carrier typed on the booking form keeps its member ID.
  const insurance = cleanInsurance(body.insurance);

  if (idPhoto) {
    try {
      await checkPhoto(idPhoto);
    } catch (error) {
      if (error instanceof BadPhotoError) {
        return NextResponse.json({ error: error.message, field: "idPhoto" }, { status: 400 });
      }
      throw error;
    }
  }

  // What changed, by name only — for the "Updated" label and the office email.
  const before = booking.patient;
  const fields = [
    ...(firstName !== before.firstName || lastName !== before.lastName ? ["Name"] : []),
    ...(dob !== before.dob ? ["Date of birth"] : []),
    ...(phone !== (before.phone ?? "") ? ["Mobile phone"] : []),
    ...(!sameAddress(address, before.address) ? ["Home address"] : []),
    ...(idPhoto ? ["Photo ID"] : []),
    ...(reason !== booking.reason ? ["Reason for appointment"] : []),
    ...(reasonNote !== (booking.reasonNote ?? "") ? ["Appointment note"] : []),
    ...(!sameInsurance(insurance, booking.insurance) ? ["Insurance"] : []),
  ];
  if (fields.length === 0) {
    return NextResponse.json({ booking: patientView(booking), changed: [] });
  }

  try {
    let updated = await updatePatientDetails(
      booking.id,
      { firstName, lastName, dob, phone, address, reason, reasonNote, insurance },
      fields,
    );
    if (!updated) {
      return NextResponse.json(
        { error: "This appointment can't be changed any more. Please call the office." },
        { status: 409 },
      );
    }
    // A new photo ID replaces the old one, which is deleted.
    if (idPhoto) {
      const photoId = await savePhoto(idPhoto, booking.id, "booking-id-photo");
      await setBookingIdPhoto(booking.id, photoId);
      if (booking.idPhotoId && booking.idPhotoId !== photoId) await deletePhoto(booking.idPhotoId);
      updated = { ...updated, idPhotoId: photoId };
    }
    const done = updated;
    after(() => notifyOffice({ kind: "updated", fields }, done));
    return NextResponse.json({ booking: patientView(done), changed: fields });
  } catch (error) {
    console.error("booking edit failed", booking.id, safeError(error));
    return NextResponse.json({ error: "Could not save your changes" }, { status: 503 });
  }
}
