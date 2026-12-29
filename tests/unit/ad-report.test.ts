/** Admin → Meta ads: our visits, Meta's numbers and the bookings added up.  npm test */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adReport, withinDays } from "@/lib/ad-report";
import { firstToday } from "@/lib/ad-steps";
import { toAdDay } from "@/lib/meta-ads";
import type { Booking } from "@/lib/models";

const booking = (over: object) =>
  ({ status: "confirmed", patientType: "new", createdAt: "2026-12-23T18:00:00Z", source: { channel: "meta", campaign: "Dec", ad: "Test - EN" }, ...over }) as unknown as Booking;

describe("Meta ads report", () => {
  it("reads one of Meta's rows", () => {
    assert.deepEqual(
      toAdDay({ date_start: "2026-12-23", campaign_name: "Dec", ad_name: "Test - EN", spend: "12.34", impressions: "900", inline_link_clicks: "20", actions: [{ action_type: "link_click", value: "21" }, { action_type: "landing_page_view", value: "18" }] }),
      { day: "2026-12-23", campaign: "Dec", ad: "Test - EN", spend: 12.34, impressions: 900, clicks: 20, pageViews: 18 },
    );
    assert.equal(toAdDay({}).spend, 0);
  });

  it("puts the same ad's spend, visits and bookings on one line", () => {
    const { total, ads, days } = adReport(
      [booking({}), booking({ status: "cancelled" }), booking({ patientType: "existing", createdAt: "2026-12-24T05:00:00Z" })],
      [{ day: "2026-12-23", campaign: "Dec", ad: "Test - EN", visit: 10, stay: 8, call: 1, time: 5, form: 4, code: 3 }],
      [toAdDay({ date_start: "2026-12-23", campaign_name: "Dec", ad_name: "Test - EN!", spend: "20", impressions: "100", inline_link_clicks: "12" })],
    );
    assert.equal(ads.length, 1);
    assert.deepEqual(ads[0].title, "Test - EN");
    // 05:00 UTC on the 24th is still the 23rd in Arizona.
    assert.deepEqual(days.map((day) => day.key), ["2026-12-23"]);
    assert.deepEqual(total, { spend: 20, impressions: 100, clicks: 12, visit: 10, stay: 8, call: 1, time: 5, form: 4, code: 3, booked: 2, newPatients: 1, cancelled: 1 });
  });

  it("shows one campaign's share when it is picked", () => {
    const bookings = [booking({}), booking({ source: { channel: "meta", campaign: "Video", ad: "Clip" } }), booking({ source: { channel: "meta" } })];
    const visits = [{ day: "2026-12-23", campaign: "Video", ad: "Clip", visit: 6, stay: 4, call: 0, time: 2, form: 1, code: 1 }];
    const rows = [
      toAdDay({ date_start: "2026-12-23", campaign_name: "Dec", ad_name: "Test - EN", spend: "20" }),
      toAdDay({ date_start: "2026-12-23", campaign_name: "Video", ad_name: "Clip", spend: "15" }),
    ];
    const all = adReport(bookings, visits, rows);
    assert.deepEqual(all.campaigns.map((line) => [line.title, line.spend, line.booked]), [["Dec", 20, 1], ["Video", 15, 1], ["Campaign not recorded", 0, 1]]);
    const video = adReport(bookings, visits, rows, "Video");
    assert.deepEqual([video.total.spend, video.total.visit, video.total.booked, video.ads.length], [15, 6, 1, 1]);
    assert.equal(adReport(bookings, visits, rows, "").total.booked, 1);
  });

  it("keeps only the picked dates, by Arizona time", () => {
    const visit = (day: string) => ({ day, campaign: "Dec", ad: "A", visit: 1, stay: 0, call: 0, time: 0, form: 0, code: 0 });
    const picked = withinDays(
      // 05:00 UTC on the 24th is the 23rd in Arizona; 08:00 UTC is the 24th.
      [booking({ createdAt: "2026-12-24T05:00:00Z" }), booking({ createdAt: "2026-12-24T08:00:00Z" })],
      [visit("2026-12-22"), visit("2026-12-23"), visit("2026-12-24")],
      [toAdDay({ date_start: "2026-12-22", spend: "9" }), toAdDay({ date_start: "2026-12-23", spend: "4" })],
      "2026-12-23",
      "2026-12-23",
    );
    assert.deepEqual([picked.bookings.length, picked.visits.length, picked.meta.map((row) => row.spend)], [1, 1, [4]]);
  });

  it("counts a step once a day per browser", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
    assert.equal(firstToday("visit", "2026-12-23", store), true);
    assert.equal(firstToday("visit", "2026-12-23", store), false);
    assert.equal(firstToday("form", "2026-12-23", store), true);
    assert.equal(firstToday("visit", "2026-12-24", store), true);
    assert.equal(firstToday("visit", "2026-12-24", null), true);
  });
});
