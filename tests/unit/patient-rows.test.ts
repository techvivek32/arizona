import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPatientRows, filterPatients, type BookingInput, type PatientFilters } from "@/lib/patient-rows";

const TODAY = "2026-12-27";
const account = (id: string, email: string) => ({ id, name: `Name ${id}`, email, createdAt: "2026-11-01T20:00:00.000Z", lastLoginAt: null });
let n = 0;
const booking = (over: Partial<BookingInput>): BookingInput => ({
  bookingId: `b${(n += 1)}`, userId: null, email: "g@x.test", name: "Guest One", phone: "(602) 555-0142",
  createdAt: "2026-12-01T03:00:00.000Z", date: "2026-12-10", status: "confirmed", officeId: "maryvale", providerId: "shah", archived: false, ...over,
});
const all: PatientFilters = { group: "all", kind: "all", count: "any", query: "", office: "all", provider: "all", dateBy: "visit", day: "", from: "", to: "" };

describe("Admin → Patients rows", () => {
  const rows = buildPatientRows(
    [account("a", "a@x.test"), account("b", "b@x.test")],
    [
      booking({ userId: "a", email: "a@x.test", archived: true }),
      booking({ email: "A@x.test", date: "2026-12-30" }),
      booking({ archived: true, name: "Old Name", createdAt: "2026-10-01T00:00:00.000Z", date: "2026-10-05" }),
      booking({ date: "2027-01-05", officeId: "arrowhead", providerId: "denton", name: "New Name" }),
      booking({ email: "late@x.test", date: "2027-01-06", archived: true }),
      booking({ email: "gone@x.test" }),
      booking({ email: "other@x.test", userId: "z" }),
    ],
    [{ id: "z", email: "gone@x.test" }],
    TODAY,
  );
  const row = (email: string) => rows.find((r) => r.email.toLowerCase() === email);
  const emails = (f: Partial<PatientFilters>) => filterPatients(rows, { ...all, ...f }, TODAY).map((r) => r.email).sort();

  it("counts archived visits and bookings made with the account's email", () => {
    assert.deepEqual([row("a@x.test")?.bookingsTotal, row("a@x.test")?.bookingsUpcoming, row("a@x.test")?.bookingsArchived], [2, 1, 1]);
  });
  it("lists each guest once, under their newest name, added when they first booked", () => {
    assert.equal(rows.filter((r) => r.email === "g@x.test").length, 1);
    assert.equal(row("g@x.test")?.name, "New Name");
    assert.equal(row("g@x.test")?.kind, "guest");
    assert.equal(row("g@x.test")?.createdAt, "2026-10-01T00:00:00.000Z");
  });
  it("an archived future booking isn't an upcoming visit", () => assert.equal(row("late@x.test")?.bookingsUpcoming, 0));
  it("leaves out archived patients and their bookings", () => {
    assert.equal(row("gone@x.test"), undefined);
    assert.equal(row("other@x.test"), undefined);
  });
  it("an account older than the first kept booking has no record, not zero", () => {
    const [old, fresh] = ["2026-08-20", "2026-12-05"].map(
      (day) => buildPatientRows([{ ...account("o", "o@x.test"), createdAt: `${day}T00:00:00.000Z` }], [booking({})], [], TODAY).find((r) => r.id === "o"),
    );
    assert.deepEqual([old?.noRecord, fresh?.noRecord], [true, false]);
  });
  it("filters by number of bookings", () => {
    assert.deepEqual(emails({ count: "one" }), ["late@x.test"]);
    assert.deepEqual(emails({ count: "more" }), ["a@x.test", "g@x.test"]);
  });
  it("filters by group and account", () => {
    assert.deepEqual(emails({ group: "never" }), ["b@x.test"]);
    assert.deepEqual(emails({ group: "upcoming" }), ["a@x.test", "g@x.test"]);
    assert.deepEqual(emails({ kind: "guest" }), ["g@x.test", "late@x.test"]);
  });
  it("office, provider, dates and group must fit the same visit", () => {
    assert.deepEqual(emails({ group: "visited", office: "arrowhead" }), []);
    assert.deepEqual(emails({ group: "upcoming", office: "arrowhead", provider: "denton" }), ["g@x.test"]);
    assert.deepEqual(emails({ from: "2026-12-29", to: "2026-12-31" }), ["a@x.test"]);
  });
  it("filters by the Arizona date someone was added", () => {
    assert.deepEqual(emails({ dateBy: "added", day: "2026-09-30" }), ["g@x.test"]);
  });
  it("finds a phone number however it is typed", () => {
    assert.ok(emails({ query: "6025550142" }).includes("g@x.test"));
    assert.deepEqual(emails({ query: "name b" }), ["b@x.test"]);
  });
});
