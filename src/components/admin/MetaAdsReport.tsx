"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { adReport, bookingCampaign, withinDays, type AdLine } from "@/lib/ad-report";
import { STAY_SECONDS, type AdVisitRow } from "@/lib/ad-steps";
import { addDays, formatShort } from "@/lib/availability";
import type { MetaAdDay } from "@/lib/meta-ads";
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

/** Visits have been counted since this day; before it only bookings (and Meta's own numbers) are known. */
const VISITS_SINCE = "Dec 23, 2026";
/** "Stayed" and "tapped to call" were added later. */
const STAYS_SINCE = "Dec 29, 2026";

type MetaState = { state: "off" } | { state: "error"; message: string } | { state: "ok"; fetchedAt: string };

/**
 * Admin → Meta ads: spend and clicks from Meta, visits and form steps counted
 * by our own site, and the bookings themselves. Without the Meta connection
 * the spend can be typed in instead (never saved).
 */
export default function MetaAdsReport({
  bookings: allBookings,
  visits,
  metaRows,
  meta,
  firstDay,
  today,
}: {
  bookings: Booking[];
  visits: AdVisitRow[];
  metaRows: MetaAdDay[];
  meta: MetaState;
  /** The first and last dates there is data for (Arizona dates). */
  firstDay: string;
  today: string;
}) {
  const [typed, setTyped] = useState("");
  /** null: all campaigns together. */
  const [campaign, setCampaign] = useState<string | null>(null);
  const [from, setFrom] = useState(firstDay);
  const [to, setTo] = useState(today);
  // Every campaign there is, so the list stays the same whichever dates are picked.
  const campaigns = useMemo(() => adReport(allBookings, visits, metaRows).campaigns, [allBookings, visits, metaRows]);
  const range = useMemo(() => withinDays(allBookings, visits, metaRows, from, to), [allBookings, visits, metaRows, from, to]);
  const report = useMemo(() => adReport(range.bookings, range.visits, range.meta, campaign), [range, campaign]);
  const bookings = campaign === null ? range.bookings : range.bookings.filter((booking) => bookingCampaign(booking) === campaign);
  const clamp = (day: string) => (day < firstDay ? firstDay : day > today ? today : day);
  const pickDates = (nextFrom: string, nextTo: string) => {
    const start = clamp(nextFrom);
    const end = clamp(nextTo);
    setFrom(start);
    setTo(end < start ? start : end);
    // A typed amount belongs to the dates it was typed for.
    setTyped("");
  };
  const yesterday = addDays(today, -1);
  const quick = [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: yesterday, to: yesterday },
    { label: "Last 7 days", from: clamp(addDays(today, -6)), to: today },
    { label: "All dates", from: firstDay, to: today },
  ];
  // Early on "Last 7 days" and "All dates" can be the same: mark one only.
  const active = quick.findLast((item) => item.from === from && item.to === to)?.label;
  const dates = from === to ? formatShort(from) : `${formatShort(from)} – ${formatShort(to)}`;
  const { total } = report;
  const connected = meta.state === "ok";
  const amount = connected ? total.spend : Number(typed.replace(/[$,\s]/g, ""));
  const hasAmount = Number.isFinite(amount) && amount > 0;
  const per = (count: number) => (hasAmount && count ? money(amount / count) : "—");

  const steps = [
    { label: "Opened the booking page", value: total.visit },
    { label: `Stayed ${STAY_SECONDS} seconds or more`, value: total.stay },
    { label: "Picked a time", value: total.time },
    { label: "Reached the form", value: total.form },
    { label: "Asked for the email code", value: total.code },
    { label: "Tapped the phone number instead", value: total.call },
  ];

  return (
    <div className="mt-6 space-y-5">
      <section aria-label="Choose dates" className="rounded-2xl border border-mist bg-white p-5">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <label className="text-[13px] font-semibold text-plum">
            From
            <input
              type="date"
              value={from}
              min={firstDay}
              max={today}
              onChange={(event) => event.target.value && pickDates(event.target.value, to)}
              className={`${FIELD} mt-1.5 block`}
            />
          </label>
          <label className="text-[13px] font-semibold text-plum">
            To
            <input
              type="date"
              value={to}
              min={from}
              max={today}
              onChange={(event) => event.target.value && pickDates(from, event.target.value)}
              className={`${FIELD} mt-1.5 block`}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {quick.map((item) => (
              <button
                key={item.label}
                type="button"
                aria-pressed={active === item.label}
                onClick={() => pickDates(item.from, item.to)}
                className={`focus-ring min-h-10 rounded-full border px-4 text-[14px] font-medium transition ${
                  active === item.label ? "border-wine bg-wine text-white" : "border-line-strong bg-white text-plum hover:bg-shell"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <p role="status" className="mt-3 text-[14px] text-plum-soft">
          Showing data from <strong className="text-plum">{dates}</strong> (Arizona time)
        </p>
      </section>

      <label className="block max-w-md text-[13px] font-semibold text-plum">
        Campaign
        <select
          value={campaign === null ? "all" : `c:${campaign}`}
          onChange={(event) => {
            setCampaign(event.target.value === "all" ? null : event.target.value.slice(2));
            // A typed amount belongs to the campaign it was typed for.
            setTyped("");
          }}
          className={`${FIELD} mt-1.5 block w-full`}
        >
          <option value="all">All campaigns</option>
          {campaigns.map((line) => (
            <option key={line.key} value={`c:${line.key}`}>
              {line.title}
            </option>
          ))}
        </select>
      </label>

      {meta.state === "ok" ? (
        <p className="text-[13px] text-plum-soft">Meta numbers updated {bookedAt(meta.fetchedAt)}.</p>
      ) : (
        <p role="status" className="rounded-xl border border-line-strong bg-shell px-4 py-3 text-[14px] text-plum">
          {meta.state === "off"
            ? "Not connected to Meta yet, so money spent, views and clicks don't show. Visits and bookings below are counted by our own site."
            : `${meta.message} Visits and bookings below are counted by our own site and are up to date.`}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Money spent" value={connected ? money(total.spend) : "—"} note={connected ? "From Meta" : "Needs the Meta connection"} />
        <Stat label="Clicks on the ads" value={connected ? total.clicks : "—"} note={connected ? `${total.impressions.toLocaleString("en-US")} views of the ads` : "Needs the Meta connection"} />
        <Stat label="People who visited" value={total.visit} note={`Opened the booking page from an ad (counted since ${VISITS_SINCE})`} />
        <Stat label="Confirmed bookings" value={total.booked} note={`${total.newPatients} new patients · ${total.cancelled} cancelled`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-mist bg-white p-5">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-plum-soft">How far they got</h2>
          <ul className="mt-3 space-y-3">
            {steps.map((item) => (
              <li key={item.label}>
                <div className="flex justify-between gap-3 text-[14px]">
                  <span>{item.label}</span>
                  <span className="font-semibold tabular-nums">{item.value}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-shell">
                  <div
                    className="h-full rounded-full bg-wine"
                    style={{ width: `${total.visit ? Math.min(100, (item.value / total.visit) * 100) : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-plum-soft">
            Counted since {VISITS_SINCE}; &ldquo;Stayed&rdquo; and &ldquo;Tapped the phone number&rdquo; since {STAYS_SINCE}. Each person counts once a day. Signed-in patients don&apos;t need the email code.
          </p>
        </section>

        <section className="rounded-2xl border border-mist bg-white p-5">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-plum-soft">Cost per booking</h2>
          {!connected && (
            <label className="mt-3 block text-[13px] font-semibold text-plum">
              Amount spent on Meta for these dates, in dollars (isn&apos;t saved)
              <input
                inputMode="decimal"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder="e.g. 210"
                className={`${FIELD} mt-1.5 block max-w-[12rem]`}
              />
            </label>
          )}
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-[12px] font-semibold text-plum-soft">Per confirmed booking</dt>
              <dd className="mt-1 font-display text-[1.9rem] leading-none tabular-nums text-plum">{per(total.booked)}</dd>
            </div>
            <div>
              <dt className="text-[12px] font-semibold text-plum-soft">Per new patient</dt>
              <dd className="mt-1 font-display text-[1.9rem] leading-none tabular-nums text-plum">{per(total.newPatients)}</dd>
            </div>
          </dl>
          {hasAmount && total.booked === 0 && (
            <p className="mt-2 text-[12px] text-plum-soft">No confirmed bookings yet, so there is nothing to divide by.</p>
          )}
        </section>
      </div>

      {campaign === null && (
        <Lines title="By campaign" first="Campaign" lines={report.campaigns} connected={connected} empty="Nothing for these dates." />
      )}
      <Lines title="By ad" first="Ad" lines={report.ads} connected={connected} empty="Nothing for these dates." />
      <Lines
        title="By day"
        first="Day"
        lines={report.days.map((line) => ({ ...line, title: formatShort(line.key) }))}
        connected={connected}
        empty="Nothing for these dates."
      />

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
                  No bookings from {campaign === null ? "Meta ads" : "this campaign"} for these dates. They show up here as soon as someone books after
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

function Lines({
  title,
  first,
  lines,
  connected,
  empty,
}: {
  title: string;
  first: string;
  lines: AdLine[];
  connected: boolean;
  empty: string;
}) {
  const columns: { label: string; value: (line: AdLine) => string | number }[] = [
    ...(connected
      ? [
          { label: "Spent", value: (line: AdLine) => money(line.spend) },
          { label: "Views", value: (line: AdLine) => line.impressions.toLocaleString("en-US") },
          { label: "Clicks", value: (line: AdLine) => line.clicks },
        ]
      : []),
    { label: "Visited", value: (line) => line.visit },
    { label: "Stayed", value: (line) => line.stay },
    { label: "Tapped to call", value: (line) => line.call },
    { label: "Picked a time", value: (line) => line.time },
    { label: "Reached form", value: (line) => line.form },
    { label: "Booked", value: (line) => line.booked },
    { label: "Cancelled", value: (line) => line.cancelled },
    ...(connected
      ? [{ label: "Cost per booking", value: (line: AdLine) => (line.booked && line.spend ? money(line.spend / line.booked) : "—") }]
      : []),
  ];
  return (
    <section className="rounded-2xl border border-mist bg-white p-5">
      <h2 className="text-[12px] font-semibold uppercase tracking-wide text-plum-soft">{title}</h2>
      {lines.length === 0 ? (
        <p className="mt-3 text-[14px] text-plum-soft">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="mt-2 w-full min-w-[640px] text-left text-[14px]">
            <thead className="text-[11px] uppercase tracking-wide text-plum-soft">
              <tr>
                <th className="py-2 pr-3 font-semibold">{first}</th>
                {columns.map((column) => (
                  <th key={column.label} className="py-2 pl-3 text-right font-semibold">
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-mist">
              {lines.map((line) => (
                <tr key={line.key}>
                  <td className="py-2 pr-3">
                    <p className="font-semibold">{line.title}</p>
                    {line.note && <p className="text-[12px] text-plum-soft">{line.note}</p>}
                  </td>
                  {columns.map((column) => (
                    <td key={column.label} className="py-2 pl-3 text-right tabular-nums">
                      {column.value(line)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: number | string; note: string }) {
  return (
    <div className="rounded-2xl border border-mist bg-white p-5">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-plum-soft">{label}</p>
      <p className="mt-2 font-display text-[2.6rem] leading-none tabular-nums text-plum">{value}</p>
      <p className="mt-2 text-[13px] text-plum-soft">{note}</p>
    </div>
  );
}
