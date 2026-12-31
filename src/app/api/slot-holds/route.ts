import { NextResponse } from "next/server";
import { crossSiteBlocked } from "@/lib/csrf";
import { safeError } from "@/lib/log";
import { clientIp, limited } from "@/lib/rate-limit";
import { holdSlot, releaseHolds } from "@/lib/repo";
import { HOLD_MINUTES, isHoldId } from "@/lib/slot-hold";

export const dynamic = "force-dynamic";

async function readBody(request: Request) {
  return ((await request.json().catch(() => null)) ?? {}) as { slotId?: unknown; hold?: unknown };
}

/** Keeps a time for this browser while its booking form is filled in. */
export async function POST(request: Request) {
  const csrf = crossSiteBlocked(request);
  if (csrf) return csrf;
  const { slotId, hold } = await readBody(request);
  if (typeof slotId !== "string" || !/^[a-f\d]{24}$/i.test(slotId) || !isHoldId(hold)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    // Also what stops one computer from holding every open time.
    const busy = await limited([{ key: `slot-hold:${clientIp(request)}`, limit: 20, windowSeconds: HOLD_MINUTES * 60 }]);
    if (busy) return busy;
    if (!(await holdSlot(slotId, hold))) {
      return NextResponse.json({ error: "That time was just taken. Pick another one." }, { status: 409 });
    }
    return NextResponse.json({ seconds: HOLD_MINUTES * 60 });
  } catch (error) {
    console.error("time not held", safeError(error));
    return NextResponse.json({ error: "Could not hold the time" }, { status: 503 });
  }
}

/** The form was closed: whatever this browser held is open again. */
export async function DELETE(request: Request) {
  const csrf = crossSiteBlocked(request);
  if (csrf) return csrf;
  const { hold } = await readBody(request);
  if (!isHoldId(hold)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    await releaseHolds(hold);
  } catch (error) {
    // It runs out by itself.
    console.error("hold not released", safeError(error));
  }
  return new NextResponse(null, { status: 204 });
}
