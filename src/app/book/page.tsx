import type { Metadata } from "next";
import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import MetaOfferBanner from "@/components/MetaOfferBanner";
import AdVisit from "@/components/analytics/AdVisit";
import { adOffer, adSourceFromCookies, cleanChannel, SOURCE_COOKIE } from "@/lib/ad-source";
import ProfilePanel from "@/components/ProfilePanel";
import ProviderSlots from "@/components/ProviderSlots";
import { BookingProvider, type Reschedule } from "@/components/booking-context";
import { LangProvider, LanguageToggle } from "@/components/lang-context";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/lang-server";
import { defaultVisitReason, practice, pregnancyReason } from "@/lib/practice";
import { getBookableProviders } from "@/lib/providers";
import AlreadyBookedNotice from "@/components/AlreadyBookedNotice";
import { appointmentLabel } from "@/lib/appointment-label";
import { getUserSession } from "@/lib/auth";
import { manageToken } from "@/lib/booking-links";
import { nextOpenTimes } from "@/lib/quick-times";
import { getAvailability, getBookingByToken, getOfficeHours, getProviderReasons, hasStarted, nextUpcomingBooking } from "@/lib/repo";
import { arizonaTodayIso, isOfficeId, isProviderId } from "@/lib/scheduling";

export const metadata: Metadata = {
  title: `Book an appointment — ${practice.name}`,
  description: `Book an appointment for free with ${practice.name}, ${practice.specialty} at ${practice.addressLine}.`,
};

// Reads the language cookie and reschedule links, so it is per-request.
export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;

/**
 * Open to everyone, Zocdoc-style: the providers and their real open times
 * come first. Picking a time opens that provider's form — visit reason (from
 * their own list), insurance, new or existing, then who the patient is,
 * confirmed by a signed-in account or a 6-digit emailed code.
 */
export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const lang = await getLang();
  // Opening times come from this week's plan, like everything else here.
  const [hours, providerReasons] = await Promise.all([
    getOfficeHours(),
    getProviderReasons().catch(() => ({})),
  ]);
  const tr = t(lang);
  // The practice's date, not the server's (UTC is a day ahead after 5 pm in Arizona).
  const todayIso = arizonaTodayIso();

  // "Book again" / "Reschedule" links pre-select the provider and office.
  const search = await searchParams;
  const first = (key: string) => {
    const value = search[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const office = first("office");
  const provider = first("provider");

  // `reschedule` carries the signed appointment link, so it works the same for
  // signed-in patients and guests. Only an upcoming, confirmed visit can move.
  const token = first("reschedule");
  let reschedule: Reschedule = null;
  if (token) {
    const target = await getBookingByToken(token).catch(() => null);
    if (target && target.status === "confirmed" && !hasStarted(target)) {
      reschedule = {
        token,
        label: appointmentLabel(target, lang),
        reason: target.reason,
        reasonNote: target.reasonNote,
        insurance: target.insurance,
        patientType: target.patientType,
        address: target.patient.address,
        hasIdPhoto: Boolean(target.idPhotoId),
      };
    }
  }

  // One upcoming appointment at a time online: a signed-in patient who has
  // one is told up front (guests find out once their email is confirmed).
  const session = reschedule ? null : await getUserSession().catch(() => null);
  const upcoming = session ? await nextUpcomingBooking(session.email).catch(() => null) : null;

  // Came from one of our Facebook / Instagram ads: this click
  // (utm_source / fbclid on the link) or an earlier one (the proxy's cookies).
  const jar = await cookies();
  const adCookies = [SOURCE_COOKIE, "awsp_fbclid"]
    .map((name) => {
      const value = jar.get(name)?.value;
      return value ? `${name}=${value}` : "";
    })
    .filter(Boolean)
    .join("; ");
  const parked = adSourceFromCookies(adCookies);
  const taggedMeta = cleanChannel(first("utm_source")) === "meta";
  const fromMeta = !reschedule && (taggedMeta || Boolean(first("fbclid")) || parked?.channel === "meta");
  // The page repeats what that ad said, and starts on the visit it was about.
  const offer = adOffer(taggedMeta ? first("utm_content") : parked?.ad);

  const lists: Record<string, readonly string[]> = providerReasons;
  const adReason =
    offer === "pregnancy-test"
      ? pregnancyReason(getBookableProviders().map((item) => lists[item.id] ?? []))
      : undefined;

  // Ad visitors get the next open times in the page itself, before any script
  // has loaded. /book?time=… is one of them tapped that early.
  const quickTimes = fromMeta && !upcoming;
  const wanted = reschedule || upcoming ? undefined : first("time");
  const bookable: string[] = getBookableProviders().map((item) => item.id);
  const openDays =
    quickTimes || wanted
      ? await getAvailability(todayIso, 14, {
          officeId: isOfficeId(office) ? office : null,
          allowedProviders: bookable,
        }).catch(() => null)
      : null;
  const firstTimes = openDays && nextOpenTimes(openDays, bookable, lists, adReason ?? defaultVisitReason);
  const initialTime = wanted
    ? (openDays ?? []).flatMap((day) => day.slots.filter((slot) => slot.id === wanted).map((slot) => ({ iso: day.iso, slot })))[0]
    : undefined;

  return (
    <LangProvider initial={lang}>
      <BookingProvider
        todayIso={todayIso}
        providerReasons={providerReasons}
        // /book?office=arrowhead opens on that office's tab.
        initialOfficeId={isOfficeId(office) ? office : "any"}
        initialProviderId={isProviderId(provider) ? provider : "any"}
        initialReschedule={reschedule}
        // From a free pregnancy test ad: start on that reason (still changeable).
        initialReason={fromMeta ? adReason : undefined}
        initialTime={initialTime}
      >
        <div lang={lang} className="min-h-screen bg-cream text-ink">
          {/* Phones (max-sm) get a tighter header so the first open times show
              on the first screen — most visitors from ads arrive here on a phone. */}
          <div className="mx-auto max-w-6xl px-5 py-8 max-sm:py-5 lg:px-8 lg:py-12">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/"
                className="focus-ring text-[15px] font-medium text-ink-soft link-underline"
              >
                ← <span className="sm:hidden">{tr.backHome}</span>
                <span className="max-sm:hidden">{practice.name}</span>
              </Link>
              <LanguageToggle />
            </div>

            {reschedule && (
              <p
                role="status"
                className="mt-5 rounded-xl border border-teal/30 bg-teal-soft px-4 py-3 text-[15px] text-teal"
              >
                <strong>{tr.rescheduling}</strong> {tr.reschedulingNote(reschedule.label)}
              </p>
            )}
            {upcoming && (
              <AlreadyBookedNotice
                label={appointmentLabel(upcoming, lang)}
                manageToken={manageToken(upcoming.id)}
                className="mt-5"
              />
            )}
            {fromMeta && <AdVisit />}
            {fromMeta && !upcoming && <MetaOfferBanner lang={lang} offer={offer} className="mt-5 max-sm:mt-4" />}

            {/* Ad visitors on phones: just the name on one line, so the next open
                times (ProviderSlots) come right under the offer. */}
            <div className={`mt-6 ${fromMeta ? "max-sm:mt-3" : "max-sm:mt-4"}`}>
              <div className="flex gap-5 max-sm:gap-4">
                  <Image
                    src="/logo.png"
                    alt={practice.photoAlt}
                    width={120}
                    height={120}
                    preload={!fromMeta}
                    className={`h-24 w-24 shrink-0 rounded-xl border border-line bg-white object-contain p-1.5 max-sm:h-16 max-sm:w-16 max-sm:p-1 ${
                      fromMeta ? "max-sm:hidden" : ""
                    }`}
                  />
                  <div className="pt-1 max-sm:pt-0">
                    <h1
                      className={`text-[30px] font-bold leading-tight tracking-tight ${
                        fromMeta ? "max-sm:text-[17px]" : "max-sm:text-[22px]"
                      }`}
                    >
                      {practice.name}
                    </h1>
                    <p
                      className={`mt-1 text-[16px] font-medium text-ink-soft max-sm:mt-0.5 max-sm:text-[15px] ${
                        fromMeta ? "max-sm:hidden" : ""
                      }`}
                    >
                      {practice.specialty}
                    </p>
                    {/* Phones: each office's address is one tap away in the tabs below. */}
                    <p className="mt-0.5 text-[16px] text-ink-soft max-sm:hidden">{practice.addressLine}</p>
                    {/* Ad visitors on phones have the offer banner above instead, so
                        the first open times still fit on the first screen. */}
                    <p
                      className={`mt-2 text-[15px] font-medium text-teal max-sm:mt-1 max-sm:text-[14px] ${
                        fromMeta ? "max-sm:hidden" : ""
                      }`}
                    >
                      {tr.bookSubtitle}
                    </p>
                  </div>
                </div>
            </div>

            <ProviderSlots hours={hours} quickTimes={quickTimes} firstTimes={firstTimes} />

            <div className="mt-12 max-w-3xl">
              <ProfilePanel hours={hours} />
            </div>
          </div>
        </div>
      </BookingProvider>
    </LangProvider>
  );
}
