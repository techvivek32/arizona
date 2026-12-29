import type { DayAvailability, DaySlot } from "./availability";
import { timeToMinutes } from "./models";

export type QuickTime = { iso: string; slot: DaySlot };

/**
 * The first open time on each of the next three open days, for visitors from
 * our ads. Only providers who take the reason they came for, when any do.
 * Used by the server (so the times are in the page itself) and the browser.
 */
export function nextOpenTimes(
  days: DayAvailability[],
  bookable: readonly string[],
  providerReasons: Record<string, readonly string[]>,
  reason: string,
): QuickTime[] {
  const firstTimes = (fits: (providerId: string) => boolean) =>
    days
      .flatMap((day) => {
        const slots = day.slots
          .filter((slot) => slot.providerId && bookable.includes(slot.providerId) && fits(slot.providerId))
          .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
        return slots[0] ? [{ iso: day.iso, slot: slots[0] }] : [];
      })
      .slice(0, 3);
  const suited = firstTimes((id) => !providerReasons[id] || providerReasons[id].includes(reason));
  return suited.length > 0 ? suited : firstTimes(() => true);
}
