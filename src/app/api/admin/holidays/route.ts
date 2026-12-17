import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { readJson, teamRoute } from "@/lib/api-helpers";
import { addHoliday, deleteHoliday, HolidayInputError, listHolidays, updateHoliday } from "@/lib/repo";

export const dynamic = "force-dynamic";

function refused(error: unknown) {
  if (error instanceof HolidayInputError) return NextResponse.json({ error: error.message }, { status: 400 });
  throw error;
}

async function changed(result: object) {
  // Booking pages read times live, but cached pages may show "next opening".
  revalidatePath("/", "layout");
  return NextResponse.json({ ...result, holidays: await listHolidays() });
}

/** GET — every holiday, earliest first. */
export const GET = teamRoute(async () => NextResponse.json({ holidays: await listHolidays() }));

/** POST { date, reason } — adds a holiday and closes that day's times. */
export const POST = teamRoute(async (request) => {
  const body = await readJson<{ date?: unknown; reason?: unknown }>(request);
  try {
    return await changed(await addHoliday(body.date, body.reason));
  } catch (error) {
    return refused(error);
  }
});

/** PATCH { from, date, reason } — renames a holiday or moves it to another day. */
export const PATCH = teamRoute(async (request) => {
  const body = await readJson<{ from?: unknown; date?: unknown; reason?: unknown }>(request);
  try {
    return await changed(await updateHoliday(typeof body.from === "string" ? body.from : "", body.date, body.reason));
  } catch (error) {
    return refused(error);
  }
});

/** DELETE { date } — removes a holiday; that day's times open again. */
export const DELETE = teamRoute(async (request) => {
  const body = await readJson<{ date?: unknown }>(request);
  try {
    return await changed(await deleteHoliday(typeof body.date === "string" ? body.date : ""));
  } catch (error) {
    return refused(error);
  }
});
