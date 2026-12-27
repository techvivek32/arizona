import { audit } from "@/lib/audit";
import { requireAdminPage } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import BookingsTable from "@/components/admin/BookingsTable";
import DeleteUserButton from "@/components/admin/DeleteUserButton";
import { initialsOf, shortDate } from "@/lib/format";
import { formatShort } from "@/lib/availability";
import { getUserDetail } from "@/lib/repo";
import { arizonaTodayIso } from "@/lib/scheduling";

export const metadata: Metadata = { title: "Patient — Admin" };
export const dynamic = "force-dynamic";

export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await requireAdminPage();
  const { id } = await params;
  const detail = await getUserDetail(id);
  if (!detail) notFound();
  await audit(admin, "patient.view", { type: "patient", id });

  const { user, bookings, archivedBookings } = detail;
  const next = bookings.find(
    (booking) => booking.status === "confirmed" && booking.date >= arizonaTodayIso(),
  );

  return (
    <div>
      <Link
        href={user.archivedAt ? "/admin/archive" : "/admin/users"}
        className="focus-ring text-[14px] font-semibold text-plum-soft transition hover:text-wine"
      >
        {user.archivedAt ? "← Archive" : "← All patients"}
      </Link>

      {user.archivedAt && (
        <p className="mt-4 rounded-2xl border border-wine/30 bg-wine-soft px-5 py-4 text-[15px] text-wine-deep">
          <strong className="font-semibold">This patient is in the Archive</strong> and can&apos;t sign in. Restore
          or delete them permanently from{" "}
          <Link href="/admin/archive" className="font-semibold underline">
            Admin → Archive
          </Link>
          .
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-start gap-5 rounded-2xl border border-mist bg-white p-6">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-wine text-[20px] font-bold text-white">
          {initialsOf(user.name)}
        </span>

        <div className="min-w-[220px] flex-1">
          <h1 className="font-display text-[1.7rem] font-semibold leading-tight">{user.name}</h1>
          <p className="mt-0.5 text-plum-soft">
            <a href={`mailto:${user.email}`} className="link-underline">
              {user.email}
            </a>
          </p>
          <p className="mt-2 text-[14px] text-plum-soft">
            Registered {shortDate(user.createdAt)} · Last sign-in{" "}
            {user.lastLoginAt ? shortDate(user.lastLoginAt) : "never"}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <Stat value={user.bookingsTotal} label="Bookings" />
          <Stat value={user.bookingsUpcoming} label="Upcoming" />
          <Stat value={user.bookingsCancelled} label="Cancelled" />
        </div>

        {!user.archivedAt && (
          <div className="w-full sm:w-auto">
            <DeleteUserButton id={user.id} name={user.name} bookings={bookings.length} />
          </div>
        )}
      </div>

      {next && (
        <p className="mt-4 rounded-2xl border border-sage/30 bg-sage-soft px-5 py-4 text-[15px] text-sage-ink">
          <strong className="font-semibold">Next visit:</strong> {formatShort(next.date)} at{" "}
          {next.time.toUpperCase()} — {next.reason}
        </p>
      )}

      <Link href={`/admin/activity?target=${user.id}`} className="mt-4 inline-block text-[14px] font-semibold text-wine link-underline">
        Who has opened or changed this patient →
      </Link>

      <h2 className="mt-8 font-display text-[1.3rem] font-semibold">Their bookings</h2>
      <p className="mt-1 text-[15px] text-plum-soft">
        Cancelling here frees the slot, exactly as it does on the bookings page.
      </p>

      {bookings.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-mist bg-white p-6 text-plum-soft">
          {archivedBookings.length > 0
            ? "No current bookings. Earlier ones are below."
            : "This patient hasn\u2019t booked an appointment yet."}
        </p>
      ) : user.archivedAt ? (
        <ul className="mt-4 divide-y divide-mist rounded-2xl border border-mist bg-white">
          {bookings.map((booking) => (
            <li key={booking.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[15px]">
              <Link href={`/admin/bookings/${booking.id}`} className="font-semibold text-plum link-underline">
                {formatShort(booking.date)} · {booking.time}
              </Link>
              <span className="text-[13px] text-plum-soft">
                {booking.status === "confirmed" ? "Confirmed" : "Cancelled"} · archived
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <BookingsTable initial={bookings} />
      )}

      {archivedBookings.length > 0 && (
        <>
          <h2 className="mt-8 font-display text-[1.3rem] font-semibold">In the Archive</h2>
          <ul className="mt-3 divide-y divide-mist rounded-2xl border border-mist bg-white">
            {archivedBookings.map((booking) => (
              <li key={booking.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[15px]">
                <Link href={`/admin/bookings/${booking.id}`} className="font-semibold text-plum link-underline">
                  {formatShort(booking.date)} · {booking.time}
                </Link>
                <span className="text-[13px] text-plum-soft">
                  {booking.status === "confirmed" ? "Confirmed" : "Cancelled"} · archived
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-xl bg-shell px-4 py-3">
      <p className="font-display text-[1.6rem] leading-none tabular-nums text-wine">{value}</p>
      <p className="mt-1 text-[12px] text-plum-soft">{label}</p>
    </div>
  );
}
