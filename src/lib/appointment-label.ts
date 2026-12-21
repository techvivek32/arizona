import { shortDate, type Lang } from "./i18n";
import { officeById, shortProviderName } from "./scheduling";

/** "Tue, Dec 22 · 2:00 PM · Dr. Shah · Maryvale" — how a visit is named to the patient. */
export function appointmentLabel(
  booking: { date: string; time: string; providerId?: string | null; officeId?: string | null },
  lang: Lang,
): string {
  return [
    `${shortDate(booking.date, lang)} · ${booking.time.toUpperCase()}`,
    booking.providerId ? shortProviderName(booking.providerId) : null,
    officeById(booking.officeId)?.area ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
}
