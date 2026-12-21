import Link from "next/link";
import EmailPatientButton from "./EmailComposer";
import { bookingForEmail } from "@/lib/email-bookings";
import { phoneHref } from "@/lib/phone";
import { insuranceLabel } from "@/lib/practice";
import { adSourceLabel } from "@/lib/ad-source";
import { formatDob } from "@/lib/dob";
import { formatLong } from "@/lib/availability";
import { addressLines, type Booking } from "@/lib/models";
import { officeById, providerById } from "@/lib/scheduling";
import { phoenixDateTime } from "@/lib/phoenix-time";

const PREGNANT: Record<string, string> = { yes: "Yes", no: "No", "not-sure": "Not sure" };

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2.5 sm:grid-cols-[200px_1fr]">
      <dt className="text-[13px] font-semibold text-plum-soft">{label}</dt>
      <dd className="whitespace-pre-wrap text-[15px] text-plum">{value || "—"}</dd>
    </div>
  );
}

function Photo({ id, label, name }: { id: string | null; label: string; name: string }) {
  return (
    <figure className="rounded-xl border border-mist bg-white p-3">
      <figcaption className="text-[13px] font-semibold text-plum-soft">{label}</figcaption>
      {id ? (
        <>
          <a
            href={`/api/admin/intake-files/${id}`}
            target="_blank"
            rel="noreferrer"
            className="focus-ring mt-2 block"
            aria-label={`${label} — open full size`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- private, uncached admin image */}
            <img
              src={`/api/admin/intake-files/${id}`}
              alt={label}
              className="max-h-64 w-full rounded-lg bg-shell object-contain"
            />
          </a>
          <div className="mt-2 flex flex-wrap gap-2">
            <a
              href={`/api/admin/intake-files/${id}`}
              target="_blank"
              rel="noreferrer"
              className="focus-ring inline-flex min-h-9 items-center rounded-lg border border-line-strong px-3 text-[13px] font-semibold text-plum transition hover:bg-shell"
            >
              Open full size
            </a>
            <a
              href={`/api/admin/intake-files/${id}?download=${encodeURIComponent(name)}`}
              download
              className="focus-ring inline-flex min-h-9 items-center rounded-lg bg-wine px-3 text-[13px] font-semibold text-white transition hover:bg-wine-deep"
            >
              Download
            </a>
          </div>
        </>
      ) : (
        <p className="mt-2 text-[14px] text-plum-soft">Not uploaded</p>
      )}
    </figure>
  );
}

/** True when an older check-in has any answer to the health questions. */
function hasHealthAnswers(intake: NonNullable<Booking["intake"]>): boolean {
  return [intake.allergies, intake.medications, intake.conditions, intake.surgeries, intake.lmp, intake.pregnant, intake.pregnancies].some(
    (value) => typeof value === "string" && value.trim() !== "",
  );
}

const VIA: Record<string, string> = {
  guest: "guest (email verified)",
  staff: "staff (phone / front desk)",
  account: "patient account",
};

/**
 * One booking with the patient's pre-visit check-in — shared by the admin
 * and a provider's own panel, so both see exactly the same record.
 */
export default function BookingDetail({
  booking,
  backHref,
  backLabel,
  canEmail = false,
}: {
  booking: Booking;
  backHref: string;
  backLabel: string;
  /** Admins and front desk can email the patient from here. */
  canEmail?: boolean;
}) {
  const intake = booking.intake;
  // "reyes-2026-11-12-photo-id.jpg" — easy to file away.
  const fileBase =
    `${booking.patient.lastName}-${booking.date}`
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "check-in";
  const provider = providerById(booking.providerId);
  const office = officeById(booking.officeId);
  const p = booking.patient;

  return (
    <div className="max-w-4xl">
      <Link href={backHref} className="focus-ring text-[14px] font-semibold text-wine">
        ← {backLabel}
      </Link>
      <h1 className="mt-3 font-display text-[1.9rem] font-semibold">
        {p.firstName} {p.lastName}
      </h1>
      <p className="mt-1 text-plum-soft">
        {formatLong(booking.date)} · {booking.time.toUpperCase()} ·{" "}
        {provider?.name ?? "Any provider"} · {office?.name ?? "—"} ·{" "}
        <span className={booking.status === "confirmed" ? "text-sage-ink" : "text-wine"}>
          {booking.status === "confirmed" ? "Confirmed" : "Cancelled"}
        </span>
      </p>
      {booking.patientUpdatedAt && (
        <div className="mt-3 rounded-xl border border-teal/30 bg-teal-soft px-4 py-3 text-[14px] text-plum">
          <p>
            <span className="mr-2 inline-flex rounded-full bg-teal px-2.5 py-0.5 text-[12px] font-semibold text-white">
              Updated
            </span>
            The patient changed details on this booking from their account · last on{" "}
            <strong>{phoenixDateTime(booking.patientUpdatedAt)}</strong> (Arizona time).
          </p>
          {(booking.patientUpdates ?? []).length > 0 && (
            <ul className="mt-2 space-y-0.5 text-[13px] text-plum-soft">
              {[...(booking.patientUpdates ?? [])].reverse().map((change) => (
                <li key={change.at}>
                  {phoenixDateTime(change.at)} — changed: {change.fields.join(", ")}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {canEmail && (
        <div className="mt-3">
          <EmailPatientButton booking={bookingForEmail(booking)} />
        </div>
      )}

      <section className="mt-6 rounded-2xl border border-mist bg-white p-6">
        <h2 className="font-display text-[1.25rem] font-semibold">Booking</h2>
        <dl className="mt-2 divide-y divide-mist">
          <Row label="Email" value={p.email} />
          <Row
            label="Mobile phone"
            value={
              p.phone ? (
                <a href={phoneHref(p.phone)} className="font-medium text-wine link-underline">
                  {p.phone}
                </a>
              ) : (
                "Not given — booked before the form asked for a phone number"
              )
            }
          />
          <Row
            label="Home address"
            value={addressLines(p.address) || "Not given — booked before the form asked for an address"}
          />
          <Row label="Date of birth" value={formatDob(p.dob)} />
          <Row label="Sex" value={p.sex} />
          {p.genderIdentity && <Row label="Gender identity" value={p.genderIdentity} />}
          {p.pronouns && <Row label="Pronouns" value={p.pronouns} />}
          <Row label="Visit reason" value={booking.reason} />
          <Row label="Patient's note" value={booking.reasonNote} />
          <Row
            label="Patient type"
            value={booking.patientType === "new" ? "New patient" : "Existing patient"}
          />
          <Row
            label="Insurance"
            value={booking.insurance ? insuranceLabel(booking.insurance) : "Self Pay"}
          />
          {booking.insurance?.unlisted && (
            <Row label="Insurance check" value="Not on our list — typed in by the patient. Verify coverage before the visit." />
          )}
          {booking.insurance?.memberId && <Row label="Member ID" value={booking.insurance.memberId} />}
          <Row
            label="Booked"
            value={`${new Date(booking.createdAt).toLocaleString("en-US", { timeZone: "America/Phoenix" })} · ${VIA[booking.via ?? "account"] ?? VIA.account} · ${booking.lang === "es" ? "Spanish" : "English"}`}
          />
          {booking.source && (
            <Row
              label="Came from"
              value={[adSourceLabel(booking.source), booking.source.campaign, booking.source.ad].filter(Boolean).join(" — ")}
            />
          )}
          <Row
            label="Emails"
            value={[
              booking.confirmationSentAt ? "Confirmation sent" : "No confirmation sent",
              booking.reminders?.threeDay && "3-day reminder sent",
              booking.reminders?.oneDay && "1-day reminder sent",
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        </dl>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Photo id={booking.idPhotoId ?? null} label="Photo ID (from the booking form)" name={`${fileBase}-booking-photo-id`} />
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-mist bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-[1.25rem] font-semibold">Pre-visit check-in</h2>
          <p className="text-[14px] text-plum-soft">
            {intake?.submittedAt
              ? `Submitted ${new Date(intake.submittedAt).toLocaleString("en-US", { timeZone: "America/Phoenix" })}`
              : "Not submitted yet"}
          </p>
        </div>
        {intake?.submittedAt && (
          <>
            <dl className="mt-2 divide-y divide-mist">
              <Row label="Phone (check-in)" value={intake.phone} />
              <Row
                label="Address"
                value={[
                  intake.street,
                  [intake.city, intake.state, intake.zip].filter(Boolean).join(", "),
                ]
                  .filter(Boolean)
                  .join("\n")}
              />
              <Row
                label="Emergency contact"
                value={[intake.emergencyName, intake.emergencyPhone].filter(Boolean).join(" · ")}
              />
              <Row label="Member ID" value={intake.memberId} />
              <Row label="Group number" value={intake.groupNumber} />
            </dl>
            {hasHealthAnswers(intake) && (
              <>
                <h3 className="mt-5 text-[15px] font-semibold">Health information (from an earlier check-in form)</h3>
                <p className="text-[13px] text-plum-soft">
                  The check-in form no longer asks these questions; answers given before the change are kept.
                </p>
                <dl className="mt-1 divide-y divide-mist">
                  <Row label="Allergies" value={intake.allergies} />
                  <Row label="Medications" value={intake.medications} />
                  <Row label="Conditions" value={intake.conditions} />
                  <Row label="Past surgeries" value={intake.surgeries} />
                  <Row label="Last menstrual period" value={intake.lmp} />
                  <Row label="Currently pregnant" value={PREGNANT[intake.pregnant] ?? ""} />
                  <Row label="Past pregnancies" value={intake.pregnancies} />
                </dl>
              </>
            )}
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {booking.insurance && (
                <>
                  <Photo id={intake.cardFrontId} label="Insurance card — front" name={`${fileBase}-insurance-front`} />
                  <Photo id={intake.cardBackId} label="Insurance card — back" name={`${fileBase}-insurance-back`} />
                </>
              )}
              <Photo id={intake.photoIdId} label="Photo ID (check-in)" name={`${fileBase}-photo-id`} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
