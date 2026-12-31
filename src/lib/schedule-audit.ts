import { audit, type AuditAction } from "./audit";
import { requireTeam } from "./auth";
import { getAllProviders } from "./providers";
import type { ScheduleRow } from "./scheduling";

/**
 * Activity log lines for appointment slots and holidays: who opened or closed
 * which day or time. Only dates, times, providers and offices, never a patient.
 */
type ScheduleAction = Extract<AuditAction, `holiday.${string}` | `slot.${string}` | `schedule.${string}`>;

export async function auditSchedule(action: ScheduleAction, detail: string): Promise<void> {
  await audit(await requireTeam(), action, null, { detail: detail.slice(0, 300) });
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
/** "2027-01-01" -> "Fri, Jan 1, 2027". */
export const auditDay = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));

/** "Dr. Shah, Maryvale". */
export function auditPlace(providerId: string | null, officeId: string | null): string {
  const provider = getAllProviders().find((item) => item.id === providerId)?.name ?? providerId;
  const office = officeId && officeId[0].toUpperCase() + officeId.slice(1);
  return [provider, office].filter(Boolean).join(", ");
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** The days a week plan leaves open: "open Mon, Tue, Thu", or "no open days". */
export function auditOpenDays(rows: readonly Pick<ScheduleRow, "weekday">[]): string {
  const open = [1, 2, 3, 4, 5, 6, 0].filter((day) => rows.some((row) => row.weekday === day));
  return open.length > 0 ? `open ${open.map((day) => WEEKDAYS[day]).join(", ")}` : "no open days";
}
