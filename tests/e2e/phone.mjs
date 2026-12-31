// Booking form: a required mobile phone, Female only. A test booking end to
// end — the front desk and the doctor see the phone — then it is cancelled.
import { ObjectId } from "mongodb";
import { addDays, arizonaToday, bookingForm, jar, mondayOf, TEST_ADDRESS } from "./lib.mjs";

export async function run({ call, check, db, admin, doctor }) {
  console.log("\n# Mobile phone on bookings");
  const A = jar();
  await call(A, "POST", "/api/admin/session", admin);
  const D = jar();
  await call(D, "POST", "/api/admin/session", doctor);

  // A demo patient with nothing upcoming who still signs in.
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

  const day = addDays(mondayOf(today), 28);
  await call(A, "POST", "/api/admin/slots", { providerId: "denton", officeId: "arrowhead", dates: [day], times: ["7:10 am", "7:20 am", "7:40 am"] });
  const slots = (await call(null, "GET", `/api/availability?start=${day}&days=1&provider=denton`)).data.days[0].slots;
  const slotAt = (time) => slots.find((slot) => slot.time === time && slot.providerId === "denton")?.id;
  const person = { email: patient.email, firstName: "Phone", lastName: "Tester", dob: "1991-04-04", sex: "Female" };
  const book = (patientFields, time = "7:10 am") =>
    call(P, "POST", "/api/bookings", bookingForm({ slotId: slotAt(time), reason: "OB-GYN Consultation", patientType: "new", insurance: null, patient: { ...person, ...patientFields }, lang: "en" }));

  const refused = await Promise.all([
    book({}),
    book({ phone: "12345" }),
    book({ phone: "(023) 555-0199" }),
    book({ phone: "call me" }),
    book({ phone: "623-555-0199", sex: "Male" }),
    book({ phone: "98765 43210", phoneCountry: "US" }),
  ]);
  check("no phone, a short or made-up number, a number from another country under the US, or Male is refused", refused.every((r) => r.status === 400), refused.map((r) => r.status).join(","));

  // Home address and a photo ID are required as well.
  const valid = { slotId: slotAt("7:10 am"), reason: "OB-GYN Consultation", patientType: "new", insurance: null, patient: { ...person, phone: "623 555 0199" }, lang: "en" };
  const noStreet = await call(P, "POST", "/api/bookings", bookingForm({ ...valid, patient: { ...valid.patient, address: { ...TEST_ADDRESS, street: "" } } }));
  check("no street address is refused", noStreet.status === 400 && noStreet.data?.field === "address", `${noStreet.status} ${noStreet.text.slice(0, 120)}`);
  const noZip = await call(P, "POST", "/api/bookings", bookingForm({ ...valid, patient: { ...valid.patient, address: { ...TEST_ADDRESS, zip: "" } } }));
  check("no ZIP code is refused", noZip.status === 400 && noZip.data?.field === "address");
  const noPhoto = await call(P, "POST", "/api/bookings", bookingForm(valid, { photo: false }));
  check("no photo ID is refused", noPhoto.status === 400 && noPhoto.data?.field === "idPhoto", `${noPhoto.status} ${noPhoto.text.slice(0, 120)}`);
  const notPicture = await call(P, "POST", "/api/bookings", bookingForm(valid, { photo: new Blob(["%PDF-1.4 not a picture at all"], { type: "image/png" }) }));
  check("a file that isn't a picture is refused as the photo ID", notPicture.status === 400 && notPicture.data?.field === "idPhoto");
  check("…and none of those took the time", (await db.collection("bookings").countDocuments({ slotId: new ObjectId(slotAt("7:10 am")) })) === 0);

  // Arrives from a Facebook ad link first: the booking notes the campaign.
  const landing = await call(P, "GET", "/?utm_source=facebook&utm_medium=paid&utm_campaign=E2E%20Test%20Campaign");
  check("an ad link's campaign is kept in our own cookie", (landing.headers.getSetCookie?.() ?? []).some((c) => c.startsWith("awsp_src=") && /httponly/i.test(c)));
  const booked = await book({ phone: "1 623.555.0199" });
  check("a patient books with a mobile phone number", booked.status === 201, `${booked.status} ${booked.text.slice(0, 160)}`);
  const id = booked.data?.booking?.id;
  const doc = id ? await db.collection("bookings").findOne({ _id: new ObjectId(id) }) : null;
  check("…saved in one tidy format with the booking", doc?.patient?.phone === "(623) 555-0199" && doc.patient.sex === "Female", JSON.stringify(doc?.patient));
  check("…and it notes the Meta ad campaign it came from", doc?.source?.channel === "meta" && doc.source.campaign === "E2E Test Campaign", JSON.stringify(doc?.source));
  check("…with the home address", doc?.patient?.address?.street === TEST_ADDRESS.street && doc.patient.address.unit === "Apt 5" && doc.patient.address.zip === "85031", JSON.stringify(doc?.patient?.address));
  const idFile = doc?.idPhotoId ? await db.collection("intake.files").findOne({ _id: new ObjectId(doc.idPhotoId) }) : null;
  check("…and the photo ID stored under this booking", idFile?.metadata?.bookingId === id, JSON.stringify(idFile?.metadata));
  check("the patient's copy of the booking doesn't carry the photo", Boolean(booked.data?.booking) && !("idPhotoId" in booked.data.booking));

  const detail = (await call(A, "GET", `/admin/bookings/${id}`)).text.replace(/<!-- -->/g, "");
  check("the front desk sees the home address and the photo ID on the booking", detail.includes("Home address") && detail.includes("4700 N 51st Ave, Apt 5") && detail.includes(`/api/admin/intake-files/${doc?.idPhotoId}`));
  check("…and can open the photo", (await call(A, "GET", `/api/admin/intake-files/${doc?.idPhotoId}`)).status === 200);
  check("…which the doctor of the visit can open too", (await call(D, "GET", `/api/admin/intake-files/${doc?.idPhotoId}`)).status === 200);
  check("…but a patient can't", (await call(P, "GET", `/api/admin/intake-files/${doc?.idPhotoId}`)).status !== 200);
  check("the front desk sees it on the booking, as a number to call", detail.includes("Mobile phone") && detail.includes("(623) 555-0199") && detail.includes('href="tel:+16235550199"'));
  check("…and in the bookings list", (await call(A, "GET", "/admin/bookings")).text.replace(/<!-- -->/g, "").includes("(623) 555-0199"));
  check("…tagged as a Meta ad there and on the booking page", (await call(A, "GET", "/admin/bookings")).text.includes("Meta ad") && detail.includes("E2E Test Campaign"));
  const panel = await call(D, "GET", `/api/doctor/bookings?provider=denton`);
  check("the doctor's own list has it too", (panel.data?.bookings ?? []).some((booking) => booking.id === id && booking.patient.phone === "(623) 555-0199"));

  // Staff booking (phone call, front desk) needs a number too.
  const staffBook = (phone) =>
    call(A, "POST", "/api/doctor/bookings", {
      slotId: slotAt("7:20 am"),
      reason: "OB-GYN Consultation",
      patientType: "existing",
      insurance: null,
      patient: { email: "front.desk.test@example.com", firstName: "Desk", lastName: "Booked", dob: "1988-08-08", sex: "Female", phone },
    });
  check("staff can't book without the patient's mobile phone", (await staffBook("")).status === 400);
  const staff = await staffBook("623 555 0177");
  check("…and with it, it is saved the same way", staff.status === 201 && staff.data.booking.patient.phone === "(623) 555-0177");

  // Cancel the test bookings.
  const cancelled = await call(P, "PATCH", `/api/my/bookings/${id}`, { status: "cancelled" });
  check("the test booking is cancelled", cancelled.status === 200 && (await db.collection("bookings").findOne({ _id: new ObjectId(id) }))?.status === "cancelled");

  // With that one cancelled, the patient may book again.
  const india = await book({ phone: "98765 43210", phoneCountry: "IN" }, "7:40 am");
  const indiaDoc = india.data?.booking?.id ? await db.collection("bookings").findOne({ _id: new ObjectId(india.data.booking.id) }) : null;
  check("an Indian mobile number, with India picked, is saved with +91", india.status === 201 && indiaDoc?.patient?.phone === "+91 98765 43210", `${india.status} ${indiaDoc?.patient?.phone}`);
  const indiaDetail = (await call(A, "GET", `/admin/bookings/${india.data?.booking?.id}`)).text;
  check("…and the front desk can call it", indiaDetail.includes('href="tel:+919876543210"'));
  if (india.data?.booking?.id) await call(P, "PATCH", `/api/my/bookings/${india.data.booking.id}`, { status: "cancelled" });
  // Cancelled, not just archived: only that gives the time back.
  if (staff.data?.booking?.id) await call(A, "PATCH", `/api/admin/bookings/${staff.data.booking.id}`, { status: "cancelled" });
}
