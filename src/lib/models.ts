import type { ObjectId } from "mongodb";
import type { IcoName } from "@/components/site/Ico";
import type { InsuranceChoice } from "./practice";

/**
 * "admin" runs the whole back office. "provider" is a doctor: signs in on the
 * same page but only sees their own appointments (Admin → My appointments).
 */
export type StaffRole = "admin" | "provider" | "staff";

export type AdminDoc = {
  _id: ObjectId;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: Date;
  lastLoginAt: Date | null;
  /** Missing on accounts made before roles existed — those are admins. */
  role?: StaffRole;
  /** For a provider account: which provider (shah, denton, tate). */
  providerId?: string | null;
  /** Bumped on a password change: older sessions stop working. */
  sessionVersion?: number;
};

/** Never carries passwordHash — this is what leaves the server. */
export type Admin = {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  lastLoginAt: string | null;
  role: StaffRole;
  providerId: string | null;
};

export function serializeAdmin(doc: AdminDoc): Admin {
  return {
    id: doc._id.toString(),
    email: doc.email,
    name: doc.name,
    createdAt: doc.createdAt?.toISOString() ?? "",
    lastLoginAt: doc.lastLoginAt?.toISOString() ?? null,
    // Deny by default: "provider" stays a provider even if providerId is
    // missing (getCurrentAdmin then refuses it) — never a silent admin.
    // "staff" is the front-desk panel (Admin → User accounts).
    role: doc.role === "provider" ? "provider" : doc.role === "staff" ? "staff" : "admin",
    providerId: doc.role === "provider" ? (doc.providerId ?? null) : null,
  };
}

export type UserDoc = {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
  lastLoginAt: Date | null;
  /** Bumped on a password change: older sessions stop working. */
  sessionVersion?: number;
  /**
   * Set when an admin deletes the patient: the account moves to Admin →
   * Archive, can't sign in, and can be restored or deleted for good there.
   */
  archivedAt?: Date | null;
  archivedBy?: string | null;
};

/** Never carries passwordHash — this is what leaves the server. */
export type User = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

export function serializeUser(doc: UserDoc): User {
  return {
    id: doc._id.toString(),
    name: doc.name,
    email: doc.email,
    createdAt: doc.createdAt?.toISOString() ?? "",
  };
}

export type EmailOtpDoc = {
  _id: ObjectId;
  email: string;
  /** HMAC of the 6-digit code — the code itself is never stored. */
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  sends: number;
  lastSentAt: Date;
  verifiedAt: Date | null;
};

export type PlanDoc = {
  _id: ObjectId;
  order: number;
  tag: string;
  tagIcon: IcoName;
  amount: string;
  title: string;
  body: string;
};

export type Plan = Omit<PlanDoc, "_id"> & { id: string };

export type SlotDoc = {
  _id: ObjectId;
  /** Who and where. Absent on slots created before scheduling by provider. */
  providerId?: string | null;
  officeId?: string | null;
  /** YYYY-MM-DD */
  date: string;
  /** "2:45 pm" — display form, also the sort key via `minutes` */
  time: string;
  minutes: number;
  capacity: number;
  booked: number;
  active: boolean;
  /** Switched off by a holiday (Appointment slots → Holidays); switched back on when it is removed. */
  holidayClosed?: boolean;
  /** Patients filling in the booking form for this time right now (repo.ts → holdSlot). */
  holds?: { by: string; until: Date }[];
  createdAt: Date;
};

export type Slot = Omit<SlotDoc, "_id" | "createdAt" | "providerId" | "officeId" | "holds"> & {
  id: string;
  providerId: string | null;
  officeId: string | null;
  createdAt: string;
};

export type BookingStatus = "confirmed" | "cancelled";

/**
 * Pre-visit check-in. Photos live in GridFS (bucket "intake"); only their ids
 * are kept here. Every field is optional except the attestation.
 */
export type Intake = {
  phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  emergencyName: string;
  emergencyPhone: string;
  memberId: string;
  groupNumber: string;
  cardFrontId: string | null;
  cardBackId: string | null;
  photoIdId: string | null;
  allergies: string;
  medications: string;
  conditions: string;
  surgeries: string;
  lmp: string;
  pregnant: "" | "yes" | "no" | "not-sure";
  pregnancies: string;
  /** ISO timestamp of the latest submission. */
  submittedAt: string;
};

/** Where the patient lives. */
export type Address = {
  street: string;
  /** Apartment, suite or unit — optional. */
  unit?: string;
  city: string;
  state: string;
  zip: string;
};

export type Patient = {
  email: string;
  firstName: string;
  lastName: string;
  dob: string;
  sex: string;
  /** Mobile number for confirming the visit, "(623) 846-7597". Missing on older bookings. */
  phone?: string;
  /** Residential address, asked on the booking form from Dec 2026. Missing on older bookings. */
  address?: Address;
  genderIdentity?: string;
  pronouns?: string;
};

/** "4700 N 51st Ave, Apt 5\nPhoenix, AZ 85031" — for staff pages. */
export function addressLines(address: Address | null | undefined): string {
  if (!address) return "";
  return [
    [address.street, address.unit].filter(Boolean).join(", "),
    [address.city, [address.state, address.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "),
  ]
    .filter(Boolean)
    .join("\n");
}

export type BookingDoc = {
  _id: ObjectId;
  slotId: ObjectId;
  /** Copied from the slot. Absent on bookings made before scheduling by provider. */
  providerId?: string | null;
  officeId?: string | null;
  /** Set when the patient was signed in; null for guest bookings. */
  userId?: ObjectId | null;
  date: string;
  time: string;
  reason: string;
  /**
   * Optional: the patient's own words about the visit, typed under the reason
   * on the booking form (max 300 characters). Health information — shown to
   * staff only, never put in emails or ad events, erased when the booking is
   * deleted for good.
   */
  reasonNote?: string;
  patientType: "new" | "existing";
  insurance: InsuranceChoice | null;
  patient: Patient;
  /**
   * The patient's photo ID, uploaded on the booking form (GridFS bucket
   * "intake", like the check-in photos). Staff only; never sent to the
   * patient's browser; deleted with the booking when it is erased for good.
   */
  idPhotoId?: string | null;
  /**
   * When the patient last changed their details on this booking from My
   * bookings (ISO). Admin shows these bookings as "Updated".
   */
  patientUpdatedAt?: string | null;
  /** Each change the patient made: when, and which fields — never the values. */
  patientUpdates?: { at: string; fields: string[] }[];
  status: BookingStatus;
  /** Language for patient emails. Absent on older bookings (English). */
  lang?: "en" | "es";
  /** ISO timestamps of emails already sent, so cron runs never repeat one. */
  confirmationSentAt?: string | null;
  reminders?: { threeDay?: string; oneDay?: string };
  intake?: Intake | null;
  /** How the booking was made: signed-in account or verified-email guest. */
  via?: "account" | "guest" | "staff";
  /** The ad that brought the patient (utm on the ad link). Our records only — never sent out. */
  source?: { channel: string; campaign?: string; ad?: string } | null;
  createdAt: Date;
  /**
   * Admin → Archive. A deleted booking is first archived: hidden from every
   * list and from the patient, but still counted on the dashboard. Deleting
   * it for good from the Archive sets purgedAt and erases everything that
   * identifies the patient, keeping only what the dashboard counts (date,
   * time, provider, office, status, new/existing, how it was booked).
   */
  archivedAt?: Date | null;
  archivedBy?: string | null;
  /**
   * Archived before the visit: only the office's list is tidied. The visit is
   * still on, so it keeps its time, reminders and the patient's link.
   */
  keptVisit?: boolean;
  /** Archived together with this patient account (restored with it too). */
  archivedWithUser?: ObjectId | null;
  purgedAt?: Date | null;
};

export type Booking = Omit<
  BookingDoc,
  "_id" | "slotId" | "userId" | "createdAt" | "providerId" | "officeId" | "archivedAt" | "archivedWithUser" | "purgedAt"
> & {
  id: string;
  slotId: string;
  providerId: string | null;
  officeId: string | null;
  userId: string | null;
  createdAt: string;
  archivedAt: string | null;
  purgedAt: string | null;
};

/** The name to show for a booking — a permanently deleted one has none left. */
export function bookingPatientName(booking: Pick<Booking, "patient" | "purgedAt">): string {
  if (booking.purgedAt) return "Deleted record";
  return `${booking.patient.firstName} ${booking.patient.lastName}`.trim();
}

/** "2:45 pm" -> 885, so slots sort chronologically. */
export function timeToMinutes(time: string): number {
  const match = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(time.trim());
  if (!match) return 0;
  const [, h, m, suffix] = match;
  let hours = Number(h) % 12;
  if (suffix.toLowerCase() === "pm") hours += 12;
  return hours * 60 + Number(m);
}

export function minutesToTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h24 >= 12 ? "pm" : "am";
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h}:${`${m}`.padStart(2, "0")} ${suffix}`;
}

export function serializePlan(doc: PlanDoc): Plan {
  const { _id, ...rest } = doc;
  return { id: _id.toString(), ...rest };
}

export function serializeSlot(doc: SlotDoc): Slot {
  const { _id, createdAt, providerId, officeId, holds, ...rest } = doc;
  void holds;
  return {
    id: _id.toString(),
    providerId: providerId ?? null,
    officeId: officeId ?? null,
    createdAt: createdAt?.toISOString() ?? "",
    ...rest,
  };
}

/**
 * A booking as the patient's own panel and API get it: the check-in answers
 * (address, insurance ids, medical history, photo ids) are left out — the
 * panel only needs to know *whether* check-in was done. The full intake is
 * only shown on the check-in page itself and to staff.
 */
export function patientView(booking: Booking): Booking {
  // The ID photo is only ever shown to staff, so even its id stays behind.
  // Whether, when and by whom the office archived it is the office's business.
  const { intake, idPhotoId, archivedBy, keptVisit, ...rest } = booking;
  void idPhotoId;
  void archivedBy;
  void keptVisit;
  return {
    ...rest,
    archivedAt: null,
    // Only submittedAt is set; the other Intake fields are deliberately absent.
    intake: intake ? ({ submittedAt: intake.submittedAt } as Intake) : null,
  };
}

export function serializeBooking(doc: BookingDoc): Booking {
  const { _id, slotId, userId, createdAt, providerId, officeId, archivedAt, archivedWithUser, purgedAt, ...rest } = doc;
  void archivedWithUser;
  return {
    id: _id.toString(),
    slotId: slotId?.toString() ?? "",
    providerId: providerId ?? null,
    officeId: officeId ?? null,
    userId: userId?.toString() ?? null,
    createdAt: createdAt?.toISOString() ?? "",
    ...rest,
    archivedAt: archivedAt ? archivedAt.toISOString() : null,
    purgedAt: purgedAt ? purgedAt.toISOString() : null,
  };
}
