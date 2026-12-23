import { NextResponse } from "next/server";
import { adSourceFromCookies } from "@/lib/ad-source";
import { isAdStep } from "@/lib/ad-steps";
import { addAdStep } from "@/lib/ad-visits-repo";
import { crossSiteBlocked } from "@/lib/csrf";
import { safeError } from "@/lib/log";
import { clientIp, limited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Adds 1 to today's total for the ad this browser came from. See src/lib/ad-steps.ts. */
export async function POST(request: Request) {
  const blocked = crossSiteBlocked(request);
  if (blocked) return blocked;
  const body = (await request.json().catch(() => null)) as { step?: unknown } | null;
  if (!isAdStep(body?.step)) return NextResponse.json({ error: "Unknown step" }, { status: 400 });
  const source = adSourceFromCookies(request.headers.get("cookie"));
  if (source?.channel !== "meta") return new NextResponse(null, { status: 204 });
  try {
    const busy = await limited([{ key: `ad-visits:${clientIp(request)}`, limit: 60, windowSeconds: 3600 }]);
    if (busy) return busy;
    await addAdStep(source, body.step);
  } catch (error) {
    console.error("ad visit not counted", safeError(error));
  }
  return new NextResponse(null, { status: 204 });
}
