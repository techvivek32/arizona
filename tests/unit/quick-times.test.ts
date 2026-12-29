/** The next open times shown first to visitors from our ads.  npm test */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DayAvailability } from "@/lib/availability";
import { nextOpenTimes } from "@/lib/quick-times";

const day = (iso: string, ...slots: [string, string | null][]) =>
  ({ iso, slots: slots.map(([time, providerId]) => ({ id: `${iso} ${time} ${providerId}`, time, providerId, officeId: null })) }) as unknown as DayAvailability;
const times = (days: DayAvailability[], reasons = {}) =>
  nextOpenTimes(days, ["a", "b"], reasons, "Pregnancy Test").map(({ iso, slot }) => `${iso} ${slot.time} ${slot.providerId}`);

describe("next open times", () => {
  it("gives the earliest time on each of the next three open days", () => {
    const days = [day("d1", ["1:00 pm", "a"], ["9:30 am", "b"]), day("d2"), day("d3", ["8:00 am", "a"]), day("d4", ["8:00 am", "a"]), day("d5", ["8:00 am", "a"])];
    assert.deepEqual(times(days), ["d1 9:30 am b", "d3 8:00 am a", "d4 8:00 am a"]);
  });

  it("leaves out providers who can't be booked online", () => {
    assert.deepEqual(times([day("d1", ["8:00 am", "hidden"], ["8:30 am", null], ["9:00 am", "a"])]), ["d1 9:00 am a"]);
  });

  it("prefers providers who take the reason, and shows everyone when nobody does", () => {
    const days = [day("d1", ["8:00 am", "a"], ["9:00 am", "b"])];
    assert.deepEqual(times(days, { a: ["Annual"], b: ["Pregnancy Test"] }), ["d1 9:00 am b"]);
    assert.deepEqual(times(days, { a: ["Annual"], b: ["Annual"] }), ["d1 8:00 am a"]);
  });
});
