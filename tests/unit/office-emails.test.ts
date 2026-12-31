/**
 * Office notices (src/lib/office-emails.ts), the shared booking-form checks
 * (src/lib/booking-input.ts) and stored phone numbers back into the form
 * (src/lib/phone.ts).  npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanAddress } from "@/lib/booking-input";
import type { Booking } from "@/lib/models";
import { officeEmail, officeInbox } from "@/lib/office-emails";
import { splitPhone } from "@/lib/phone";

const booking = {
  id: "6b290d72b7bb3b3717ff2af3",
  slotId: "6b290d72b7bb3b3717ff2af0",
  providerId: null,
  officeId: null,
  userId: null,
  date: "2026-12-22",
  time: "2:00 pm",
  reason: "Pelvic Pain",
  reasonNote: "Sharp pain for two weeks",
  patientType: "new",
  insurance: { carrier: "Cigna", plan: "PPO", memberId: "XYZ123" },
  patient: {
    email: "jane.private@example.com",
    firstName: "Janeprivate",
    lastName: "Doeprivate",
    dob: "1988-07-04",
    sex: "Female",
    phone: "(623) 555-0142",
    address: { street: "1234 W Secret Street", city: "Glendale", state: "AZ", zip: "85301" },
  },
  status: "confirmed",
  createdAt: "2026-12-21T10:00:00.000Z",
  archivedAt: null,
  purgedAt: null,
} as Booking;

describe("office notices", () => {
  it("go to OFFICE_NOTIFY_EMAIL, else the address the site sends from", () => {
    assert.equal(officeInbox({ OFFICE_NOTIFY_EMAIL: "desk@example.com", SMTP_USER: "x@example.com" }), "desk@example.com");
    assert.equal(officeInbox({ SMTP_FROM: "Arizona Women Specialists <info@example.com>" }), "info@example.com");
    assert.equal(officeInbox({ SMTP_FROM: "info@example.com" }), "info@example.com");
    assert.equal(officeInbox({ SMTP_USER: "user@example.com" }), "user@example.com");
    assert.equal(officeInbox({}), null);
  });

  it("carry when and where and an Admin link — never who the patient is or why", () => {
    const events = [
      { kind: "booked" as const },
      { kind: "rescheduled" as const, from: { ...booking, date: "2026-12-23", time: "9:00 am" } },
      { kind: "updated" as const, fields: ["Mobile phone", "Home address"] },
      { kind: "cancelled" as const, by: "patient" as const },
      { kind: "cancelled" as const, by: "staff" as const },
      { kind: "archived" as const, kept: true },
      { kind: "archived" as const, kept: false },
    ];
    for (const event of events) {
      const mail = officeEmail(event, booking);
      const all = `${mail.subject}\n${mail.text}\n${mail.html}`;
      for (const secret of ["Janeprivate", "Doeprivate", "jane.private", "1988", "555-0142", "Secret Street", "Pelvic", "Sharp pain", "Cigna", "XYZ123"]) {
        assert.ok(!all.includes(secret), `${event.kind} email leaks "${secret}"`);
      }
      assert.ok(mail.subject.includes("2:00 PM"), event.kind);
      assert.ok(all.includes(event.kind === "archived" ? "/admin/archive" : `/admin/bookings/${booking.id}`), event.kind);
    }
  });

  it("name the fields a patient changed, and the old time of a moved visit", () => {
    assert.ok(officeEmail({ kind: "updated", fields: ["Mobile phone", "Home address"] }, booking).text.includes("Changed: Mobile phone, Home address"));
    const moved = officeEmail({ kind: "rescheduled", from: { ...booking, date: "2026-12-23", time: "9:00 am" } }, booking).text;
    assert.ok(moved.includes("Was:") && moved.includes("9:00 AM"));
    assert.ok(officeEmail({ kind: "cancelled", by: "staff" }, booking).subject.startsWith("Appointment cancelled by the office"));
    assert.ok(officeEmail({ kind: "cancelled", by: "patient" }, booking).subject.startsWith("Appointment cancelled by the patient"));
  });
});

describe("home address on the forms", () => {
  it("needs street, city, state and a ZIP", () => {
    assert.deepEqual(cleanAddress({ street: " 1 Main St ", unit: "", city: "Phoenix", state: "AZ", zip: "85031" }), {
      street: "1 Main St",
      city: "Phoenix",
      state: "AZ",
      zip: "85031",
    });
    assert.equal(cleanAddress({ street: "1 Main St", city: "Phoenix", state: "AZ", zip: "" }), null);
    assert.equal(cleanAddress({ street: "", city: "Phoenix", state: "AZ", zip: "85031" }), null);
    assert.equal(cleanAddress({ street: "1 Main St", city: "Phoenix", state: "AZ", zip: "<b>" }), null);
    assert.equal(cleanAddress(null), null);
    assert.equal(cleanAddress({ street: "1 Main St", unit: "Apt 5", city: "Phoenix", state: "AZ", zip: "85031-1234" })?.unit, "Apt 5");
  });
});

describe("stored phone numbers back into the form", () => {
  it("reads US numbers as US and keeps another country's code", () => {
    assert.deepEqual(splitPhone("(623) 555-0142"), { country: "US", number: "(623) 555-0142" });
    assert.equal(splitPhone("+44 20 7946 0958").country, "GB");
    assert.deepEqual(splitPhone(""), { country: "US", number: "" });
    assert.deepEqual(splitPhone(undefined), { country: "US", number: "" });
  });
});
