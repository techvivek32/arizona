"use client";

import { useState } from "react";
import { DateInput } from "@/components/form-fields";
import { adSourceLabel, type AdSource } from "@/lib/ad-source";
import { formatDob } from "@/lib/dob";
import { timeToMinutes, type Booking } from "@/lib/models";
import { getAllProviders } from "@/lib/providers";
import { officeById, shortProviderName } from "@/lib/scheduling";
import { getOffices } from "@/lib/site-content";
import { FIELD } from "./ui";

/**
 * The booking filters Admin → Bookings and Admin → Archive share: status,
 * search, office, provider, and one day or a From–To range of appointment
 * dates. Kept in one place so the two pages can't drift apart. Bookings from
 * Meta ads have their own page (Admin → Meta ads), so there is no ad filter.
 */

export type StatusFilter = "all" | "confirmed" | "upcoming" | "cancelled";

export type BookingFilters = {
  status: StatusFilter;
  query: string;
  office: string;
  provider: string;
  /** One appointment day, or a From–To range (either end may be left open). */
  day: string;
  from: string;
  to: string;
};

export function useBookingFilters(status: StatusFilter) {
  const [filters, setFilters] = useState<BookingFilters>({
    status,
    query: "",
    office: "all",
    provider: "all",
    day: "",
    from: "",
    to: "",
  });
  const update = (patch: Partial<BookingFilters>) => setFilters((current) => ({ ...current, ...patch }));
  return [filters, update] as const;
}

/** Earliest first: by date, then by time of day ("10:00 am" before "12:00 pm"). */
export function byWhen(a: Booking, b: Booking): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return timeToMinutes(a.time) - timeToMinutes(b.time);
}

/** The bookings that pass every filter, in their original order. */
export function filterBookings(bookings: Booking[], f: BookingFilters, todayIso: string): Booking[] {
  const term = f.query.trim().toLowerCase();
  return bookings.filter((booking) => {
    if (f.status === "cancelled" && booking.status !== "cancelled") return false;
    if ((f.status === "confirmed" || f.status === "upcoming") && booking.status !== "confirmed") return false;
    if (f.status === "upcoming" && booking.date < todayIso) return false;
    if (f.day && booking.date !== f.day) return false;
    if (!f.day && f.from && booking.date < f.from) return false;
    if (!f.day && f.to && booking.date > f.to) return false;
    if (f.office !== "all" && booking.officeId !== f.office) return false;
    if (f.provider !== "all" && booking.providerId !== f.provider) return false;
    if (!term) return true;
    const haystack =
      `${booking.patient.firstName} ${booking.patient.lastName} ${booking.patient.email} ${booking.patient.phone ?? ""} ${formatDob(booking.patient.dob)} ${booking.reason} ${booking.date} ${shortProviderName(booking.providerId)} ${officeById(booking.officeId)?.area ?? ""} ${booking.source ? `${adSourceLabel(booking.source)} ${booking.source.campaign ?? ""} ${booking.source.ad ?? ""}` : ""}`.toLowerCase();
    return haystack.includes(term);
  });
}

export function statusCounts(bookings: Booking[], todayIso: string): Record<StatusFilter, number> {
  return {
    all: bookings.length,
    confirmed: bookings.filter((booking) => booking.status === "confirmed").length,
    upcoming: bookings.filter((booking) => booking.status === "confirmed" && booking.date >= todayIso).length,
    cancelled: bookings.filter((booking) => booking.status === "cancelled").length,
  };
}

/** The green tag on a booking: "Meta ad · Free Pregnancy Test - EN", campaign on hover. */
export function AdTag({ source, className = "" }: { source: AdSource; className?: string }) {
  return (
    <span
      className={`rounded bg-sage-soft px-1.5 py-0.5 text-sage-ink ${className}`}
      title={source.campaign ? `Campaign: ${source.campaign}${source.ad ? ` · Ad: ${source.ad}` : ""}` : undefined}
    >
      {adSourceLabel(source)}
      {source.ad ? ` · ${source.ad}` : ""}
    </span>
  );
}

export function StatusPills({
  options,
  filters,
  update,
  counts,
}: {
  options: StatusFilter[];
  filters: BookingFilters;
  update: (patch: Partial<BookingFilters>) => void;
  counts: Record<StatusFilter, number>;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={filters.status === option}
          onClick={() => update({ status: option })}
          className={`focus-ring rounded-full px-3.5 py-1.5 text-[14px] font-semibold capitalize transition ${
            filters.status === option ? "bg-wine text-white" : "border border-line-strong bg-white hover:bg-shell"
          }`}
        >
          {option} <span className="font-normal opacity-80">({counts[option]})</span>
        </button>
      ))}
    </div>
  );
}

/** Search box plus the Office and Provider dropdowns, laid out inline. */
export function SearchAndSelects({
  filters,
  update,
  placeholder = "Search name, email, DOB, reason or date",
  label = "Search bookings",
}: {
  filters: BookingFilters;
  update: (patch: Partial<BookingFilters>) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <>
      <input
        value={filters.query}
        onChange={(event) => update({ query: event.target.value })}
        placeholder={placeholder}
        aria-label={label}
        className={`${FIELD} sm:max-w-xs`}
      />
      <select
        aria-label="Office"
        value={filters.office}
        onChange={(event) => update({ office: event.target.value })}
        className={`${FIELD} w-auto!`}
      >
        <option value="all">Both offices</option>
        {getOffices().map((item) => (
          <option key={item.id} value={item.id}>
            {item.area}
          </option>
        ))}
      </select>
      <select
        aria-label="Provider"
        value={filters.provider}
        onChange={(event) => update({ provider: event.target.value })}
        className={`${FIELD} w-auto!`}
      >
        <option value="all">All providers</option>
        {getAllProviders().map((item) => (
          <option key={item.id} value={item.id}>
            {shortProviderName(item.id)}
          </option>
        ))}
      </select>
    </>
  );
}

/** "12 of 40" — how many bookings the filters show. */
export function MatchCount({ rows, total }: { rows: Booking[]; total: number }) {
  return (
    <span className="text-[14px] text-plum-soft">
      {rows.length} of {total}
    </span>
  );
}

/** One appointment day, or a From–To range, plus Today and Clear dates. */
export function DateFilters({
  filters,
  update,
  todayIso,
}: {
  filters: BookingFilters;
  update: (patch: Partial<BookingFilters>) => void;
  todayIso: string;
}) {
  const { day, from, to } = filters;
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3 text-[13px]">
      <label className="flex flex-col gap-1 font-semibold text-plum-soft">
        Date
        <DateInput
          aria-label="Bookings on this date"
          value={day}
          onChange={(event) => update({ day: event.target.value, from: "", to: "" })}
          className={`${FIELD} w-auto! py-1.5!`}
        />
      </label>
      <span className="pb-2.5 text-plum-soft">or</span>
      <label className="flex flex-col gap-1 font-semibold text-plum-soft">
        From
        <DateInput
          aria-label="Bookings from this date"
          value={from}
          max={to || undefined}
          onChange={(event) => update({ from: event.target.value, day: "" })}
          className={`${FIELD} w-auto! py-1.5!`}
        />
      </label>
      <label className="flex flex-col gap-1 font-semibold text-plum-soft">
        To
        <DateInput
          aria-label="Bookings up to this date"
          value={to}
          min={from || undefined}
          onChange={(event) => update({ to: event.target.value, day: "" })}
          className={`${FIELD} w-auto! py-1.5!`}
        />
      </label>
      <button
        type="button"
        onClick={() => update({ day: todayIso, from: "", to: "" })}
        className="focus-ring mb-0.5 rounded-full border border-line-strong bg-white px-3 py-1.5 font-semibold hover:bg-shell"
      >
        Today
      </button>
      {(day || from || to) && (
        <button
          type="button"
          onClick={() => update({ day: "", from: "", to: "" })}
          className="focus-ring mb-0.5 rounded-full px-3 py-1.5 font-semibold text-wine hover:bg-wine-soft"
        >
          Clear dates
        </button>
      )}
    </div>
  );
}
