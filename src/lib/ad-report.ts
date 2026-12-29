import { cleanCampaign } from "./ad-source";
import type { AdVisitRow } from "./ad-steps";
import type { MetaAdDay } from "./meta-ads";
import type { Booking } from "./models";

/** One line of the report: an ad, or a day. Visits are ours; spend, views and clicks are Meta's. */
export type AdTotals = {
  spend: number;
  impressions: number;
  clicks: number;
  visit: number;
  stay: number;
  call: number;
  time: number;
  form: number;
  code: number;
  booked: number;
  newPatients: number;
  cancelled: number;
};
export type AdLine = AdTotals & { key: string; title: string; note?: string };

const zero = (): AdTotals => ({
  spend: 0, impressions: 0, clicks: 0, visit: 0, stay: 0, call: 0, time: 0, form: 0, code: 0, booked: 0, newPatients: 0, cancelled: 0,
});

/** The Arizona date (UTC−7 all year) of a moment. */
export const arizonaDay = (iso: string) => new Date(Date.parse(iso) - 7 * 3_600_000).toISOString().slice(0, 10);

/** The campaign a booking came from, spelled the way the report groups it ("" when not recorded). */
export const bookingCampaign = (booking: Booking) => cleanCampaign(booking.source?.campaign);

/** Only what happened from one Arizona date to another, both included. */
export function withinDays(bookings: Booking[], visits: AdVisitRow[], meta: MetaAdDay[], from: string, to: string) {
  const inside = (day: string) => day >= from && day <= to;
  return {
    bookings: bookings.filter((booking) => booking.createdAt && inside(arizonaDay(booking.createdAt))),
    visits: visits.filter((row) => inside(row.day)),
    meta: meta.filter((row) => inside(row.day)),
  };
}

/** Everything added up, or just one campaign's share when `only` is given. */
export function adReport(bookings: Booking[], visits: AdVisitRow[], meta: MetaAdDay[], only: string | null = null) {
  const total = zero();
  const ads = new Map<string, AdLine>();
  const days = new Map<string, AdLine>();
  const campaigns = new Map<string, AdLine>();

  const add = (day: string, rawCampaign: string, rawAd: string, part: Partial<AdTotals>) => {
    // Ad links carry the names through cleanCampaign, so Meta's go through it too.
    const campaign = cleanCampaign(rawCampaign);
    if (only !== null && campaign !== only) return;
    const ad = cleanCampaign(rawAd);
    const adKey = `${campaign}|${ad}`;
    const adLine = ads.get(adKey) ?? { key: adKey, title: ad || "Ad not recorded", note: campaign || undefined, ...zero() };
    const dayLine = days.get(day) ?? { key: day, title: day, ...zero() };
    const campaignLine = campaigns.get(campaign) ?? { key: campaign, title: campaign || "Campaign not recorded", ...zero() };
    campaigns.set(campaign, campaignLine);
    ads.set(adKey, adLine);
    days.set(day, dayLine);
    for (const [name, value] of Object.entries(part) as [keyof AdTotals, number][]) {
      total[name] += value;
      adLine[name] += value;
      dayLine[name] += value;
      campaignLine[name] += value;
    }
  };

  for (const row of meta) {
    add(row.day, row.campaign, row.ad, { spend: row.spend, impressions: row.impressions, clicks: row.clicks });
  }
  for (const row of visits) {
    add(row.day, row.campaign, row.ad, { visit: row.visit, stay: row.stay, call: row.call, time: row.time, form: row.form, code: row.code });
  }
  for (const booking of bookings) {
    if (!booking.createdAt) continue;
    const confirmed = booking.status === "confirmed";
    add(arizonaDay(booking.createdAt), booking.source?.campaign ?? "", booking.source?.ad ?? "", {
      booked: confirmed ? 1 : 0,
      newPatients: confirmed && booking.patientType === "new" ? 1 : 0,
      cancelled: confirmed ? 0 : 1,
    });
  }

  return {
    total,
    ads: [...ads.values()].sort((a, b) => b.booked - a.booked || b.visit - a.visit || b.spend - a.spend || a.title.localeCompare(b.title)),
    campaigns: [...campaigns.values()].sort((a, b) => b.booked - a.booked || b.spend - a.spend || b.visit - a.visit || a.title.localeCompare(b.title)),
    days: [...days.values()].sort((a, b) => b.key.localeCompare(a.key)),
  };
}
