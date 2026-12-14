import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { readJson, teamRoute } from "@/lib/api-helpers";
import { getProviderReasons, getVisitReasonCatalog, saveProviderReasons, type ProviderReasons } from "@/lib/repo";
import { isProviderId } from "@/lib/scheduling";

export const dynamic = "force-dynamic";

/** GET — which visit reasons each provider sees. */
export const GET = teamRoute(async () => {
  return NextResponse.json({ reasons: await getProviderReasons() });
});

/** PUT — save each provider's list. */
export const PUT = teamRoute(async (request) => {
  const body = await readJson<{ reasons?: Record<string, unknown> }>(request);
  // Admin → Doctors can add reasons to the list, so check against the live list.
  const all = new Set(await getVisitReasonCatalog());
  const clean: ProviderReasons = {};
  for (const [providerId, list] of Object.entries(body.reasons ?? {})) {
    if (!isProviderId(providerId) || !Array.isArray(list)) continue;
    const reasons = [...new Set(list.filter((reason): reason is string => typeof reason === "string" && all.has(reason)))];
    if (reasons.length === 0) {
      return NextResponse.json(
        { error: "Every provider needs at least one visit reason" },
        { status: 400 },
      );
    }
    clean[providerId] = reasons;
  }
  await saveProviderReasons(clean);
  // The Providers page builds each provider's booking form from these.
  revalidatePath("/about");
  return NextResponse.json({ reasons: clean });
});
