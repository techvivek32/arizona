// Admin → Archive: deleting a booking archives it. A visit still to come stays
// on — its time, reminders and the patient's link are kept until someone
// cancels it. Deleting a patient frees their times. Restore, or delete for
// good. The dashboard's booking counts never move — only "Open times" does.
import { ObjectId } from "mongodb";
import { addDays, arizonaToday, bookingForm, jar, manageToken, mondayOf, TEST_ADDRESS } from "./lib.mjs";

/** The dashboard's booking counts (Today, Next 7 days, Visits · last 30 days) — not "Open times". */
async function kpis(call, A) {
  const html = (await call(A, "GET", "/admin")).text.replace(/<!-- -->/g, "");
  return [...html.matchAll(/tracking-wide text-plum-soft">([^<]+)<\/p><p[^>]*text-\[2\.6rem\][^>]*>([^<]*)</g)]
    .filter((m) => !/^Open times/.test(m[1]))
    .map((m) => `${m[1]}: ${m[2].trim()}`)
    .join(" | ");
}

export async function run({ call, check, db, admin, doctor }) {
  console.log("\n# Archive");
  const A = jar();
  await call(A, "POST", "/api/admin/session", admin);
  const bookings = db.collection("bookings");
  const before = await kpis(call, A);
  check("the dashboard's booking counts can be read", before.split(" | ").length === 3, before);

  // ------------------------------------------------------------ a booking --
  const target = await bookings.findOne(
    { status: "confirmed", archivedAt: null, purgedAt: null, userId: { $ne: null }, date: { $gt: arizonaToday() } },
    { sort: { date: 1 } },
  );
  const id = target._id.toString();
  const seats = async () => (await db.collection("slots").findOne({ _id: target.slotId })).booked;
  const seatsBefore = await seats();

  const archived = await call(A, "DELETE", `/api/admin/bookings/${id}`);
  check("Delete moves a booking to the Archive", archived.status === 200 && archived.data.archived === true);
  check("…it leaves the bookings list", !(await call(A, "GET", "/api/admin/bookings")).data.bookings.some((b) => b.id === id));
  check("…and is listed in the Archive", (await call(A, "GET", "/api/admin/archive")).data.bookings.some((b) => b.id === id));
  check("…the dashboard's booking counts don't change", (await kpis(call, A)) === before, await kpis(call, A));
  // The visit is still on: nothing changes for the patient.
  const link = `/appointment/${manageToken(id)}`;
  const invalid = async () => (await call(null, "GET", link)).text.includes("This link isn&#x27;t valid");
  const timeOpen = async () =>
    (await call(null, "GET", `/api/availability?start=${target.date}&days=1`)).data.days[0].slots.some((slot) => slot.id === target.slotId.toString());
  check("…its time stays booked: nobody else can take it", archived.data.kept === true && (await seats()) === seatsBefore && !(await timeOpen()));
  check("…the patient's appointment link still opens it", !(await invalid()));
  const V = jar();
  await call(V, "POST", "/api/auth/session", { email: target.patient.email, password: "Demo@2026" });
  const mine = (await call(V, "GET", "/api/my/bookings")).data.bookings?.find((b) => b.id === id);
  check(
    "…it stays in the patient's My bookings, without saying the office archived it",
    mine?.status === "confirmed" && !mine.archivedAt && !("archivedBy" in mine) && !("keptVisit" in mine),
    JSON.stringify(mine)?.slice(0, 120),
  );
  const other = await db.collection("slots").findOne({ date: { $gt: arizonaToday() }, booked: 0, active: true });
  const second = await call(V, "POST", "/api/bookings", bookingForm({
    slotId: other._id.toString(),
    reason: "OB-GYN Consultation",
    patientType: "existing",
    insurance: null,
    patient: { email: target.patient.email, firstName: "Second", lastName: "Visit", dob: "1990-01-01", sex: "Female", phone: "(623) 555-0142", address: TEST_ADDRESS },
  }));
  check("…so they can't book a second visit meanwhile", second.status === 409 && second.data.code === "already-booked", `${second.status} ${second.text.slice(0, 80)}`);
  await bookings.updateOne({ _id: target._id }, { $set: { date: addDays(arizonaToday(), 1) }, $unset: { reminders: "" } });
  const cron = await call(null, "GET", "/api/cron/reminders", undefined, { authorization: `Bearer ${process.env.E2E_CRON_SECRET}` });
  check("…and they still get the reminder", cron.status === 200 && Boolean((await bookings.findOne({ _id: target._id })).reminders?.oneDay), cron.text.slice(0, 120));
  await bookings.updateOne({ _id: target._id }, { $set: { date: target.date } });
  const archivePage = (await call(A, "GET", "/admin/archive")).text;
  check("…the Archive marks it as still booked, with a way to cancel", archivePage.includes("Time still booked") && archivePage.includes("Cancel visit"));
  check("…the Archive page opens", (await call(A, "GET", "/admin/archive")).text.includes("Delete permanently"));
  check("…and the booking's own page says it is archived", (await call(A, "GET", `/admin/bookings/${id}`)).text.includes("This booking is in the Archive"));

  // One archived before this rule had given its time back: it stays that way,
  // and if someone else takes the time meanwhile it can't be restored.
  await bookings.updateOne({ _id: target._id }, { $unset: { keptVisit: "" } });
  await db.collection("slots").updateOne({ _id: target.slotId }, { $inc: { booked: -1 } });
  check("a booking archived before this rule is left as it was: link closed, time open", (await invalid()) && (await timeOpen()));
  const slot = await db.collection("slots").findOne({ _id: target.slotId });
  await db.collection("slots").updateOne({ _id: slot._id }, { $set: { booked: slot.capacity } });
  const blocked = await call(A, "POST", "/api/admin/archive", { kind: "bookings", action: "restore", ids: [id] });
  check(
    "Restore is refused when the time was booked meanwhile — it stays in the Archive",
    blocked.status === 200 && blocked.data.count === 0 && blocked.data.skipped?.includes(id) &&
      (await call(A, "GET", "/api/admin/archive")).data.bookings.some((b) => b.id === id),
  );
  await db.collection("slots").updateOne({ _id: slot._id }, { $set: { booked: slot.booked } });

  const restored = await call(A, "POST", "/api/admin/archive", { kind: "bookings", action: "restore", ids: [id] });
  check(
    "Restore puts it back in the list",
    restored.status === 200 && restored.data.count === 1 && (await call(A, "GET", "/api/admin/bookings")).data.bookings.some((b) => b.id === id),
  );
  check("…and takes its time back", (await seats()) === seatsBefore);
  check("…booking counts still the same", (await kpis(call, A)) === before);

  await call(A, "DELETE", `/api/admin/bookings/${id}`);
  await call(A, "POST", "/api/admin/archive", { kind: "bookings", action: "restore", ids: [id] });
  check("restoring a visit that kept its time doesn't count it twice", (await seats()) === seatsBefore && !("keptVisit" in (await bookings.findOne({ _id: target._id }))));

  await call(A, "DELETE", `/api/admin/bookings/${id}`);
  const live = (await call(A, "GET", "/api/admin/bookings")).data.bookings[0];
  check(
    "only archived bookings can be deleted for good",
    (await call(A, "POST", "/api/admin/archive", { kind: "bookings", action: "delete", ids: [live.id] })).data.count === 0 &&
      (await call(A, "GET", "/api/admin/bookings")).data.bookings.some((b) => b.id === live.id),
  );
  const purged = await call(A, "POST", "/api/admin/archive", { kind: "bookings", action: "delete", ids: [id] });
  const doc = await bookings.findOne({ _id: target._id });
  check(
    "Delete permanently erases the patient's details",
    purged.status === 200 && purged.data.count === 1 && Boolean(doc.purgedAt) && doc.patient.firstName === "" && doc.patient.email === "" && doc.reason === "" && !doc.userId,
    JSON.stringify(doc.patient),
  );
  check("…keeps only what the dashboard counts", doc.date === target.date && doc.time === target.time && doc.status === target.status && doc.providerId === target.providerId);
  check("…the dashboard's booking counts are still the same", (await kpis(call, A)) === before, await kpis(call, A));
  check("…and frees the time it still held", (await seats()) === seatsBefore - 1);
  check(
    "…it's gone from the Archive and can't be opened",
    !(await call(A, "GET", "/api/admin/archive")).data.bookings.some((b) => b.id === id) && (await call(A, "GET", `/admin/bookings/${id}`)).status === 404,
  );

  // ------------------------------------------------------------ a patient --
  const user = (await db.collection("users").find({ demo: true }).sort({ _id: -1 }).limit(1).toArray())[0];
  const userId = user._id.toString();
  const P = jar();
  const signIn = (cookies) => call(cookies, "POST", "/api/auth/session", { email: user.email, password: "Demo@2026" });
  check("a demo patient can sign in", (await signIn(P)).status === 200);
  const theirs = await bookings.countDocuments({ archivedAt: null, purgedAt: null, $or: [{ userId: user._id }, { "patient.email": user.email }] });
  const confirmedTheirs = await bookings.countDocuments({ archivedAt: null, purgedAt: null, status: "confirmed", $or: [{ userId: user._id }, { "patient.email": user.email }] });

  const gone = await call(A, "DELETE", `/api/admin/users/${userId}`);
  check(
    "Delete patient moves them to the Archive with their bookings, freeing their times",
    gone.status === 200 && gone.data.archived === true && gone.data.archivedBookings === theirs && gone.data.freedSlots === confirmedTheirs,
    JSON.stringify(gone.data),
  );
  check("…their session ends at once", (await call(P, "GET", "/api/my/bookings")).status === 401);
  check("…they can't sign in", (await signIn(jar())).status === 401);
  const people = (await call(A, "GET", "/api/admin/users")).data.users;
  const guestEmails = (await db.collection("bookings").distinct("patient.email", { userId: null, purgedAt: null })).filter(Boolean);
  const listed = new Set(people.map((u) => u.email.toLowerCase()));
  const hidden = new Set((await db.collection("users").distinct("email", { archivedAt: { $ne: null } })).map((e) => e.toLowerCase()));
  const missing = guestEmails.filter((e) => !listed.has(e.toLowerCase()) && !hidden.has(e.toLowerCase()));
  check("the patient list has everyone who booked, guests and archived visits too", guestEmails.length > 0 && missing.length === 0, `${missing.length} of ${guestEmails.length} missing`);
  check("…they leave the patient list", !(await call(A, "GET", "/api/admin/users")).data.users.some((u) => u.id === userId));
  const inArchive = (await call(A, "GET", "/api/admin/archive")).data.patients.find((p) => p.id === userId);
  check("…and are in the Archive", Boolean(inArchive) && inArchive.bookings === theirs);
  check("…the dashboard's booking counts don't change", (await kpis(call, A)) === before);

  await call(A, "POST", "/api/admin/archive", { kind: "patients", action: "restore", ids: [userId] });
  check("Restore lets them sign in again, with their bookings back", (await signIn(jar())).status === 200 &&
    (await bookings.countDocuments({ archivedAt: null, purgedAt: null, $or: [{ userId: user._id }, { "patient.email": user.email }] })) === theirs);

  await call(A, "DELETE", `/api/admin/users/${userId}`);

  // While they're archived, the office books a visit under the same email.
  const day = addDays(mondayOf(arizonaToday()), 28);
  await call(A, "POST", "/api/admin/slots", { providerId: "denton", officeId: "maryvale", dates: [day], times: ["7:15 am"] });
  const open = (await call(null, "GET", `/api/availability?start=${day}&days=1&provider=denton`)).data.days[0].slots.find(
    (item) => item.time === "7:15 am" && item.providerId === "denton",
  );
  const later = await call(A, "POST", "/api/doctor/bookings", {
    slotId: open?.id,
    reason: "OB-GYN Consultation",
    patient: { email: user.email, firstName: "Later", lastName: "Visit", dob: "1990-01-01", sex: "Female", phone: "(623) 555-0177" },
  });
  check(
    "a new booking under an archived patient's email isn't tied to the archived account",
    later.status === 201 && later.data.booking.userId === null,
    later.text.slice(0, 160),
  );

  const erase = await call(A, "POST", "/api/admin/archive", { kind: "patients", action: "delete", ids: [userId] });
  check("Delete patient permanently removes the account", erase.status === 200 && erase.data.count === 1 && !(await db.collection("users").findOne({ _id: user._id })));
  check(
    "…erases their bookings' details and their chats",
    // (Except the visit booked after the archive — checked just below.)
    (await bookings.countDocuments({
      purgedAt: null,
      _id: { $ne: later.data?.booking ? new ObjectId(later.data.booking.id) : null },
      $or: [{ userId: user._id }, { "patient.email": user.email }],
    })) === 0 &&
      (await db.collection("chat_conversations").countDocuments({ userId: user._id })) === 0,
  );
  check("…and the dashboard's booking counts are still the same", (await kpis(call, A)) === before, await kpis(call, A));
  const kept = later.data?.booking ? await bookings.findOne({ _id: new ObjectId(later.data.booking.id) }) : null;
  check("…while the visit booked after the archive is kept, untouched", Boolean(kept) && !kept.purgedAt && !kept.archivedAt && kept.patient.firstName === "Later");

  // ---------------------------------------------------------------- races --
  // (After the dashboard checks: a cancel here changes the counts on purpose.)
  const race = await bookings.findOne(
    { status: "confirmed", archivedAt: null, purgedAt: null, date: { $gt: arizonaToday() }, "patient.email": { $ne: user.email } },
    { sort: { date: 1 } },
  );
  const raceSeats = async () => (await db.collection("slots").findOne({ _id: race.slotId })).booked;
  const seats0 = await raceSeats();
  // Cancelling a visit archived early frees its time, once.
  await call(A, "DELETE", `/api/admin/bookings/${race._id}`);
  const cancelled = await call(A, "PATCH", `/api/admin/bookings/${race._id}`, { status: "cancelled" });
  await call(A, "PATCH", `/api/admin/bookings/${race._id}`, { status: "cancelled" });
  check("Cancel visit in the Archive frees the time, once", cancelled.status === 200 && (await raceSeats()) === seats0 - 1);
  check("…it can't be un-cancelled from there", (await call(A, "PATCH", `/api/admin/bookings/${race._id}`, { status: "confirmed" })).status === 404);
  await call(A, "POST", "/api/admin/archive", { kind: "bookings", action: "restore", ids: [race._id.toString()] });
  await call(A, "PATCH", `/api/admin/bookings/${race._id}`, { status: "confirmed" });
  check("…restore, then un-cancel: the time is held again", (await raceSeats()) === seats0);
  await Promise.all([
    call(A, "DELETE", `/api/admin/bookings/${race._id}`),
    call(A, "PATCH", `/api/admin/bookings/${race._id}`, { status: "cancelled" }),
  ]);
  check("archive and cancel at the same moment give the seat back only once", (await raceSeats()) === seats0 - 1, `${seats0} → ${await raceSeats()}`);
  if (!(await bookings.findOne({ _id: race._id })).archivedAt) await call(A, "DELETE", `/api/admin/bookings/${race._id}`);
  const twice = await Promise.all(
    [1, 2].map(() => call(A, "POST", "/api/admin/archive", { kind: "bookings", action: "delete", ids: [race._id.toString()] })),
  );
  check(
    "two permanent deletes at the same moment count once, and leave the seat alone",
    twice.reduce((n, r) => n + (r.data?.count ?? 0), 0) === 1 && (await raceSeats()) === seats0 - 1,
  );

  // ------------------------------------------------------------- who can --
  const D = jar();
  await call(D, "POST", "/api/admin/session", doctor);
  check("doctors can't see or use the Archive", (await call(D, "GET", "/api/admin/archive")).status === 403 && (await call(D, "POST", "/api/admin/archive", { kind: "bookings", action: "delete", ids: [id] })).status === 403);
}
