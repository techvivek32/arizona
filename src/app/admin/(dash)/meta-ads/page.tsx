import type { Metadata } from "next";
import MetaAdsReport from "@/components/admin/MetaAdsReport";
import { audit } from "@/lib/audit";
import { requireAdminPage } from "@/lib/auth";
import { listMetaAdBookings } from "@/lib/repo";

export const metadata: Metadata = { title: "Meta ads — Admin" };
export const dynamic = "force-dynamic";

/** Dec 21, 2026, 12:00 AM in Arizona (MST all year, UTC−7): from here on, bookings note which ad. */
const SINCE = new Date("2026-12-21T07:00:00Z");

/** Patients who booked after clicking a Facebook or Instagram ad, and what each booking cost. */
export default async function MetaAdsPage() {
  const admin = await requireAdminPage();
  const bookings = await listMetaAdBookings(SINCE);
  await audit(admin, "metaads.list");

  return (
    <div>
      <h1 className="font-display text-[1.9rem] font-semibold">Patients from Meta ads</h1>
      <p className="mt-1 max-w-[75ch] text-plum-soft">
        Everyone who booked online after clicking a Facebook or Instagram ad, including bookings later moved to
        the Archive. <strong className="text-plum">Data from Dec 21, 2026.</strong>
      </p>
      <MetaAdsReport bookings={bookings} />
    </div>
  );
}
