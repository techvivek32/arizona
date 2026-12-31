import { audit } from "@/lib/audit";
import { after, NextResponse } from "next/server";
import { adminRoute, readJson, teamRoute } from "@/lib/api-helpers";
import { sendCancellation } from "@/lib/appointment-emails";
import { getCurrentAdmin, requireAdmin } from "@/lib/auth";
import { notifyOffice } from "@/lib/office-emails";
import { archiveBooking, getBookingById, hasStarted, setBookingStatus, SlotUnavailableError } from "@/lib/repo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = teamRoute(async (request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = await readJson<{ status?: string }>(request);

  if (body.status !== "confirmed" && body.status !== "cancelled") {
    return NextResponse.json({ error: "Status must be confirmed or cancelled" }, { status: 400 });
  }

  let result;
  try {
    result = await setBookingStatus(id, body.status);
  } catch (error) {
    if (error instanceof SlotUnavailableError) {
      return NextResponse.json(
        { error: "That time has been booked by someone else since — it can't be restored." },
        { status: 409 },
      );
    }
    throw error;
  }
  if (!result) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  const { booking, changed } = result;
  await audit(await getCurrentAdmin(), "booking.status", { type: "booking", id: booking.id }, { detail: body.status });

  // Staff cancelled a visit still to come: the patient gets the same
  // cancellation email as when they cancel themselves, and the office a
  // notice. Only the request that actually cancelled it sends either, and
  // after the reply so the button doesn't wait on the mail server.
  if (changed && booking.status === "cancelled" && !hasStarted(booking)) {
    after(async () => {
      await sendCancellation(booking);
      await notifyOffice({ kind: "cancelled", by: "staff" }, booking);
    });
  }
  return NextResponse.json({ booking });
});

/**
 * "Delete" moves the booking to Admin → Archive; it is erased only from there.
 * A visit still to come keeps its time — cancelling is what frees it.
 */
export const DELETE = adminRoute(async (_request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const admin = await requireAdmin();
  const before = await getBookingById(id);
  const done = await archiveBooking(id, admin.name || admin.email);
  if (!done) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  await audit(admin, "booking.archive", { type: "booking", id });
  if (before) after(() => notifyOffice({ kind: "archived", kept: done.kept }, before));
  return NextResponse.json({ ok: true, archived: true, kept: done.kept });
});
