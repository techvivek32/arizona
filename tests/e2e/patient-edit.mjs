// One upcoming appointment at a time, the patient changing their booking
// details, the "Updated" label in Admin, cancelling by either side, and the
// office's email notices (which never name the patient).
import { ObjectId } from "mongodb";
import { addDays, arizonaToday, bookingForm, codeFor, jar, mailTo, mondayOf, TEST_ADDRESS } from "./lib.mjs";

const OFFICE = "info@example.com"; // SMTP_FROM in run.mjs — the practice's own inbox

export async function run({ call, check, db, admin, mailDir }) {
  console.log("\n# One appointment at a time, patient edits, office emails");
  const A = jar();
  await call(A, "POST", "/api/admin/session", admin);

  // A demo patient with nothing upcoming who still signs in.
  const today = arizonaToday();
  const P = jar();
  let patient = null;
  for (const user of await db.collection("users").find({ demo: true }, { projection: { email: 1 }, sort: { _id: 1 } }).skip(5).toArray()) {
    if ((await db.collection("bookings").countDocuments({ "patient.email": user.email, status: "confirmed", date: { $gte: today } })) > 0) continue;
    if ((await call(P, "POST", "/api/auth/session", { email: user.email, password: "Demo@2026" })).status === 200) {
      patient = user;
      break;
    }
  }
  check("a demo patient with nothing booked signs in", Boolean(patient));
  if (!patient) return;

  const day = addDays(mondayOf(today), 35);
  await call(A, "POST", "/api/admin/slots", { providerId: "denton", officeId: "maryvale", dates: [day], times: ["7:05 am", "7:25 am", "7:35 am", "7:55 am"] });
  const slots = (await call(null, "GET", `/api/availability?start=${day}&days=1&provider=denton`)).data.days[0].slots;
  const slotAt = (time) => slots.find((slot) => slot.time === time && slot.providerId === "denton")?.id;
  const person = { email: patient.email, firstName: "Edith", lastName: "Editorova", dob: "1987-06-15", sex: "Female", phone: "(623) 555-0161" };
  const body = (time, extra = {}) => ({
    slotId: slotAt(time),
    reason: "OB-GYN Consultation",
    reasonNote: "Private note for the doctor",
    patientType: "new",
    insurance: null,
    patient: person,
    lang: "en",
    ...extra,
  });

  // ---- Booking: the office hears about it, without who or why.
  let since = Date.now();
  const first = await call(P, "POST", "/api/bookings", bookingForm(body("7:05 am")));
  check("the patient books online", first.status === 201, `${first.status} ${first.text.slice(0, 160)}`);
  const id = first.data?.booking?.id;
  const [bookedMail] = await mailTo(mailDir, OFFICE, "New online booking", since);
  check("the office gets a 'New online booking' email", Boolean(bookedMail));
  const leaks = (mail) =>
    ["Edith", "Editorova", patient.email, "1987", "555-0161", "Private note", TEST_ADDRESS.street, "OB-GYN"].filter((secret) => mail?.raw.includes(secret));
  check("…with when, where and an Admin link — and nothing about the patient", Boolean(bookedMail) && bookedMail.body.includes(`/admin/bookings/${id}`) && bookedMail.body.includes("7:05 AM") && leaks(bookedMail).length === 0, leaks(bookedMail).join(","));

  // ---- A second booking while that one is upcoming is refused.
  const second = await call(P, "POST", "/api/bookings", bookingForm(body("7:25 am")));
  check("a second online booking is refused while the first is upcoming", second.status === 409 && second.data?.code === "already-booked", `${second.status} ${second.text.slice(0, 160)}`);
  check("…the reply names the visit they have and links to it", (second.data?.existing?.label ?? "").includes("7:05 AM") && second.data?.existing?.manageToken?.startsWith(`${id}.`));
  check("…and the second time stays open", (await db.collection("bookings").countDocuments({ slotId: new ObjectId(slotAt("7:25 am")) })) === 0);
  const spanish = await call(P, "POST", "/api/bookings", bookingForm(body("7:25 am", { lang: "es" })));
  check("…in Spanish too", spanish.status === 409 && (spanish.data?.error ?? "").startsWith("Su cita es el"));

  // The same email as a guest (code-verified) is refused the same way.
  {
    const G = jar();
    const before = Date.now();
    await call(G, "POST", "/api/auth/otp", { email: patient.email, purpose: "booking" });
    const { code } = await codeFor(mailDir, patient.email, before - 1);
    const verified = await call(G, "PUT", "/api/auth/otp", { email: patient.email, code });
    const guest = await call(G, "POST", "/api/bookings", bookingForm(body("7:25 am")));
    check("a guest with the same email is refused once the code is confirmed", verified.status === 200 && guest.status === 409 && guest.data?.code === "already-booked", `${verified.status} ${guest.status}`);
  }

  // Staff can still book a second visit (a follow-up the doctor asked for).
  const staffBooked = await call(A, "POST", "/api/doctor/bookings", { ...body("7:55 am"), patient: { ...person, email: patient.email } });
  check("the front desk can still book a second visit for the same patient", staffBooked.status === 201, `${staffBooked.status}`);
  // Cancelled, not just archived: only that gives the time back.
  if (staffBooked.data?.booking?.id) await call(A, "PATCH", `/api/admin/bookings/${staffBooked.data.booking.id}`, { status: "cancelled" });

  // ---- Edit details.
  const page = (await call(P, "GET", `/my-bookings/appointments/${id}/edit`)).text.replace(/<!-- -->/g, "");
  check("the patient's edit page opens with their details", page.includes("Edit appointment details") && page.includes("Editorova") && page.includes("Save changes"));
  const overview = (await call(P, "GET", "/my-bookings/appointments")).text;
  check("My bookings links to it", overview.includes(`/my-bookings/appointments/${id}/edit`));
  // The provider's own visit reasons, from the reason dropdown on the page.
  const reasonSelect = page.slice(page.indexOf('id="edit-reason"'), page.indexOf("</select>", page.indexOf('id="edit-reason"')));
  const reasons = [...reasonSelect.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&")).filter((r) => r !== "OB-GYN Consultation");
  const newReason = reasons[0];
  check("the reason dropdown offers this provider's visit reasons", reasons.length > 0, `${reasons.length}`);

  const editBody = (extra = {}) => ({
    reason: "OB-GYN Consultation",
    reasonNote: "Private note for the doctor",
    insurance: null,
    patient: { firstName: "Edith", lastName: "Editorova", dob: "1987-06-15", phone: "(623) 555-0161", phoneCountry: "US", address: TEST_ADDRESS },
    ...extra,
  });
  const put = (j, bookingId, data, photo = false) => call(j, "PUT", `/api/my/bookings/${bookingId}`, bookingForm(data, { photo }));

  check("signed out, editing is refused", (await put(jar(), id, editBody())).status === 401);
  const other = await db.collection("bookings").findOne({ status: "confirmed", date: { $gt: today }, "patient.email": { $ne: patient.email } });
  check("another patient's booking can't be edited", (await put(P, other._id.toString(), editBody())).status === 404);
  const badZip = await put(P, id, editBody({ patient: { ...editBody().patient, address: { ...TEST_ADDRESS, zip: "" } } }));
  check("an address without a ZIP is refused", badZip.status === 400 && badZip.data?.field === "address");
  const badPhone = await put(P, id, editBody({ patient: { ...editBody().patient, phone: "12345" } }));
  check("a made-up phone number is refused", badPhone.status === 400 && badPhone.data?.field === "phone");
  const badDob = await put(P, id, editBody({ patient: { ...editBody().patient, dob: "2999-01-01" } }));
  check("a date of birth in the future is refused", badDob.status === 400 && badDob.data?.field === "dob");
  const badReason = await put(P, id, editBody({ reason: "Not A Real Visit Reason" }));
  check("a visit reason the provider doesn't take is refused", badReason.status === 400 && badReason.data?.field === "reason");
  const nothing = await put(P, id, editBody());
  check("saving with nothing changed changes nothing", nothing.status === 200 && Array.isArray(nothing.data?.changed) && nothing.data.changed.length === 0);
  check("…and no 'Updated' mark", !(await db.collection("bookings").findOne({ _id: new ObjectId(id) }))?.patientUpdatedAt);

  const oldPhoto = (await db.collection("bookings").findOne({ _id: new ObjectId(id) }))?.idPhotoId;
  since = Date.now();
  const edited = await put(
    P,
    id,
    editBody({
      reason: newReason,
      reasonNote: "Updated private note",
      insurance: { carrier: "Cigna", plan: "PPO" },
      patient: { firstName: "Edith", lastName: "Editorova-Ruiz", dob: "1987-06-16", phone: "602 555 0188", phoneCountry: "US", address: { street: "99 E Changed Rd", city: "Mesa", state: "AZ", zip: "85201" } },
    }),
    true,
  );
  check("the patient saves new details and a new photo ID", edited.status === 200, `${edited.status} ${edited.text.slice(0, 160)}`);
  const want = ["Name", "Date of birth", "Mobile phone", "Home address", "Photo ID", "Reason for appointment", "Appointment note", "Insurance"];
  check("…the reply lists every field that changed", want.every((field) => edited.data?.changed?.includes(field)), JSON.stringify(edited.data?.changed));
  const doc = await db.collection("bookings").findOne({ _id: new ObjectId(id) });
  check(
    "…all saved on the booking",
    doc?.patient?.lastName === "Editorova-Ruiz" && doc.patient.dob === "1987-06-16" && doc.patient.phone === "(602) 555-0188" && doc.patient.address?.city === "Mesa" && doc.reason === newReason && doc.reasonNote === "Updated private note" && doc.insurance?.carrier === "Cigna",
    JSON.stringify({ patient: doc?.patient, reason: doc?.reason, insurance: doc?.insurance }),
  );
  check("…the time and provider didn't move", doc?.slotId?.toString() === slotAt("7:05 am") && doc.providerId === "denton" && doc.status === "confirmed");
  check("…marked as updated by the patient, with which fields", Boolean(doc?.patientUpdatedAt) && doc.patientUpdates?.at(-1)?.fields?.includes("Home address"));
  check("…the patient's email can't be changed this way", doc?.patient?.email === patient.email);
  const newFile = doc?.idPhotoId ? await db.collection("intake.files").findOne({ _id: new ObjectId(doc.idPhotoId) }) : null;
  check("…the new photo ID replaced the old one", Boolean(newFile) && doc.idPhotoId !== oldPhoto && newFile.metadata?.bookingId === id && !(await db.collection("intake.files").findOne({ _id: new ObjectId(oldPhoto) })));
  check("…and the reply doesn't carry the photo", Boolean(edited.data?.booking) && !("idPhotoId" in edited.data.booking));

  const [updatedMail] = await mailTo(mailDir, OFFICE, "Patient updated their booking details", since);
  check("the office gets an 'updated' email naming the changed fields", Boolean(updatedMail) && updatedMail.body.includes("Changed: Name, Date of birth, Mobile phone, Home address, Photo ID"));
  const leaks2 = ["Editorova", "Changed Rd", "Mesa", "555-0188", "Updated private note", "Cigna", newReason].filter((secret) => updatedMail?.raw.includes(secret));
  check("…but not the new values", Boolean(updatedMail) && leaks2.length === 0, leaks2.join(","));

  const list = (await call(A, "GET", "/admin/bookings")).text.replace(/<!-- -->/g, "");
  check("the bookings list marks it 'Updated'", list.includes("Editorova-Ruiz") && />Updated</.test(list));
  const detail = (await call(A, "GET", `/admin/bookings/${id}`)).text.replace(/<!-- -->/g, "");
  check("the booking page says the patient changed it, when and what", detail.includes("The patient changed details on this booking") && detail.includes("changed: Name, Date of birth"));
  check("…and shows the new details", detail.includes("99 E Changed Rd") && detail.includes("06-16-1987") && detail.includes("Updated private note") && detail.includes(`/api/admin/intake-files/${doc?.idPhotoId}`));

  // ---- The patient cancels: the office hears, the time opens, no more edits.
  since = Date.now();
  const cancelled = await call(P, "PATCH", `/api/my/bookings/${id}`, { status: "cancelled" });
  check("the patient cancels", cancelled.status === 200 && cancelled.data?.booking?.status === "cancelled");
  const [cancelMail] = await mailTo(mailDir, OFFICE, "Appointment cancelled by the patient", since);
  check("…the office gets a 'cancelled by the patient' email", Boolean(cancelMail) && cancelMail.body.includes(`/admin/bookings/${id}`) && leaks(cancelMail).length === 0);
  check("…a cancelled visit can't be edited", (await put(P, id, editBody({ reasonNote: "again" }))).status === 409);
  const kept = await db.collection("bookings").findOne({ _id: new ObjectId(id) });
  check("…and it stays in Admin's bookings as Cancelled (not archived)", kept?.status === "cancelled" && !kept.archivedAt && (await call(A, "GET", `/admin/bookings/${id}`)).status === 200);

  // ---- With nothing upcoming the patient can book again; staff cancel it.
  since = Date.now();
  const again = await call(P, "POST", "/api/bookings", bookingForm(body("7:35 am")));
  check("after cancelling, the patient can book again", again.status === 201, `${again.status}`);
  const againId = again.data?.booking?.id;
  const staffCancel = await call(A, "PATCH", `/api/admin/bookings/${againId}`, { status: "cancelled" });
  check("the front desk cancels it from Admin", staffCancel.status === 200 && staffCancel.data?.booking?.status === "cancelled");
  const [patientMail] = await mailTo(mailDir, patient.email, "is cancelled", since);
  check("…the patient is emailed that it was cancelled", Boolean(patientMail));
  const [officeMail] = await mailTo(mailDir, OFFICE, "Appointment cancelled by the office", since);
  check("…and the office gets a 'cancelled by the office' email", Boolean(officeMail) && leaks(officeMail).length === 0);
  since = Date.now();
  await call(A, "PATCH", `/api/admin/bookings/${againId}`, { status: "cancelled" });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  check("cancelling it twice doesn't email twice", (await mailTo(mailDir, OFFICE, "Appointment cancelled by the office", since)).length === 0);

  // ---- An admin deletes a booking: the office hears it went to the Archive.
  since = Date.now();
  const removed = await call(A, "DELETE", `/api/admin/bookings/${againId}`);
  const [archivedMail] = await mailTo(mailDir, OFFICE, "Booking deleted", since);
  check("deleting a booking emails the office that it is in the Archive", removed.status === 200 && Boolean(archivedMail) && archivedMail.body.includes("/admin/archive") && leaks(archivedMail).length === 0);

  // ---- Admin menu and privacy policy.
  const dash = (await call(A, "GET", "/admin")).text;
  check("the admin menu no longer lists Meta ads", !dash.includes('href="/admin/meta-ads"'));
  check("…but the page still opens from its address", (await call(A, "GET", "/admin/meta-ads")).status === 200);
  const privacy = (await call(null, "GET", "/privacy")).text;
  check("the privacy policy names the phone, home address and photo ID we collect", privacy.includes("home address and a photo of your ID"));
}
