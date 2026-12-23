import type { Metadata } from "next";
import MetaAdsReport from "@/components/admin/MetaAdsReport";
import { audit } from "@/lib/audit";
import { requireAdminPage } from "@/lib/auth";
import { adReport } from "@/lib/ad-report";
import { listAdVisits } from "@/lib/ad-visits-repo";
import { metaAdNumbers } from "@/lib/meta-ads";
import { listMetaAdBookings } from "@/lib/repo";
import { arizonaTodayIso } from "@/lib/scheduling";

export const metadata: Metadata = { title: "Meta ads — Admin" };
export const dynamic = "force-dynamic";

/** Dec 21, 2026, 12:00 AM in Arizona (MST all year, UTC−7): from here on, bookings note which ad. */
const SINCE = new Date("2026-12-21T07:00:00Z");
const SINCE_DAY = "2026-12-21";

/** What our Facebook and Instagram ads cost, who they brought to /book, and who booked. */
export default async function MetaAdsPage() {
  const admin = await requireAdminPage();
  const [bookings, visits, meta] = await Promise.all([
    listMetaAdBookings(SINCE),
    listAdVisits(SINCE_DAY),
    metaAdNumbers(SINCE_DAY, arizonaTodayIso()),
  ]);
  const report = adReport(bookings, visits, meta.state === "ok" ? meta.rows : []);
  await audit(admin, "metaads.list");

  return (
    <div>
      <h1 className="font-display text-[1.9rem] font-semibold">Patients from Meta ads</h1>
      <p className="mt-1 max-w-[75ch] text-plum-soft">
        What the Facebook and Instagram ads cost, how many people they brought to the booking page, and who
        booked (including bookings later moved to the Archive). <strong className="text-plum">Data from Dec 21, 2026.</strong>
      </p>
      <MetaAdsReport
        bookings={bookings}
        report={report}
        meta={meta.state === "ok" ? { state: "ok", fetchedAt: meta.fetchedAt } : meta}
      />
    </div>
  );
}
