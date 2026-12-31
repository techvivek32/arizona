import { siteUrl } from "./booking-links";
import { longDate } from "./i18n";
import { safeError } from "./log";
import { sendMail } from "./mail";
import type { Booking } from "./models";
import { officeById, providerById } from "./scheduling";
import { site } from "./site";

/**
 * Emails to the practice's own inbox when a patient books, moves, changes or
 * cancels an appointment online, and when staff cancel or delete one.
 *
 * Email is not a secure channel, so these carry no patient name, contact
 * details or anything clinical — only when and where the visit is, and a
 * link to the booking in Admin, where staff sign in to see who it is.
 *
 * Sending never throws: a booking or a cancellation must go through even
 * when the mail server is down.
 */

export type OfficeEvent =
  | { kind: "booked" }
  | { kind: "rescheduled"; from: Booking }
  | { kind: "updated"; fields: string[] }
  | { kind: "cancelled"; by: "patient" | "staff" }
  /** `kept`: the visit is still to come, so its time stays booked. */
  | { kind: "archived"; kept: boolean };

/**
 * Where these go: OFFICE_NOTIFY_EMAIL when set, otherwise the inbox the site
 * sends from (the address in SMTP_FROM, or SMTP_USER).
 */
export function officeInbox(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env.OFFICE_NOTIFY_EMAIL?.trim();
  if (explicit) return explicit;
  const from = env.SMTP_FROM?.match(/<([^<>\s]+@[^<>\s]+)>/)?.[1] ?? env.SMTP_FROM?.trim();
  if (from && /^[^\s@]+@[^\s@]+$/.test(from)) return from;
  const user = env.SMTP_USER?.trim();
  return user && user.includes("@") ? user : null;
}

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

function when(booking: Booking): string {
  return `${longDate(booking.date, "en")} · ${booking.time.toUpperCase()}`;
}

function where(booking: Booking): string {
  return officeById(booking.officeId)?.name ?? site.name;
}

/** Subject, lines and link for one event — exported for tests. */
export function officeEmail(event: OfficeEvent, booking: Booking) {
  const provider = providerById(booking.providerId)?.name ?? "Any provider";
  const archived = event.kind === "archived";
  const link = siteUrl(archived ? "/admin/archive" : `/admin/bookings/${booking.id}`);

  const subjects: Record<OfficeEvent["kind"], string> = {
    booked: "New online booking",
    rescheduled: "Appointment rescheduled online",
    updated: "Patient updated their booking details",
    cancelled: event.kind === "cancelled" && event.by === "staff" ? "Appointment cancelled by the office" : "Appointment cancelled by the patient",
    archived: "Booking deleted (moved to Archive)",
  };
  const intro: Record<OfficeEvent["kind"], string> = {
    booked: "A patient booked an appointment on the website.",
    rescheduled: "A patient moved their appointment to a new time on the website.",
    updated: "A patient changed the details on their booking from their account.",
    cancelled:
      event.kind === "cancelled" && event.by === "staff"
        ? "Staff cancelled this appointment in Admin. The patient was emailed."
        : "The patient cancelled this appointment. The time is open again.",
    archived:
      event.kind === "archived" && event.kept
        ? "An admin moved this booking to Admin → Archive. The visit is still on: its time stays booked and the patient still gets reminders. If the patient isn't coming, press Cancel visit in the Archive."
        : "An admin deleted this booking. It is in Admin → Archive.",
  };

  const rows: [string, string][] = [
    [event.kind === "rescheduled" ? "New time" : "When", `${when(booking)} MST`],
    ...(event.kind === "rescheduled" ? [["Was", `${when(event.from)} MST`] as [string, string]] : []),
    ["Provider", provider],
    ["Office", where(booking)],
    ...(event.kind === "updated" ? [["Changed", event.fields.join(", ") || "—"] as [string, string]] : []),
  ];

  const subject = `${subjects[event.kind]} — ${longDate(booking.date, "en")}, ${booking.time.toUpperCase()}`;
  const linkLabel = archived ? "Open the Archive" : "Open the booking in Admin";
  const privacy = "Patient details are not included in this email. Sign in to Admin to see them.";

  const text = [
    intro[event.kind],
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    `${linkLabel}: ${link}`,
    "",
    privacy,
    site.name,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:#f6f1eb;padding:32px 16px;font-family:Segoe UI,system-ui,-apple-system,Arial,sans-serif;color:#241c20">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e9e1d9;border-radius:16px">
    <tr><td style="padding:28px 28px 6px">
      <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#7c2c3e">${escape(site.name)} · Office notice</p>
      <h1 style="margin:12px 0 0;font-size:22px;line-height:1.25;font-weight:600">${escape(subjects[event.kind])}</h1>
      <p style="margin:8px 0 0;font-size:15px;line-height:1.55;color:#5e5357">${escape(intro[event.kind])}</p>
    </td></tr>
    <tr><td style="padding:16px 28px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf8f4;border-radius:12px">
        ${rows
          .map(
            ([label, value]) =>
              `<tr><td style="padding:10px 14px;font-size:13px;color:#5e5357;white-space:nowrap;vertical-align:top">${escape(label)}</td><td style="padding:10px 14px;font-size:15px;font-weight:600">${escape(value)}</td></tr>`,
          )
          .join("")}
      </table>
    </td></tr>
    <tr><td style="padding:4px 28px 22px">
      <a href="${escape(link)}" style="display:inline-block;margin:6px 8px 0 0;padding:12px 18px;border-radius:999px;font-size:15px;font-weight:600;text-decoration:none;background:#7c2c3e;color:#fff">${escape(linkLabel)}</a>
    </td></tr>
    <tr><td style="padding:0 28px 26px;border-top:1px solid #e9e1d9">
      <p style="margin:16px 0 0;font-size:13px;color:#5e5357">${escape(privacy)}</p>
    </td></tr>
  </table>
</body></html>`;

  return { subject, text, html };
}

/** Tells the office. Never throws; false when it wasn't sent. */
export async function notifyOffice(event: OfficeEvent, booking: Booking): Promise<boolean> {
  const to = officeInbox();
  if (!to) return false;
  try {
    await sendMail({ to, ...officeEmail(event, booking) });
    return true;
  } catch (error) {
    console.error(`office ${event.kind} email failed`, booking.id, safeError(error));
    return false;
  }
}
