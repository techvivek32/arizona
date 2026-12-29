import type { AdSource } from "./ad-source";
import type { AdStep, AdVisitRow } from "./ad-steps";
import { getDb } from "./db";
import { arizonaTodayIso } from "./scheduling";

/** One document per day and ad, holding totals only (src/lib/ad-steps.ts). */
type AdVisitDoc = { _id: string; day: string; campaign: string; ad: string } & Partial<Record<AdStep, number>>;

export async function addAdStep(source: AdSource, step: AdStep): Promise<void> {
  const db = await getDb();
  const day = arizonaTodayIso();
  const campaign = source.campaign ?? "";
  const ad = source.ad ?? "";
  await db
    .collection<AdVisitDoc>("ad_visits")
    .updateOne({ _id: `${day}|${campaign}|${ad}` }, { $inc: { [step]: 1 }, $setOnInsert: { day, campaign, ad } }, { upsert: true });
}

export async function listAdVisits(sinceDay: string): Promise<AdVisitRow[]> {
  const db = await getDb();
  const docs = await db
    .collection<AdVisitDoc>("ad_visits")
    .find({ day: { $gte: sinceDay } })
    .sort({ day: -1 })
    .limit(5000)
    .toArray();
  return docs.map(({ day, campaign, ad, visit = 0, stay = 0, call = 0, time = 0, form = 0, code = 0 }) => ({ day, campaign, ad, visit, stay, call, time, form, code }));
}
