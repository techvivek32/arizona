/**
 * Which ad (if any) brought a patient to book — kept in our own database only.
 *
 * An ad link carries utm_source / utm_campaign (Meta: utm_source=meta and the
 * campaign name). The proxy parks them in a first-party cookie on arrival;
 * when that browser books, the booking notes the channel and campaign. Nothing
 * here is sent to Meta, Google or anyone else: it lets the office count real
 * bookings per campaign (cost per booking = ad spend ÷ these bookings), which
 * the ad platforms can't see because their tags only load after "Allow".
 *
 * Shared by the proxy's cookie format and the bookings API — keep in step
 * with SOURCE_COOKIE in src/proxy.ts (repeated there as a literal).
 */

export const SOURCE_COOKIE = "awsp_src";
/** How long an ad click still counts for a booking (the cookie's lifetime). */
export const SOURCE_DAYS = 30;

/** `ad`: which ad in the campaign (utm_content, the ad's name in Meta). */
export type AdSource = { channel: string; campaign?: string; ad?: string };

/**
 * What the ad promised, from its name (utm_content): "New Patients - EN" and
 * "New Patients - ES" welcome new patients; every other ad so far offers the
 * free pregnancy test. /book opens on the same words and visit reason.
 */
export type AdOffer = "new-patients" | "pregnancy-test";
export const adOffer = (ad: string | null | undefined): AdOffer =>
  /^new patients\b/i.test((ad ?? "").trim()) ? "new-patients" : "pregnancy-test";

/** "Meta ad", "Google ad", or "Newsletter link" for any other tagged link — for staff screens. */
export function adSourceLabel(source: AdSource): string {
  if (source.channel === "meta") return "Meta ad";
  if (source.channel === "google") return "Google ad";
  return `${source.channel.charAt(0).toUpperCase()}${source.channel.slice(1)} link`;
}

/** A channel name from utm_source: "fb", "Facebook", "IG" all mean Meta. */
export function cleanChannel(raw: string | null | undefined): string {
  const value = (raw ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 20);
  if (["fb", "facebook", "ig", "instagram", "meta"].includes(value)) return "meta";
  if (["google", "googleads", "adwords", "gads"].includes(value)) return "google";
  return value;
}

export function cleanCampaign(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[^\p{L}\p{N} _.,&()/+–-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 80);
}

/**
 * The cookie's value: "meta|AWS - Bookings - Dec 2026|Free Pregnancy Test - EN"
 * (channel|campaign|ad), URI-encoded by the cookie layer. Cookies written
 * before the ad was noted have just "channel|campaign".
 */
export function readAdSource(value: string | null | undefined): AdSource | null {
  if (!value) return null;
  let text = value;
  try {
    text = decodeURIComponent(value);
  } catch {
    // Keep the raw value.
  }
  const [rawChannel, rawCampaign, rawAd] = text.split("|");
  const channel = cleanChannel(rawChannel);
  if (!channel) return null;
  const campaign = cleanCampaign(rawCampaign);
  const ad = cleanCampaign(rawAd);
  return { channel, ...(campaign ? { campaign } : {}), ...(ad ? { ad } : {}) };
}

/** The ad source from a request's cookies: utm cookie first, else a Meta click id. */
export function adSourceFromCookies(cookieHeader: string | null | undefined): AdSource | null {
  if (!cookieHeader) return null;
  const cookies = new Map<string, string>();
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) cookies.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
  }
  const parked = readAdSource(cookies.get(SOURCE_COOKIE));
  if (parked) return parked;
  // Clicked a Meta ad whose link had no utm tags: still a Meta ad, if the
  // click ("fb.1.<ms>.<id>") was within the same 30 days the utm cookie lasts.
  const clickedAt = Number(cookies.get("awsp_fbclid")?.split(".")[2]);
  return clickedAt && Date.now() - clickedAt < SOURCE_DAYS * 86_400_000 ? { channel: "meta" } : null;
}
