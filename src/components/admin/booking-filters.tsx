"use client";

import { useState } from "react";
import { DateInput } from "@/components/form-fields";
import { adSourceLabel, type AdSource } from "@/lib/ad-source";
import { timeToMinutes, type Booking } from "@/lib/models";
import { getAllProviders } from "@/lib/providers";
import { officeById, shortProviderName } from "@/lib/scheduling";
import { getOffices } from "@/lib/site-content";
import { FIELD } from "./ui";

/**
 * The booking filters Admin → Bookings and Admin → Archive share: status,
 * search, office, provider, where the booking came from and which ad, and one
 * day or a From–To range of appointment dates. Kept in one place so the two
 * pages can't drift apart.
 */

export type StatusFilter = "all" | "confirmed" | "upcoming" | "cancelled";

export type BookingFilters = {
  status: StatusFilter;
  query: string;
  office: string;
  provider: string;
  /** "all", "ads" (any ad), "none" (no ad), or one channel such as "meta". */
  source: string;
  /** "all", "c|<campaign>" (any ad in it) or "a|<campaign>|<ad>". Names never hold "|". */
  ad: string;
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
    source: "all",
    ad: "all",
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
    if (f.source === "ads" && !booking.source) return false;
    if (f.source === "none" && booking.source) return false;
    if (!["all", "ads", "none"].includes(f.source) && booking.source?.channel !== f.source) return false;
    if (f.ad !== "all") {
      const [kind, campaign, ad] = f.ad.split("|");
      if ((booking.source?.campaign ?? "") !== campaign) return false;
      if (kind === "a" && (booking.source?.ad ?? "") !== ad) return false;
    }
    if (!term) return true;
    const haystack =
      `${booking.patient.firstName} ${booking.patient.lastName} ${booking.patient.email} ${booking.patient.phone ?? ""} ${booking.reason} ${booking.date} ${shortProviderName(booking.providerId)} ${officeById(booking.officeId)?.area ?? ""} ${booking.source ? `${adSourceLabel(booking.source)} ${booking.source.campaign ?? ""} ${booking.source.ad ?? ""}` : ""}`.toLowerCase();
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

/** Channels that actually brought bookings, for the "Came from" filter. */
export function adChannels(bookings: Booking[]): string[] {
  return [...new Set(bookings.flatMap((booking) => (booking.source ? [booking.source.channel] : [])))].sort();
}

/** Campaigns that brought bookings, each with the ads in it, for the "Which ad" filter. */
export function adCampaigns(bookings: Booking[]): [campaign: string, ads: string[]][] {
  const byCampaign = new Map<string, Set<string>>();
  for (const booking of bookings) {
    const campaign = booking.source?.campaign;
    if (!campaign) continue;
    const ads = byCampaign.get(campaign) ?? new Set<string>();
    if (booking.source?.ad) ads.add(booking.source.ad);
    byCampaign.set(campaign, ads);
  }
  return [...byCampaign].sort(([a], [b]) => a.localeCompare(b)).map(([campaign, ads]) => [campaign, [...ads].sort()]);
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
}: {
  filters: BookingFilters;
  update: (patch: Partial<BookingFilters>) => void;
}) {
  return (
    <>
      <input
        value={filters.query}
        onChange={(event) => update({ query: event.target.value })}
        placeholder="Search name, email, reason or date"
        aria-label="Search bookings"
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

/** "12 of 40 · 9 new patients" — the new-patient count once a source is picked. */
export function MatchCount({ rows, total, filters }: { rows: Booking[]; total: number; filters: BookingFilters }) {
  return (
    <span className="text-[14px] text-plum-soft">
      {rows.length} of {total}
      {(filters.source !== "all" || filters.ad !== "all") && rows.length > 0 && (
        <> · {rows.filter((booking) => booking.patientType === "new").length} new patients</>
      )}
    </span>
  );
}

/**
 * The labelled second row: "Came from" and "Which ad", then one appointment
 * day or a From–To range, plus Today and Clear dates.
 */
export function MoreFilters({
  filters,
  update,
  todayIso,
  channels,
  campaigns,
}: {
  filters: BookingFilters;
  update: (patch: Partial<BookingFilters>) => void;
  todayIso: string;
  channels: string[];
  campaigns: [string, string[]][];
}) {
  const { day, from, to } = filters;
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3 text-[13px]">
      <label className="flex flex-col gap-1 font-semibold text-plum-soft">
        Came from
        <select
          aria-label="Where the booking came from"
          value={filters.source}
          onChange={(event) => update({ source: event.target.value })}
          className={`${FIELD} w-auto! py-1.5!`}
        >
          <option value="all">All sources</option>
          <option value="ads">From any ad</option>
          {channels.map((channel) => (
            <option key={channel} value={channel}>
              {adSourceLabel({ channel })}
            </option>
          ))}
          {!channels.includes("meta") && <option value="meta">Meta ad</option>}
          <option value="none">Not from an ad</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 font-semibold text-plum-soft">
        Which ad
        <select
          aria-label="Which ad campaign or ad"
          value={filters.ad}
          onChange={(event) => update({ ad: event.target.value })}
          className={`${FIELD} w-auto! max-w-[22rem] py-1.5!`}
        >
          <option value="all">All campaigns &amp; ads</option>
          {campaigns.length === 0 && (
            <option value="none-yet" disabled>
              No bookings from an ad yet
            </option>
          )}
          {campaigns.map(([campaign, ads]) => (
            <optgroup key={campaign} label={campaign}>
              <option value={`c|${campaign}`}>Whole campaign</option>
              {ads.map((ad) => (
                <option key={ad} value={`a|${campaign}|${ad}`}>
                  {ad}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <span aria-hidden="true" className="mx-1 mb-2 hidden h-7 w-px bg-line-strong sm:block" />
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
