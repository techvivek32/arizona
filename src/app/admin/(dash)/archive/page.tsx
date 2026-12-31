import { requireAdminPage } from "@/lib/auth";
import type { Metadata } from "next";
import ArchiveManager from "@/components/admin/ArchiveManager";
import { listArchive } from "@/lib/repo";

export const metadata: Metadata = { title: "Archive — Admin" };
export const dynamic = "force-dynamic";

/** Deleted bookings and patients, until an admin restores or erases them. */
export default async function ArchivePage() {
  await requireAdminPage();
  const { bookings, patients } = await listArchive();
  return (
    <div>
      <h1 className="font-display text-[2rem] font-semibold leading-tight">Archive</h1>
      <p className="mt-1 max-w-[70ch] text-[15px] text-plum-soft">
        Deleted bookings and patients wait here. A visit marked <strong>Time still booked</strong> is still on: the
        patient keeps the time and gets reminders — press Cancel visit if they aren&apos;t coming. Restore any of them,
        or tick some and delete them permanently. The dashboard&apos;s booking counts stay the same either way.
      </p>
      <ArchiveManager bookings={bookings} patients={patients} />
    </div>
  );
}
