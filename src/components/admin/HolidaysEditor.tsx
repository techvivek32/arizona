"use client";

import { useState } from "react";
import { DateInput } from "@/components/form-fields";
import { formatShort } from "@/lib/availability";
import type { Holiday, HolidayChange } from "@/lib/repo";
import { arizonaTodayIso, officeById, shortProviderName } from "@/lib/scheduling";
import { BTN_PRIMARY, BTN_QUIET, FIELD, Notice } from "./ui";

/** "Thu, Dec 24, 2026" */
const when = (iso: string) => `${formatShort(iso)}, ${iso.slice(0, 4)}`;
const times = (count: number) => `${count} open time${count === 1 ? "" : "s"}`;

type Response = HolidayChange & { holidays: Holiday[]; error?: string };

/**
 * Days the practice is closed. Adding one closes every time that day, for
 * every provider at both offices; removing it opens them again from the week
 * plan. Booked appointments are never cancelled here — they are listed so the
 * office can call those patients.
 */
export default function HolidaysEditor({ initial, onChanged }: { initial: Holiday[]; onChanged?: () => void }) {
  const today = arizonaTodayIso();
  const [holidays, setHolidays] = useState(initial);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editReason, setEditReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [kept, setKept] = useState<HolidayChange["keptBooked"]>([]);

  async function send(method: string, body: object, describe: (data: Response) => string): Promise<boolean> {
    setBusy(true);
    setError("");
    setOk("");
    setKept([]);
    try {
      const response = await fetch("/api/admin/holidays", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as Response;
      if (!response.ok) {
        setError(data.error ?? "Could not save the holiday");
        return false;
      }
      setHolidays(data.holidays);
      setOk(describe(data));
      setKept(data.keptBooked ?? []);
      onChanged?.();
      return true;
    } catch {
      setError("Could not reach the server");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const done = await send("POST", { date, reason }, (data) =>
      `${when(data.holiday!.date)} is now a holiday (${data.holiday!.reason}) — ${times(data.closed)} closed.`,
    );
    if (done) {
      setDate("");
      setReason("");
    }
  }

  async function save(from: string) {
    const done = await send("PATCH", { from, date: editDate, reason: editReason }, (data) =>
      data.holiday!.date === from
        ? `Saved — ${when(from)}: ${data.holiday!.reason}.`
        : `Moved to ${when(data.holiday!.date)} (${times(data.closed)} closed there). ${when(from)} is open again (${times(data.reopened)}).`,
    );
    if (done) setEditing(null);
  }

  async function remove(holiday: Holiday) {
    if (
      !window.confirm(
        `Remove the holiday on ${when(holiday.date)} (${holiday.reason})?\n\nThat day's appointment times open for booking again.`,
      )
    ) {
      return;
    }
    await send("DELETE", { date: holiday.date }, (data) =>
      `Removed — ${when(holiday.date)} is open for booking again (${times(data.reopened)}).`,
    );
  }

  const upcoming = holidays.filter((holiday) => holiday.date >= today);
  const past = holidays.filter((holiday) => holiday.date < today).reverse();

  return (
    <div className="mt-3 rounded-2xl border border-mist bg-white p-5">
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-plum-soft">
          Date
          <DateInput
            value={date}
            min={today}
            onChange={(event) => setDate(event.target.value)}
            className={`${FIELD} w-auto!`}
            aria-label="Holiday date"
          />
        </label>
        <label className="flex min-w-60 flex-1 flex-col gap-1 text-[13px] font-semibold text-plum-soft">
          Reason
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={80}
            placeholder="e.g. Christmas"
            className={FIELD}
            aria-label="Holiday reason"
          />
        </label>
        <button type="submit" disabled={busy || !date} className={BTN_PRIMARY}>
          {busy ? "Saving…" : "+ Add holiday"}
        </button>
      </form>

      <Notice tone="error">{error}</Notice>
      <Notice tone="ok">{ok}</Notice>
      {kept.length > 0 && (
        <div className="mt-3 rounded-lg bg-wine-soft px-3 py-2.5 text-[14px] text-wine-deep">
          <p className="font-semibold">
            Still booked that day — these appointments were kept. Call the patients to move them:
          </p>
          <ul className="mt-1 list-disc pl-5">
            {kept.map((slot) => (
              <li key={`${slot.date}|${slot.time}|${slot.providerId}`}>
                {formatShort(slot.date)} · {slot.time} · {slot.providerId ? shortProviderName(slot.providerId) : "—"} ·{" "}
                {officeById(slot.officeId)?.area ?? "—"}
                {slot.patients.length > 0 && <> — {slot.patients.join(", ")}</>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ul className="mt-4 divide-y divide-mist border-t border-mist">
        {upcoming.length === 0 && <li className="py-3 text-[14px] text-plum-soft">No upcoming holidays.</li>}
        {upcoming.map((holiday) =>
          editing === holiday.date ? (
            <li key={holiday.date} className="flex flex-wrap items-end gap-3 py-3">
              <DateInput
                value={editDate}
                min={today}
                onChange={(event) => setEditDate(event.target.value)}
                className={`${FIELD} w-auto!`}
                aria-label="New date"
              />
              <input
                value={editReason}
                onChange={(event) => setEditReason(event.target.value)}
                maxLength={80}
                className={`${FIELD} min-w-60 flex-1`}
                aria-label="New reason"
              />
              <button type="button" disabled={busy || !editDate} onClick={() => save(holiday.date)} className={BTN_PRIMARY}>
                Save
              </button>
              <button type="button" disabled={busy} onClick={() => setEditing(null)} className={BTN_QUIET}>
                Cancel
              </button>
            </li>
          ) : (
            <li key={holiday.date} className="flex flex-wrap items-center gap-3 py-3">
              <p className="mr-auto text-[15px]">
                <span className="font-semibold">{when(holiday.date)}</span>
                <span className="text-plum-soft"> — {holiday.reason}</span>
                <span className="ml-2 rounded bg-shell px-1.5 py-0.5 text-[11px] font-bold uppercase text-plum-soft">
                  Closed
                </span>
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(holiday.date);
                  setEditDate(holiday.date);
                  setEditReason(holiday.reason);
                }}
                className={BTN_QUIET}
              >
                Edit
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => remove(holiday)}
                aria-label={`Remove the holiday on ${when(holiday.date)}`}
                className="focus-ring inline-flex min-h-9 items-center rounded-lg px-2.5 text-[13px] font-semibold text-wine transition hover:bg-wine-soft disabled:opacity-60"
              >
                Delete
              </button>
            </li>
          ),
        )}
      </ul>

      {past.length > 0 && (
        <details className="mt-3 text-[14px] text-plum-soft">
          <summary className="cursor-pointer font-semibold">Past holidays ({past.length})</summary>
          <ul className="mt-2 space-y-1 pl-4">
            {past.map((holiday) => (
              <li key={holiday.date}>
                {when(holiday.date)} — {holiday.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
