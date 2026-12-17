// Appointment slots → Holidays: a closed day has no times, the week plan
// can't open it again, a booked appointment is kept (and listed for the
// office to call), and removing the holiday opens the day again.
import { ObjectId } from "mongodb";
import { addDays, arizonaToday, jar, mondayOf } from "./lib.mjs";

export async function run({ call, check, db, admin, doctor }) {
  console.log("\n# Holidays");
  const A = jar();
  await call(A, "POST", "/api/admin/session", admin);
  const D = jar();
  await call(D, "POST", "/api/admin/session", doctor);
  const today = arizonaToday();
  const timesOn = async (day) => (await call(null, "GET", `/api/availability?start=${day}&days=1`)).data?.days?.[0]?.slots ?? [];

  // Three working days three weeks out, opened from the fixed schedule.
  const start = addDays(mondayOf(today), 21);
  const days = [];
  for (let i = 0; i < 7 && days.length < 3; i++) {
    const day = addDays(start, i);
    if ((await timesOn(day)).length > 0) days.push(day);
  }
  check("three working days to test with", days.length === 3, days.join(","));
  if (days.length < 3) return;
  const [first, second, third] = days;
  const openFirst = (await timesOn(first)).length;
  const openSecond = (await timesOn(second)).length;

  check("a doctor can't add holidays", (await call(D, "POST", "/api/admin/holidays", { date: first, reason: "x" })).status === 403);
  check("a past date is refused", (await call(A, "POST", "/api/admin/holidays", { date: addDays(today, -1) })).status === 400);
  check("a made-up date is refused", (await call(A, "POST", "/api/admin/holidays", { date: "2026-02-30" })).status === 400);

  // One booked time on the first day: closing the day must keep it.
  const slot = (await timesOn(first))[0];
  const reasons = (await call(A, "GET", "/api/admin/provider-reasons")).data.reasons;
  const booked = await call(A, "POST", "/api/doctor/bookings", {
    slotId: slot.id,
    reason: reasons[slot.providerId][0],
    patientType: "existing",
    insurance: null,
    patient: { email: "holiday.test@example.com", firstName: "Holiday", lastName: "Tester", dob: "1990-02-02", sex: "Female", phone: "623 555 0142" },
  });
  check("a test booking on that day", booked.status === 201, booked.text.slice(0, 160));
  const bookingId = booked.data?.booking?.id;

  const added = await call(A, "POST", "/api/admin/holidays", { date: first, reason: "  Test   holiday " });
  check(
    "add a holiday: every open time that day closes",
    added.status === 200 && added.data.holiday.reason === "Test holiday" && added.data.closed === openFirst - 1,
    `${added.status} closed=${added.data?.closed} of ${openFirst - 1}`,
  );
  check("…the booked one is kept and listed with the patient", added.data?.keptBooked?.length === 1 && added.data.keptBooked[0].patients.includes("Holiday Tester"));
  check("…and stays confirmed", (await db.collection("bookings").findOne({ _id: new ObjectId(bookingId) }))?.status === "confirmed");
  check("patients see no times that day", (await timesOn(first)).length === 0);
  check("the same day twice is refused", (await call(A, "POST", "/api/admin/holidays", { date: first })).status === 400);
  check("a blank reason becomes Holiday", (await call(A, "POST", "/api/admin/holidays", { date: second })).data?.holiday?.reason === "Holiday");
  check("…both are listed, earliest first", (await call(A, "GET", "/api/admin/holidays")).data.holidays.map((h) => h.date).join() === `${first},${second}`);

  // Cancelling the kept booking must not open a time on a closed day.
  await call(A, "PATCH", `/api/admin/bookings/${bookingId}`, { status: "cancelled" });
  check("cancelling the kept booking doesn't open its time", (await timesOn(first)).length === 0);

  // Saving the week plan, or the fixed schedule, can't open a holiday.
  const week = (await call(A, "GET", `/api/admin/schedule?week=${first}`)).data;
  const resaved = await call(A, "PUT", "/api/admin/schedule", { week: week.week, rows: week.rows });
  check("saving the week plan keeps the holidays closed", resaved.status === 200 && (await timesOn(first)).length === 0 && (await timesOn(second)).length === 0);
  const extra = await call(A, "POST", "/api/admin/slots", { providerId: "shah", officeId: "maryvale", dates: [second], times: ["6:10 am"] });
  check("an extra time can't be opened on a holiday", extra.status < 300 && (await timesOn(second)).length === 0, extra.text.slice(0, 120));

  check("the slots page shows the holidays", (await call(A, "GET", "/admin/slots")).text.includes("3 · Holidays"));

  // Rename, then move the second holiday to the third day.
  const renamed = await call(A, "PATCH", "/api/admin/holidays", { from: second, date: second, reason: "Staff training" });
  check("rename a holiday", renamed.status === 200 && renamed.data.holidays.find((h) => h.date === second)?.reason === "Staff training");
  const moved = await call(A, "PATCH", "/api/admin/holidays", { from: second, date: third, reason: "Staff training" });
  check(
    "move it: the new day closes, the old day opens again",
    moved.status === 200 && (await timesOn(third)).length === 0 && (await timesOn(second)).length === openSecond,
    `${moved.status} reopened=${moved.data?.reopened}`,
  );

  // Delete both: the days open again from the week plan.
  const removed = await call(A, "DELETE", "/api/admin/holidays", { date: first });
  check("delete a holiday: the day opens again", removed.status === 200 && (await timesOn(first)).length === openFirst, `${(await timesOn(first)).length} of ${openFirst}`);
  check("…its kept time is switched back on", (await db.collection("slots").countDocuments({ date: first, holidayClosed: true })) === 0);
  await call(A, "DELETE", "/api/admin/holidays", { date: third });
  check("deleting one that isn't there is refused", (await call(A, "DELETE", "/api/admin/holidays", { date: third })).status === 400);
  if (bookingId) await call(A, "DELETE", `/api/admin/bookings/${bookingId}`);
  // Saving it above made the week its own; it followed the fixed schedule before.
  if (!week.custom) await call(A, "PUT", "/api/admin/schedule", { week: week.week, reset: true });
}
