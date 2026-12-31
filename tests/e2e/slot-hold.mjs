// A picked time is kept for 10 minutes while the patient fills in the form:
// nobody else sees or books it, one time per person, the office isn't
// stopped, and an abandoned hold ends by itself. (On screen: booking-draft.mjs.)
import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { addDays, arizonaToday, bookingForm, jar, mondayOf } from "./lib.mjs";

export async function run({ call, check, db, admin }) {
  console.log("\n# A time held while the form is filled in");
  const A = jar();
  await call(A, "POST", "/api/admin/session", admin);
  const today = arizonaToday();
  const P = jar();
  let patient = null;
  for (const user of await db.collection("users").find({ demo: true }, { projection: { email: 1 }, sort: { _id: 1 } }).toArray()) {
    if ((await db.collection("bookings").countDocuments({ "patient.email": user.email, status: "confirmed", date: { $gte: today } })) > 0) continue;
    if ((await call(P, "POST", "/api/auth/session", { email: user.email, password: "Demo@2026" })).status === 200) {
      patient = user;
      break;
    }
  }
  check("a demo patient with nothing booked signs in", Boolean(patient));
  if (!patient) return;

  const day = addDays(mondayOf(today), 29);
  await call(A, "POST", "/api/admin/slots", { providerId: "denton", officeId: "arrowhead", dates: [day], times: ["6:05 am", "6:15 am", "6:25 am"] });
  const slots = db.collection("slots");
  const slot = Object.fromEntries(
    (await slots.find({ date: day, providerId: "denton", time: { $in: ["6:05 am", "6:15 am", "6:25 am"] } }).toArray()).map((doc) => [doc.time, doc._id.toString()]),
  );
  const [first, second, third] = ["6:05 am", "6:15 am", "6:25 am"].map((time) => slot[time]);
  const newId = () => randomBytes(16).toString("hex");
  const priya = newId();
  const maria = newId();
  const net = jar();
  const hold = (slotId, id, who = net, extra = {}) => call(who, "POST", "/api/slot-holds", { slotId, hold: id }, extra);
  const seen = async (id) => {
    const reply = await call(null, "GET", `/api/availability?start=${day}&days=1&provider=denton`, undefined, id ? { "x-booking-hold": id } : {});
    return { ids: reply.data.days[0].slots.map((item) => item.id), text: reply.text };
  };
  const doc = (id) => slots.findOne({ _id: new ObjectId(id) });
  const before = await doc(first);

  const held = await hold(first, priya);
  check("tapping a time holds it for 10 minutes", held.status === 200 && held.data.seconds === 600, held.text);
  const others = await seen(maria);
  check("…nobody else sees it", !others.ids.includes(first) && !(await seen()).ids.includes(first) && others.ids.includes(second));
  check("…the person holding it still does", (await seen(priya)).ids.includes(first));
  check("…who holds it is never sent out", !(await seen(priya)).text.includes(priya) && !(await call(A, "GET", `/api/admin/slots?from=${day}&to=${day}`)).text.includes(priya));
  const { holds, ...rest } = await doc(first);
  const { holds: none, ...was } = before;
  check("…and nothing else about the time changes", holds?.length === 1 && !none && JSON.stringify(rest) === JSON.stringify(was));
  check("someone else can't hold it too", (await hold(first, maria)).status === 409);

  const book = (slotId, id) =>
    call(P, "POST", "/api/bookings", bookingForm({
      slotId, ...(id ? { hold: id } : {}), reason: "OB-GYN Consultation", patientType: "new", insurance: null, lang: "en",
      patient: { email: patient.email, firstName: "Held", lastName: "Time", dob: "1991-04-04", sex: "Female", phone: "(623) 555-0142" },
    }));
  check("…nor book it", (await book(first)).status === 409 && (await book(first, maria)).status === 409 && (await doc(first)).booked === 0);

  await hold(second, priya);
  check("picking another time frees the first at once", (await seen(maria)).ids.includes(first) && !(await seen(maria)).ids.includes(second));
  const freed = await call(net, "DELETE", "/api/slot-holds", { hold: priya });
  check("closing the form frees it at once", freed.status === 204 && (await seen(maria)).ids.includes(second));

  // Left open and forgotten.
  await hold(first, priya);
  await slots.updateOne({ _id: new ObjectId(first) }, { $set: { "holds.0.until": new Date(Date.now() - 1000) } });
  check("an abandoned hold ends by itself", (await seen(maria)).ids.includes(first));
  check("…and the time can be held by the next person", (await hold(first, maria)).status === 200 && (await doc(first)).holds.length === 1);
  check("…the first one is then told it is gone", (await hold(first, priya)).status === 409);

  // Two people at the same moment; and a time with two seats.
  const rush = await Promise.all(Array.from({ length: 8 }, () => hold(third, newId(), jar())));
  check("eight people tapping one time together: exactly one gets it", rush.filter((reply) => reply.status === 200).length === 1, rush.map((reply) => reply.status).join(" "));
  await slots.updateOne({ _id: new ObjectId(third) }, { $set: { capacity: 2, holds: [] } });
  const pair = [];
  for (let i = 0; i < 3; i += 1) pair.push((await hold(third, newId(), jar())).status);
  check("a time with two seats can be held twice, not three times", pair.join() === "200,200,409", pair.join());

  // Booking it.
  const mine = await book(first, maria);
  const after = await doc(first);
  check("the person holding it books it", mine.status === 201 && after.booked === 1 && after.holds.length === 0, `${mine.status} ${mine.text.slice(0, 120)}`);
  check("…and a booked time can't be held", (await hold(first, priya)).status === 409);
  await call(P, "PATCH", `/api/my/bookings/${mine.data?.booking?.id}`, { status: "cancelled" });
  const noHold = await book(first);
  check("someone without a hold books an open time as before", noHold.status === 201, `${noHold.status}`);
  await call(P, "PATCH", `/api/my/bookings/${noHold.data?.booking?.id}`, { status: "cancelled" });

  await hold(second, priya);
  const staff = await call(A, "POST", "/api/doctor/bookings", {
    slotId: second, reason: "OB-GYN Consultation", patientType: "existing", insurance: null,
    patient: { email: "held.desk@example.com", firstName: "Desk", lastName: "Held", dob: "1988-08-08", sex: "Female", phone: "623 555 0177" },
  });
  check("the office can book a held time", staff.status === 201, `${staff.status} ${staff.text.slice(0, 120)}`);
  check("…never twice: the patient is told it is gone", (await book(second, priya)).status === 409 && (await doc(second)).booked === 1);
  await call(A, "PATCH", `/api/admin/bookings/${staff.data?.booking?.id}`, { status: "cancelled" });

  // Misuse.
  check("a made-up id or time is refused", (await hold(first, "x")).status === 400 && (await hold("nope", priya)).status === 400 && (await hold(first, { $ne: null })).status === 400);
  check("another website can't hold times", (await hold(first, newId(), jar(), { "sec-fetch-site": "cross-site" })).status === 403);
  const greedy = jar();
  let last = 0;
  for (let i = 0; i < 21; i += 1) last = (await hold(first, priya, greedy)).status;
  check("one computer can't keep holding times without end", last === 429, `${last}`);

  await slots.updateMany({ date: day }, { $unset: { holds: "" } });
}
