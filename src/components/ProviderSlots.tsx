"use client";

import { useEffect, useRef, useState } from "react";
import { addDays, type DayAvailability, type DaySlot } from "@/lib/availability";
import { monthDay, shortDate, weekdayShort, type Lang } from "@/lib/i18n";
import { nextOpenTimes, type QuickTime } from "@/lib/quick-times";
import {
  briefName,
  hoursEmpty,
  officeById,
  providerById,
  type OfficeHours,
  type OfficeId,
  type ProviderId,
} from "@/lib/scheduling";
import { site } from "@/lib/site";
import { getOffices } from "@/lib/site-content";
import { getBookableProviders, type Provider, zocdocReviewsHref } from "@/lib/providers";
import { weekLines } from "./site/WeekHours";
import PhoneLink from "./analytics/PhoneLink";
import ProviderAvatar from "./site/ProviderAvatar";
import { fetchAvailability, useBooking } from "./booking-context";
import { ChevronLeft, ChevronRight } from "./icons";
import { useLang } from "./lang-context";

const WINDOW = 14;
/** Times shown per day before "+N more". */
const PER_DAY = 4;

const LANGUAGE_ES: Record<string, string> = {
  English: "Inglés",
  Spanish: "Español",
  Hindi: "Hindi",
  Gujarati: "Guyaratí",
};


/**
 * Office tabs, then one card per provider with their own open times for the
 * next two weeks — Zocdoc-style. Picking an office shows its address and only
 * the providers (and times) at that office. The visit reason is chosen after
 * a time, from that provider's own list (see BookingFlowModal).
 */
export default function ProviderSlots({
  hours,
  quickTimes = false,
  firstTimes = null,
}: {
  hours: OfficeHours | null;
  /** Visitors from our Meta ads, on phones: the next open times come first. */
  quickTimes?: boolean;
  /** Those times as the server found them, shown until the full list has loaded. */
  firstTimes?: QuickTime[] | null;
}) {
  const { todayIso, officeId, setOfficeId, providerId, version } = useBooking();
  // A "Book again with …" link puts that provider first; later clicks don't reorder.
  const [order] = useState(() =>
    [...getBookableProviders()].sort(
      (a, b) =>
        Number(b.id === providerId) - Number(a.id === providerId) ||
        // Someone who hasn't started yet has no times: after those who do.
        Number((a.startsOn ?? "") > todayIso) - Number((b.startsOn ?? "") > todayIso),
    ),
  );
  const { tr } = useLang();
  const [days, setDays] = useState<DayAvailability[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    // One request for everyone; each card picks out its own times.
    fetchAvailability(todayIso, WINDOW, { officeId, providerId: "any" })
      .then((result) => {
        if (cancelled) return;
        setDays(result);
        setError("");
      })
      .catch(() => {
        if (!cancelled) {
          setDays([]);
          setError(tr.availabilityError);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [todayIso, officeId, version, tr.availabilityError]);

  const timesFor = (id: string) =>
    days
      ? days.map((day) => ({ ...day, slots: day.slots.filter((slot) => slot.providerId === id) }))
      : null;
  const shown =
    officeId === "any" || days === null
      ? order
      : order.filter((provider) =>
          (timesFor(provider.id) ?? []).some((day) => day.slots.length > 0),
        );

  return (
    // max-sm: phones get tighter spacing so the first open times fit on the
    // first screen, above the cookie notice.
    <section aria-labelledby="providers-title" className={`mt-12 ${quickTimes ? "max-sm:mt-3" : "max-sm:mt-6"}`}>
      {quickTimes && <QuickTimes days={days} first={firstTimes} />}
      <h2
        id="providers-title"
        className="text-[26px] font-bold leading-tight tracking-tight max-sm:text-[22px]"
      >
        {tr.providersTitle}
      </h2>
      {/* Phones skip it: the "Pick a time" line just above says the same. */}
      <p className="mt-1 text-[15px] text-ink-soft max-sm:hidden">{tr.providersSub}</p>

      <OfficeTabs
        value={officeId}
        onChange={(next) => {
          setOfficeId(next);
          // Each office has its own shareable address, e.g. /book?office=arrowhead.
          const url = new URL(window.location.href);
          if (next === "any") url.searchParams.delete("office");
          else url.searchParams.set("office", next);
          window.history.replaceState(null, "", url);
        }}
      />
      {officeId !== "any" && <OfficeInfo officeId={officeId} hours={hours} />}

      {error && <p className="mt-3 text-[14px] text-muted">{error}</p>}

      <div className="mt-5 space-y-4 max-sm:mt-4">
        {officeId !== "any" && days !== null && shown.length === 0 && (
          <p className="rounded-card border border-line-strong bg-white p-5 text-[15px] text-ink-soft">
            {tr.noOpeningsOffice}
          </p>
        )}
        {shown.map((provider) => (
          <ProviderCard key={provider.id} provider={provider} days={timesFor(provider.id)} />
        ))}
        {officeId !== "any" && shown.length > 0 && shown.length < order.length && (
          <p className="text-[14px] text-muted">{tr.othersElsewhere}</p>
        )}
      </div>
    </section>
  );
}

/**
 * Phones only: the first open time on each of the next three open days, with
 * who it is with, one tap from the form (see src/lib/quick-times.ts). The server puts them in the
 * page, so they show before any script has loaded, and a tap that early still
 * works: the button then submits the form and /book?time=… opens on that time.
 * The full lists follow below.
 */
function QuickTimes({ days, first }: { days: DayAvailability[] | null; first: QuickTime[] | null }) {
  const { openBooking, setProviderId, providerReasons, reason } = useBooking();
  const { lang, tr } = useLang();
  const next =
    days === null
      ? first
      : nextOpenTimes(days, getBookableProviders().map((provider) => provider.id), providerReasons, reason);
  if (next !== null && next.length === 0) return null;

  return (
    <div role="group" aria-label={tr.quickTimesTitle} data-quick-times className="mb-6 sm:hidden">
      <p className="text-[16px] font-bold leading-tight">{tr.quickTimesTitle}</p>
      <form action="/book" className="mt-2 grid grid-cols-3 gap-2">
        {next === null
          ? [0, 1, 2].map((n) => <span key={n} className="block h-[136px] animate-pulse rounded-lg bg-cream-deep" />)
          : next.map(({ iso, slot }) => {
              const provider = providerById(slot.providerId);
              const who = provider ? briefName(provider.name) : "";
              const area = officeById(slot.officeId)?.area ?? "";
              return (
                <button
                  key={slot.id}
                  type="submit"
                  name="time"
                  value={slot.id}
                  onClick={(event) => {
                    event.preventDefault();
                    setProviderId(slot.providerId as ProviderId);
                    openBooking(iso, { iso, slot });
                  }}
                  aria-label={[shortDate(iso, lang), slot.time, who, area].filter(Boolean).join(", ")}
                  className="focus-ring flex min-h-[136px] flex-col items-center rounded-lg bg-teal px-1 pb-2 pt-2.5 text-center text-white transition active:opacity-80"
                >
                  {provider && <ProviderAvatar provider={provider} size="quick" />}
                  {who && (
                    <span data-who className="mb-1 mt-1.5 block w-full truncate text-[13px] font-semibold leading-tight">{who}</span>
                  )}
                  <span className="block text-[13px] leading-tight">{shortDate(iso, lang)}</span>
                  <span className="mt-0.5 block text-[16px] font-bold leading-tight">{slot.time.toUpperCase()}</span>
                  <span className="mt-0.5 block w-full truncate text-[12px] leading-tight">{area}</span>
                </button>
              );
            })}
      </form>
    </div>
  );
}

/** Zocdoc-style location switch. */
function OfficeTabs({
  value,
  onChange,
}: {
  value: OfficeId | "any";
  onChange: (next: OfficeId | "any") => void;
}) {
  const { tr } = useLang();
  const options: { id: OfficeId | "any"; title: string; sub: string }[] = [
    { id: "any", title: tr.bothOffices, sub: getOffices().map((office) => office.area).join(" · ") },
    ...getOffices().map((office) => ({ id: office.id, title: office.name, sub: office.area })),
  ];
  return (
    // Phones: all three side by side in one row instead of wrapping onto two.
    <div
      role="radiogroup"
      aria-label={tr.chooseOffice}
      className="mt-5 flex flex-wrap gap-2 max-sm:mt-3 max-sm:grid max-sm:grid-cols-3"
    >
      {options.map((option) => {
        const active = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.id)}
            className={`focus-ring min-w-40 rounded-xl border px-4 py-2.5 text-left transition max-sm:min-w-0 max-sm:px-2.5 max-sm:py-2 ${
              active
                ? "border-ink bg-cream-deep"
                : "border-line-strong bg-white hover:border-ink/40"
            }`}
          >
            <span className="block text-[15px] font-semibold max-sm:text-[14px] max-sm:leading-tight">
              {option.title}
            </span>
            <span className="block text-[13px] text-ink-soft max-sm:mt-0.5 max-sm:text-[12px] max-sm:leading-tight">
              {option.sub}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Address, hours, directions and phone for the chosen office. */
function OfficeInfo({ officeId, hours }: { officeId: OfficeId; hours: OfficeHours | null }) {
  const { lang, tr } = useLang();
  const office = officeById(officeId);
  if (!office) return null;
  const BUTTON =
    "focus-ring inline-flex min-h-11 items-center rounded-lg border border-line-strong px-4 text-[15px] font-medium transition hover:border-ink/40";
  return (
    <div className="mt-4 grid gap-4 rounded-card border border-line-strong bg-white p-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="text-[15px]">
        <p className="font-semibold">
          {office.name} <span className="font-normal text-ink-soft">· {office.area}</span>
        </p>
        <p className="mt-0.5 text-ink-soft">{office.address.join(", ")}</p>
        <p className="mt-1 text-[14px] text-ink-soft">
          {tr.hoursLabel}:{" "}
          {hoursEmpty(hours) || !hours
            ? tr.callForHours(site.phone)
            : weekLines(hours[officeId], lang)
                .map((line) => `${line.days} ${line.hours ?? tr.closed}`)
                .join(" · ")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={office.maps} target="_blank" rel="noreferrer" className={BUTTON}>
          {tr.directions}
        </a>
        <PhoneLink href={site.phoneHref} className={BUTTON}>
          {site.phone}
        </PhoneLink>
      </div>
    </div>
  );
}

function ProviderCard({ provider, days }: { provider: Provider; days: DayAvailability[] | null }) {
  const { openBooking, setProviderId, todayIso } = useBooking();
  const { lang, tr } = useLang();
  const strip = useRef<HTMLDivElement>(null);

  const openDays = (days ?? []).filter((day) => day.slots.length > 0);
  const total = openDays.reduce((sum, day) => sum + day.slots.length, 0);
  const firstOpen = openDays[0];
  const offices = [
    ...new Set(openDays.flatMap((day) => day.slots.map((slot) => slot.officeId)).filter(Boolean)),
  ]
    .map((id) => officeById(id)?.name)
    .filter(Boolean);
  const languages = provider.languages
    .map((name) => (lang === "es" ? (LANGUAGE_ES[name] ?? name) : name))
    .join(", ");

  // Choosing on a card focuses the whole page on that provider.
  function book(iso: string, slot: DaySlot) {
    setProviderId(provider.id as ProviderId);
    openBooking(iso, { iso, slot });
  }
  function openDay(iso: string | null) {
    setProviderId(provider.id as ProviderId);
    openBooking(iso);
  }
  const scroll = (direction: 1 | -1) =>
    strip.current?.scrollBy({ left: direction * 3 * 112, behavior: "smooth" });

  return (
    <article className="rounded-card border border-line-strong bg-white p-5 shadow-[0_2px_0_rgba(18,16,12,0.04)] max-sm:p-4 sm:p-6">
      <div className="grid gap-5 max-sm:gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-7">
        {/* ---------------------------------------------------- profile -- */}
        <div className="flex gap-4 lg:flex-col">
          <ProviderAvatar provider={provider} size="card" />
          <div className="min-w-0">
            <h3 className="text-[19px] font-bold leading-tight tracking-tight">{provider.name}</h3>
            <p className="mt-0.5 text-[15px] text-ink-soft">{provider.cred}</p>
            {provider.zocdocReviews ? (
              <a
                href={zocdocReviewsHref(provider)}
                target="_blank"
                rel="noreferrer"
                className="focus-ring mt-1 inline-flex items-center gap-1 rounded text-[14px] text-ink-soft hover:underline"
              >
                <span aria-hidden="true" className="text-[#E0607E]">
                  ★
                </span>
                {provider.zocdocRating !== null && (
                  <span className="font-semibold text-ink">
                    {provider.zocdocRating.toFixed(2)} ·
                  </span>
                )}
                {tr.zocdocReviews(provider.zocdocReviews)}
              </a>
            ) : null}
            <p className="mt-1.5 text-[14px] text-ink-soft">
              {tr.speaks} {languages}
            </p>
            {/* Phones skip this line: each day's office is printed under its date. */}
            {offices.length > 0 && (
              <p className="mt-0.5 text-[14px] text-ink-soft max-sm:hidden">{offices.join(" · ")}</p>
            )}
            {/* Phones skip the profile link so the open times fit on the first screen. */}
            <a
              href={`/about#provider-${provider.id}`}
              className="focus-ring mt-2 inline-block text-[14px] font-medium link-underline max-sm:hidden"
            >
              {tr.viewProfile}
            </a>
          </div>
        </div>

        {/* ----------------------------------------------- availability -- */}
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-semibold">
              {days === null
                ? tr.loadingAvailability
                : firstOpen
                  ? tr.nextAvailable(
                      `${shortDate(firstOpen.iso, lang)} · ${firstOpen.slots[0].time.toUpperCase()}`,
                    )
                  : tr.noOpenings}
            </p>
            <div className="hidden items-center gap-1 sm:flex">
              <StripButton label={tr.earlierDays} onClick={() => scroll(-1)}>
                <ChevronLeft className="h-5 w-5" />
              </StripButton>
              <StripButton label={tr.laterDays} onClick={() => scroll(1)}>
                <ChevronRight className="h-5 w-5" />
              </StripButton>
            </div>
          </div>

          <div
            ref={strip}
            role="group"
            aria-label={tr.timesFor(provider.name)}
            className="mt-3 flex snap-x gap-2 overflow-x-auto pb-2"
          >
            {(days ?? placeholder(todayIso)).map((day) => (
              <DayColumn
                key={day.iso}
                day={day}
                lang={lang}
                loading={days === null}
                onTime={(slot) => book(day.iso, slot)}
                onMore={() => openDay(day.iso)}
              />
            ))}
          </div>

          {total > 0 && (
            <button
              type="button"
              onClick={() => openDay(firstOpen?.iso ?? null)}
              className="focus-ring mt-2 text-[15px] font-medium link-underline"
            >
              {tr.viewAllAvailability}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function DayColumn({
  day,
  lang,
  loading,
  onTime,
  onMore,
}: {
  day: DayAvailability;
  lang: Lang;
  loading: boolean;
  onTime: (slot: DaySlot) => void;
  onMore: () => void;
}) {
  const { tr } = useLang();
  const shown = day.slots.slice(0, PER_DAY);
  const extra = day.slots.length - shown.length;
  const officeNames = [
    ...new Set(day.slots.map((slot) => officeById(slot.officeId)?.area).filter(Boolean)),
  ];

  return (
    <div className="w-26 shrink-0 snap-start">
      <p className="text-center text-[13px] font-semibold leading-tight">
        {weekdayShort(day.iso, lang)}
      </p>
      <p className="text-center text-[13px] leading-tight text-ink-soft">
        {monthDay(day.iso, lang)}
      </p>
      <p className="mt-0.5 h-4 truncate text-center text-[11px] text-muted">
        {officeNames.join(" · ")}
      </p>
      <div className="mt-1.5 space-y-1.5">
        {loading ? (
          <span className="block h-9 animate-pulse rounded-md bg-cream-deep" />
        ) : shown.length === 0 ? (
          <span className="block rounded-md bg-cream-deep py-2 text-center text-[13px] text-muted">
            —
          </span>
        ) : (
          <>
            {shown.map((slot) => (
              <button
                key={slot.id}
                type="button"
                onClick={() => onTime(slot)}
                aria-label={`${weekdayShort(day.iso, lang)} ${monthDay(day.iso, lang)}, ${slot.time}${
                  officeById(slot.officeId) ? `, ${officeById(slot.officeId)?.name}` : ""
                }`}
                className="focus-ring block w-full rounded-md bg-gold py-2 text-center text-[14px] font-semibold text-teal transition hover:bg-gold-deep"
              >
                {slot.time.toUpperCase()}
              </button>
            ))}
            {extra > 0 && (
              <button
                type="button"
                onClick={onMore}
                className="focus-ring block w-full rounded-md border border-line-strong py-2 text-center text-[13px] font-medium transition hover:bg-cream"
              >
                {tr.moreTimes(extra)}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function StripButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="focus-ring flex h-9 w-9 items-center justify-center rounded-md text-ink transition hover:bg-cream-deep"
    >
      {children}
    </button>
  );
}

function placeholder(startIso: string): DayAvailability[] {
  return Array.from({ length: WINDOW }, (_, index) => ({
    iso: addDays(startIso, index),
    weekday: "",
    monthDay: "",
    slots: [],
  }));
}
