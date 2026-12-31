/**
 * Which ad brought a booking — the cookie the proxy writes and the bookings
 * API reads (src/lib/ad-source.ts).  npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adOffer, adSourceFromCookies, adSourceLabel, readAdSource } from "@/lib/ad-source";

describe("ad source on bookings", () => {
  it("reads the channel and campaign the proxy parked", () => {
    assert.deepEqual(readAdSource("meta|AWS - Bookings - Dec 2026"), { channel: "meta", campaign: "AWS - Bookings - Dec 2026" });
    assert.deepEqual(readAdSource(encodeURIComponent("meta|AWS - Bookings - Dec 2026")), { channel: "meta", campaign: "AWS - Bookings - Dec 2026" });
    assert.deepEqual(readAdSource("google|"), { channel: "google" });
  });

  it("reads which ad in the campaign, when the link named it", () => {
    assert.deepEqual(readAdSource("meta|AWS - Bookings - Dec 2026|Free Pregnancy Test - EN"), {
      channel: "meta",
      campaign: "AWS - Bookings - Dec 2026",
      ad: "Free Pregnancy Test - EN",
    });
    assert.deepEqual(adSourceFromCookies("awsp_src=meta%7CDec%7CPregnancy%20Care%20-%20EN"), {
      channel: "meta",
      campaign: "Dec",
      ad: "Pregnancy Care - EN",
    });
    assert.deepEqual(readAdSource("meta||Ad only"), { channel: "meta", ad: "Ad only" });
    assert.deepEqual(readAdSource("meta|Dec|"), { channel: "meta", campaign: "Dec" });
  });

  it("treats Facebook and Instagram tags as Meta", () => {
    for (const raw of ["facebook|x", "fb|x", "Instagram|x", "IG|x"]) assert.equal(readAdSource(raw)?.channel, "meta", raw);
    assert.equal(adSourceLabel({ channel: "meta" }), "Meta ad");
    assert.equal(adSourceLabel({ channel: "google" }), "Google ad");
    assert.equal(adSourceLabel({ channel: "newsletter" }), "Newsletter link");
  });

  it("drops anything that isn't a plain name", () => {
    assert.equal(readAdSource(""), null);
    assert.equal(readAdSource("|campaign"), null);
    assert.equal(readAdSource("<script>|x")?.channel, "script");
    assert.equal(readAdSource("meta|<b>Dec</b>")?.campaign, "bDec/b");
    assert.equal(readAdSource(`meta|${"x".repeat(200)}`)?.campaign?.length, 80);
  });

  it("finds it among the request's cookies, else a recent Meta click", () => {
    assert.deepEqual(adSourceFromCookies("a=1; awsp_src=meta%7CDec; b=2"), { channel: "meta", campaign: "Dec" });
    assert.deepEqual(adSourceFromCookies(`awsp_fbclid=fb.1.${Date.now() - 86_400_000}.abc`), { channel: "meta" });
    // A click older than the 30 days a booking is credited for doesn't count.
    assert.equal(adSourceFromCookies(`awsp_fbclid=fb.1.${Date.now() - 40 * 86_400_000}.abc`), null);
    assert.equal(adSourceFromCookies("awsp_consent2=granted"), null);
    assert.equal(adSourceFromCookies(null), null);
  });

  it("knows what each ad promised from its name", () => {
    for (const ad of ["New Patients - EN", "New Patients - ES", " new patients "]) assert.equal(adOffer(ad), "new-patients", ad);
    for (const ad of ["Free Pregnancy Test - EN", "Pregnancy Care - EN", "Video - Free Pregnancy Test - EN", "", undefined, null]) assert.equal(adOffer(ad), "pregnancy-test", String(ad));
  });
});
