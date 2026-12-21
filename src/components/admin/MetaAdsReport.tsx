"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatShort } from "@/lib/availability";
import { bookingPatientName, type Booking } from "@/lib/models";
import { officeById, shortProviderName } from "@/lib/scheduling";
import { FIELD, StatusBadge } from "./ui";

const money = (amount: number) => `$${amount.toFixed(2)}`;

/** "Dec 22, 3:14 PM" in the practice's time. */
const bookedAt = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        timeZone: "America/Phoenix",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";

type AdRow = { campaign: string; ad: string; bookings: number; confirmed: number; newPatients: number };

/**
 * Admin → Meta ads. The bookings that came from a Facebook or Instagram ad,
 * per ad, and the cost per booking once the Ads Manager spend is typed in.
 * Only confirmed bookings count toward the cost; the spend is never saved.
 */
export default function MetaAdsReport({ bookings }: { bookings: Booking[] }) {
  const [spent, setSpent] = useState("");

  const confirmed = bookings.filter((booking) => booking.status === "confirmed");
  const newPatients = confirmed.filter((booking) => booking.patientType === "new").length;
  const cancelled = bookings.length - confirmed.length;

  const perAd = useMemo(() => {
    const rows = new Map<string, AdRow>();
    for (const booking of bookings) {
      const campaign = booking.source?.campaign ?? "—";
      const ad = booking.source?.ad ?? "Ad not recorded";
      const key = `${campaign}|${ad}`;
      const row = rows.get(key) ?? { campaign, ad, bookings: 0, confirmed: 0, newPatients: 0 };
      row.bookings += 1;
      if (booking.status === "confirmed") {
        row.confirmed += 1;
        if (booking.patientType === "new") row.newPatients += 1;
      }
      rows.set(key, row);
    }
    return [...rows.values()].sort((a, b) => b.confirmed - a.confirmed || a.ad.localeCompare(b.ad));
  }, [bookings]);

  const amount = Number(spent.replace(/[$,\s]/g, ""));
  const hasAmount = spent.trim() !== "" && Number.isFinite(amount) && amount > 0;

  return (
    <div className="mt-6 space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Confirmed bookings" value={confirmed.length} note="These count toward cost per booking" />
        <Stat label="New patients" value={newPatients} note="Confirmed bookings by new patients" />
        <Stat label="Cancelled" value={cancelled} note="Not counted in the cost" />
        <Stat label="All bookings" value={bookings.length} note="Confirmed and cancelled" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="rounded-2xl border border-mist bg-white p-5">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-plum-soft">Cost per booking</h2>
          <label className="mt-3 block text-[13px] font-semibold text-plum">
            Amount spent on Meta, in dollars
            <input
              inputMode="decimal"
              value={spent}
              onChange={(event) => setSpent(event.target.value)}
              placeholder="e.g. 210"
              className={`${FIELD} mt-1.5 block max-w-[12rem]`}
            />
          </label>
          <p className="mt-1.5 text-[12px] text-plum-soft">
            Copy &ldquo;Amount spent&rdquo; from Ads Manager for Dec 21, 2026 onward, the same dates as this page. It
            isn&apos;t saved.
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-[12px] font-semibold text-plum-soft">Per confirmed booking</dt>
              <dd className="mt-1 font-display text-[1.9rem] leading-none tabular-nums text-plum">
                {hasAmount && confirmed.length ? money(amount / confirmed.length) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] font-semibold text-plum-soft">Per new patient</dt>
              <dd className="mt-1 font-display text-[1.9rem] leading-none tabular-nums text-plum">
                {hasAmount && newPatients ? money(amount / newPatients) : "—"}
              </dd>
            </div>
          </dl>
          {hasAmount && confirmed.length === 0 && (
            <p className="mt-2 text-[12px] text-plum-soft">No confirmed bookings yet, so there is nothing to divide by.</p>
          )}
        </section>

        <section className="rounded-2xl border border-mist bg-white p-5">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-plum-soft">By ad</h2>
          {perAd.length === 0 ? (
            <p className="mt-3 text-[14px] text-plum-soft">No bookings from an ad yet.</p>
          ) : (
            <table className="mt-2 w-full text-left text-[14px]">
              <thead className="text-[11px] uppercase tracking-wide text-plum-soft">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Ad</th>
                  <th className="py-2 pr-3 text-right font-semibold">Confirmed</th>
                  <th className="py-2 pr-3 text-right font-semibold">New patients</th>
                  <th className="py-2 text-right font-semibold">All</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-mist">
                {perAd.map((row) => (
                  <tr key={`${row.campaign}|${row.ad}`}>
                    <td className="py-2 pr-3">
                      <p className="font-semibold">{row.ad}</p>
                      <p className="text-[12px] text-plum-soft">{row.campaign}</p>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.confirmed}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.newPatients}</td>
                    <td className="py-2 text-right tabular-nums">{row.bookings}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <p className="text-[13px] text-plum-soft">
        A booking counts here when it is made in the same browser within 30 days of clicking the ad. Phone calls from
        the ad&apos;s Call button, and people who switch to another browser or phone before booking, can&apos;t be
        counted, so the real cost per patient is a little lower.
      </p>

      <div className="overflow-x-auto rounded-2xl border border-mist bg-white">
        <table className="w-full min-w-[980px] border-collapse text-left text-[14px]">
          <thead className="border-b border-mist bg-shell/70 text-[11px] uppercase tracking-wide text-plum-soft">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Booked</th>
              <th className="px-4 py-2.5 font-semibold">Patient</th>
              <th className="px-4 py-2.5 font-semibold">Appointment</th>
              <th className="px-4 py-2.5 font-semibold">Visit</th>
              <th className="px-4 py-2.5 font-semibold">Ad</th>
              <th className="px-4 py-2.5 font-semibold">Status</th>
              <th className="px-4 py-2.5">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mist">
            {bookings.map((booking) => (
              <tr key={booking.id} className="align-top transition hover:bg-shell/40">
                <td className="whitespace-nowrap px-4 py-3 text-plum-soft">{bookedAt(booking.createdAt)}</td>
                <td className="px-4 py-3">
                  <p className={booking.purgedAt ? "text-plum-soft" : "font-semibold"}>
                    {bookingPatientName(booking)}
                    {booking.patientType === "new" && (
                      <span className="ml-1.5 rounded bg-wine-soft px-1 py-0.5 align-middle text-[10px] font-bold uppercase text-wine-deep">
                        New
                      </span>
                    )}
                  </p>
                  {booking.patient.email && <p className="text-[12px] text-plum-soft">{booking.patient.email}</p>}
                  {booking.patient.phone && <p className="text-[12px] text-plum-soft">{booking.patient.phone}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <p className="font-medium">
                    {formatShort(booking.date)} · {booking.time}
                  </p>
                  <p className="text-[12px] text-plum-soft">
                    {booking.providerId ? shortProviderName(booking.providerId) : "—"} ·{" "}
                    {officeById(booking.officeId)?.area ?? "—"}
                  </p>
                </td>
                <td className="px-4 py-3">{booking.reason || "—"}</td>
                <td className="px-4 py-3">
                  <p>{booking.source?.ad ?? "Ad not recorded"}</p>
                  {booking.source?.campaign && <p className="text-[12px] text-plum-soft">{booking.source.campaign}</p>}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={booking.status} />
                  {(booking.purgedAt || booking.archivedAt) && (
                    <span className="mt-1.5 block w-fit rounded bg-shell px-1.5 py-0.5 text-[11px] font-semibold text-plum-soft">
                      {booking.purgedAt ? "Deleted" : "In Archive"}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  {!booking.purgedAt && (
                    <Link
                      href={`/admin/bookings/${booking.id}`}
                      className="focus-ring inline-flex min-h-9 items-center rounded-lg border border-line-strong px-3 text-[13px] font-semibold transition hover:bg-shell"
                    >
                      View
                    </Link>
                  )}
                </td>
              </tr>
            ))}
            {bookings.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-plum-soft">
                  No bookings from Meta ads since Dec 21, 2026 yet. They show up here as soon as someone books after
                  clicking an ad.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div className="rounded-2xl border border-mist bg-white p-5">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-plum-soft">{label}</p>
      <p className="mt-2 font-display text-[2.6rem] leading-none tabular-nums text-plum">{value}</p>
      <p className="mt-2 text-[13px] text-plum-soft">{note}</p>
    </div>
  );
}
