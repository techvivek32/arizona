import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { adminRoute, readJson, staffRoute } from "@/lib/api-helpers";
import { isProviderId } from "@/lib/scheduling";
import {
  addVisitReason,
  deleteVisitReason,
  getProviderReasons,
  getVisitReasonCatalog,
  loadProviders,
  ProviderInputError,
} from "@/lib/repo";

export const dynamic = "force-dynamic";

function refused(error: unknown) {
  if (error instanceof ProviderInputError) return NextResponse.json({ error: error.message }, { status: 400 });
  throw error;
}

/** GET — every visit reason, and each provider's (any signed-in staff: "Book for a patient"). */
export const GET = staffRoute(async () => {
  await loadProviders();
  const [all, byProvider] = await Promise.all([getVisitReasonCatalog(), getProviderReasons()]);
  return NextResponse.json({ all, byProvider });
});

/** POST { reason, providerId? } — adds a reason; with a provider, ticks it for them too. */
export const POST = adminRoute(async (request) => {
  const body = await readJson<{ reason?: unknown; providerId?: unknown }>(request);
  await loadProviders();
  const providerId = typeof body.providerId === "string" && isProviderId(body.providerId) ? body.providerId : undefined;
  try {
    const result = await addVisitReason(typeof body.reason === "string" ? body.reason : "", providerId);
    revalidatePath("/", "layout");
    return NextResponse.json(result);
  } catch (error) {
    return refused(error);
  }
});

/** DELETE { reason } — takes a reason off the list and every provider's form. Bookings keep theirs. */
export const DELETE = adminRoute(async (request) => {
  const body = await readJson<{ reason?: unknown }>(request);
  await loadProviders();
  try {
    const all = await deleteVisitReason(typeof body.reason === "string" ? body.reason : "");
    revalidatePath("/", "layout");
    return NextResponse.json({ all });
  } catch (error) {
    return refused(error);
  }
});
