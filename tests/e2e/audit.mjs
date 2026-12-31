// Activity log: who opened or changed patient records, and staff sign-ins.
// Entries carry the staff member and the record id, never patient details.
import { png } from "./doctors.mjs";
import { arizonaToday, jar, manageToken } from "./lib.mjs";

export async function run({ call, check, db, admin, doctor }) {
  console.log("\n# Activity log");
  const log = db.collection("audit_log");
  const latest = (filter) => log.findOne(filter, { sort: { at: -1 } });
  const A = jar();
  await call(A, "POST", "/api/admin/session", admin);
  const adminDoc = await db.collection("admins").findOne({ email: admin.email });
  const adminId = adminDoc._id.toString();

  check("a staff sign-in is recorded", Boolean(await latest({ action: "staff.signin", "actor.id": adminId })));
  const since = new Date();
  await call(jar(), "POST", "/api/admin/session", { email: admin.email, password: "not-the-password" });
  check("…and a failed one, against that staff address", Boolean(await latest({ action: "staff.signin_failed", "target.id": admin.email, at: { $gte: since } })));
  await call(jar(), "POST", "/api/admin/session", { email: `made-up.${Date.now()}@e2e.test`, password: "nope" });
  check("…but not made-up addresses (they'd only fill the log)", !(await latest({ action: "staff.signin_failed", "target.id": /made-up\./ })));

  // Opening a booking.
  const booking = await db.collection("bookings").findOne(
    { status: "confirmed", archivedAt: null, purgedAt: null, providerId: "denton", date: { $gt: arizonaToday() } },
    { sort: { date: 1 } },
  );
  const id = booking._id.toString();
  await call(A, "GET", `/admin/bookings/${id}`);
  const viewed = await latest({ action: "booking.view", "target.id": id, "actor.id": adminId });
  check("an admin opening a booking is recorded, with who and from where", Boolean(viewed) && viewed.actor.role === "admin" && typeof viewed.ip === "string");
  const D = jar();
  await call(D, "POST", "/api/admin/session", doctor);
  await call(D, "GET", `/admin/doctor/bookings/${id}`);
  check("…and a provider opening their patient's booking", Boolean(await latest({ action: "booking.view", "target.id": id, "actor.role": "provider" })));
  await call(A, "GET", "/admin/bookings");
  check("…and the bookings list", Boolean(await latest({ action: "bookings.list", "actor.id": adminId })));

  // Changing it.
  await call(A, "PATCH", `/api/admin/bookings/${id}`, { status: "cancelled" });
  await call(A, "PATCH", `/api/admin/bookings/${id}`, { status: "confirmed" });
  const changed = await latest({ action: "booking.status", "target.id": id });
  check("a status change is recorded with the new status", Boolean(changed) && changed.detail === "confirmed");

  // A check-in photo: the patient uploads one, staff open it.
  const form = new FormData();
  form.set("phone", "(623) 555-0123");
  form.set("street", "2 Audit St");
  form.set("attest", "yes");
  form.set("photoId", new File([png()], "id.png", { type: "image/png" }));
  const upload = await call(null, "POST", `/api/appointments/${manageToken(id)}/intake`, form);
  const photoId = (await db.collection("bookings").findOne({ _id: booking._id })).intake?.photoIdId;
  const photo = photoId ? await call(A, "GET", `/api/admin/intake-files/${photoId}`) : null;
  check(
    "opening a check-in photo is recorded against its booking",
    photo?.status === 200 && Boolean(await latest({ action: "photo.view", "target.id": id })),
    `${photoId ? photo?.status : `no photo saved: ${upload.status} ${upload.text.slice(0, 160)}`}`,
  );

  // A chat: opening is recorded, the polls after it are not.
  const chat = await db.collection("chat_conversations").findOne({});
  if (chat) {
    const chatId = chat._id.toString();
    await call(A, "GET", `/api/doctor/chats/${chatId}`);
    const opened = await log.countDocuments({ action: "chat.open", "target.id": chatId });
    await call(A, "GET", `/api/doctor/chats/${chatId}?after=${encodeURIComponent(new Date().toISOString())}`);
    check(
      "opening a patient chat is recorded; the polls that follow aren't",
      opened >= 1 && (await log.countDocuments({ action: "chat.open", "target.id": chatId })) === opened,
    );
  }

  // Appointment slots and holidays: who opened or closed what.
  const day = `${Number(arizonaToday().slice(0, 4)) + 1}-07-04`;
  const said = async (action) => (await latest({ action, "actor.id": adminId, at: { $gte: since } }))?.detail ?? "";
  await call(A, "POST", "/api/admin/holidays", { date: day, reason: "Audit day" });
  check("adding a holiday is recorded with the day and reason", /Jul 4, \d{4}: Audit day$/.test(await said("holiday.add")), await said("holiday.add"));
  await call(A, "PATCH", "/api/admin/holidays", { from: day, date: day.replace("-04", "-05"), reason: "Audit day" });
  check("…moving it, from and to", /Jul 4, \d{4} → .*Jul 5, \d{4}/.test(await said("holiday.change")), await said("holiday.change"));
  await call(A, "DELETE", "/api/admin/holidays", { date: day.replace("-04", "-05") });
  check("…and deleting it", /Jul 5/.test(await said("holiday.delete")), await said("holiday.delete"));
  const refusedBefore = await log.countDocuments({ action: "holiday.add" });
  await call(A, "POST", "/api/admin/holidays", { date: "2020-01-01" });
  check("a refused holiday isn't recorded", (await log.countDocuments({ action: "holiday.add" })) === refusedBefore);
  const made = await call(A, "POST", "/api/admin/slots", { dates: [day], times: ["6:10 am"], providerId: "denton", officeId: "maryvale" });
  check("adding times is recorded with the provider and office", made.status === 201 && /Denton.*Maryvale: .*Jul 4.*\(1 added\)/.test(await said("slot.add")), await said("slot.add"));
  const slotId = (await db.collection("slots").findOne({ date: day, time: "6:10 am" }))?._id.toString();
  await call(A, "PATCH", `/api/admin/slots/${slotId}`, { active: false });
  check("…switching one off", /Jul 4, \d{4}, 6:10 am: .*Denton/.test(await said("slot.off")), await said("slot.off"));
  await call(A, "DELETE", `/api/admin/slots/${slotId}`);
  check("…and deleting it", /6:10 am/.test(await said("slot.delete")), await said("slot.delete"));
  await call(A, "PUT", "/api/admin/schedule", { week: day, rows: [{ weekday: 2, officeId: "maryvale", providerId: "denton", times: ["8:00 am"] }] });
  check("saving a week plan is recorded with its open days", /: open Tue$/.test(await said("schedule.week")), await said("schedule.week"));
  await call(A, "PUT", "/api/admin/schedule", { week: day, reset: true });
  check("…and putting the fixed schedule back", /fixed schedule$/.test(await said("schedule.week")), await said("schedule.week"));
  const everything = (await call(A, "GET", "/admin/activity")).text;
  check("the Activity log page shows them", everything.includes("Added a holiday (day closed)") && everything.includes("Saved a week plan"));

  // No patient details in the log.
  const entries = JSON.stringify(await log.find({ "target.id": id }).toArray());
  check(
    "entries hold no patient details (name, email, reason)",
    !entries.includes(booking.patient.email) && !entries.includes(booking.patient.lastName) && !entries.includes(booking.reason),
  );

  // The page.
  const page = (await call(A, "GET", `/admin/activity?target=${id}`)).text;
  check("the Activity log page opens, filtered to one record", page.includes("Activity log") && page.includes("Changed a booking&#x27;s status"));
  check("…and the booking page links to it", (await call(A, "GET", `/admin/bookings/${id}`)).text.includes(`/admin/activity?target=${id}`));
  const doctorView = await call(D, "GET", "/admin/activity");
  check("doctors can't open the Activity log", doctorView.status !== 200 || !doctorView.text.includes("Who looked at or changed patient records"));
}
