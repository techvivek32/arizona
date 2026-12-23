import { safeError } from "./log";

/**
 * Reads the ad account's own numbers from Meta (spend, views, clicks) for
 * Admin → Meta ads. Read-only and one way: nothing about patients or bookings
 * is ever sent. Needs a token with the ads_read permission only.
 */
const TOKEN = process.env.META_ADS_READ_TOKEN ?? "";
const ACCOUNT = (process.env.META_AD_ACCOUNT_ID ?? "").replace(/\D/g, "");
/** Meta retires versions after about a year or two; META_ADS_GRAPH_VERSION changes it without a deploy. */
const VERSION = process.env.META_ADS_GRAPH_VERSION || "v27.0";
const GRAPH = process.env.META_ADS_GRAPH_URL || "https://graph.facebook.com";

/** One ad on one day, as Ads Manager counts it. */
export type MetaAdDay = {
  day: string;
  campaign: string;
  ad: string;
  spend: number;
  impressions: number;
  clicks: number;
  pageViews: number;
};

export type MetaAdNumbers =
  | { state: "off" }
  | { state: "error"; message: string }
  | { state: "ok"; rows: MetaAdDay[]; fetchedAt: string };

type InsightRow = {
  date_start?: string;
  campaign_name?: string;
  ad_name?: string;
  spend?: string;
  impressions?: string;
  inline_link_clicks?: string;
  actions?: { action_type: string; value: string }[];
};

const number = (value: string | undefined) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function toAdDay(row: InsightRow): MetaAdDay {
  return {
    day: row.date_start ?? "",
    campaign: row.campaign_name ?? "",
    ad: row.ad_name ?? "",
    spend: number(row.spend),
    impressions: number(row.impressions),
    clicks: number(row.inline_link_clicks),
    pageViews: number(row.actions?.find((action) => action.action_type === "landing_page_view")?.value),
  };
}

const KEEP_MS = 5 * 60_000;
let kept: { key: string; at: number; value: MetaAdNumbers } | null = null;

/** Kept for 5 minutes, so opening the page often doesn't run into Meta's limits. */
export async function metaAdNumbers(sinceDay: string, today: string): Promise<MetaAdNumbers> {
  if (!TOKEN || !ACCOUNT) return { state: "off" };
  const key = `${sinceDay}|${today}`;
  if (kept?.key === key && Date.now() - kept.at < KEEP_MS) return kept.value;

  const params = new URLSearchParams({
    level: "ad",
    time_increment: "1",
    time_range: JSON.stringify({ since: sinceDay, until: today }),
    fields: "campaign_name,ad_name,spend,impressions,inline_link_clicks,actions",
    limit: "500",
  });
  try {
    const rows: MetaAdDay[] = [];
    let after = "";
    for (let page = 0; page < 20; page += 1) {
      if (after) params.set("after", after);
      const response = await fetch(`${GRAPH}/${VERSION}/act_${ACCOUNT}/insights?${params}`, {
        // In a header, not the address, so it can't end up in a log.
        headers: { Authorization: `Bearer ${TOKEN}` },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      const data = (await response.json()) as {
        data?: InsightRow[];
        paging?: { next?: string; cursors?: { after?: string } };
        error?: { message?: string; code?: number };
      };
      if (!response.ok || !data.data) {
        console.error("meta ads numbers refused", response.status, data.error?.code, data.error?.message);
        return {
          state: "error",
          message:
            data.error?.code === 190
              ? "Meta says the access token has expired or was removed. A new one is needed."
              : "Meta refused the request. The access token may not have permission to read this ad account.",
        };
      }
      rows.push(...data.data.map(toAdDay));
      after = data.paging?.next ? (data.paging.cursors?.after ?? "") : "";
      if (!after) break;
    }
    const value: MetaAdNumbers = { state: "ok", rows, fetchedAt: new Date().toISOString() };
    kept = { key, at: Date.now(), value };
    return value;
  } catch (error) {
    console.error("meta ads numbers failed", safeError(error));
    return { state: "error", message: "Couldn't reach Meta just now. Reload the page in a minute." };
  }
}
