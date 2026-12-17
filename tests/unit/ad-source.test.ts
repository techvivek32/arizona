/**
 * Which ad brought a booking — the cookie the proxy writes and the bookings
 * API reads (src/lib/ad-source.ts).  npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adSourceFromCookies, adSourceLabel, readAdSource } from "@/lib/ad-source";

describe("ad source on bookings", () => {
  it("reads the channel and campaign the proxy parked", () => {
    assert.deepEqual(readAdSource("meta|AWS - Bookings - Dec 2026"), { channel: "meta", campaign: "AWS - Bookings - Dec 2026" });
    assert.deepEqual(readAdSource(encodeURIComponent("meta|AWS - Bookings - Dec 2026")), { channel: "meta", campaign: "AWS - Bookings - Dec 2026" });
    assert.deepEqual(readAdSource("google|"), { channel: "google" });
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
});
