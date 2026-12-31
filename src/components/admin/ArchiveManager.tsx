"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatShort } from "@/lib/availability";
import { shortDate } from "@/lib/format";
import type { Booking } from "@/lib/models";
import type { ArchivedPatient } from "@/lib/repo";
import { arizonaTodayIso, officeById, shortProviderName } from "@/lib/scheduling";
import {
  AdTag,
  byWhen,
  DateFilters,
  filterBookings,
  MatchCount,
  SearchAndSelects,
  StatusPills,
  statusCounts,
  useBookingFilters,
  type StatusFilter,
} from "./booking-filters";
import { BTN_DANGER, BTN_QUIET, FIELD, Notice, StatusBadge, UpdatedBadge } from "./ui";

type Kind = "bookings" | "patients";
type Action = "restore" | "delete";
/** The same filters as Admin → Bookings, plus "All": an archive holds both. */
const STATUSES: StatusFilter[] = ["all", "confirmed", "upcoming", "cancelled"];

/**
 * Admin → Archive. Deleted bookings and patients wait here: tick some, then
 * restore them or delete them for good (after a confirmation). The dashboard
 * keeps counting them either way. Bookings have the same filters as
 * Admin → Bookings; ticking and the actions only ever touch the rows the
 * filters show, so nothing hidden is restored or deleted by accident.
 */
export default function ArchiveManager({ bookings: initialBookings, patients: initialPatients }: { bookings: Booking[]; patients: ArchivedPatient[] }) {
  const [kind, setKind] = useState<Kind>("bookings");
  const [bookings, setBookings] = useState(initialBookings);
  const [patients, setPatients] = useState(initialPatients);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [filters, update] = useBookingFilters("all");
  // Latest appointment date first (Dec 25, Dec 24, …) unless staff pick otherwise.
  const [sort, setSort] = useState<"archived" | "appointment">("appointment");
  const [patientQuery, setPatientQuery] = useState("");

  const todayIso = arizonaTodayIso();
  const bookingRows = useMemo(() => {
    const matched = filterBookings(bookings, filters, todayIso);
    // The server sends them most recently archived first.
    return sort === "appointment" ? matched.sort((a, b) => byWhen(b, a)) : matched;
  }, [bookings, filters, todayIso, sort]);
  const patientRows = useMemo(() => {
    const term = patientQuery.trim().toLowerCase();
    if (!term) return patients;
    return patients.filter((patient) => `${patient.name} ${patient.email}`.toLowerCase().includes(term));
  }, [patients, patientQuery]);
  const counts = useMemo(() => statusCounts(bookings, todayIso), [bookings, todayIso]);

  // Only rows on screen count as ticked, so a filter can't hide a ticked row
  // that Restore or Delete would then still act on.
  const ids = useMemo(
    () => (kind === "bookings" ? bookingRows : patientRows).map((row) => row.id),
    [kind, bookingRows, patientRows],
  );
  const chosen = ids.filter((id) => selected.has(id));
  const allSelected = ids.length > 0 && chosen.length === ids.length;
  const count = chosen.length;
  const noun = kind === "bookings" ? (count === 1 ? "booking" : "bookings") : count === 1 ? "patient" : "patients";

  const switchTo = (next: Kind) => {
    setKind(next);
    setSelected(new Set());
    setConfirming(false);
    setError("");
    setOk("");
  };
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  useEffect(() => {
    if (!confirming) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setConfirming(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirming, busy]);

  async function run(action: Action) {
    if (!chosen.length) return;
    setBusy(true);
    setError("");
    setOk("");
    try {
      const response = await fetch("/api/admin/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, action, ids: chosen }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "That didn't work — please try again");
        return;
      }
      // Reload both tabs: restoring a patient brings their bookings back too.
      const fresh = await fetch("/api/admin/archive").then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (fresh) {
        setBookings(fresh.bookings);
        setPatients(fresh.patients);
      }
      setSelected(new Set());
      setConfirming(false);
      const n = data.count ?? 0;
      const what = kind === "bookings" ? (n === 1 ? "booking" : "bookings") : n === 1 ? "patient" : "patients";
      if (action === "delete") {
        setOk(`Deleted ${n} ${what} permanently. The dashboard's booking counts are unchanged.`);
      } else {
        const left = kind === "bookings" ? (data.skipped?.length ?? 0) : (data.skippedBookings ?? 0);
        setOk(
          `Restored ${n} ${what}.` +
            (left
              ? ` ${left} booking${left === 1 ? "" : "s"} stayed in the Archive — that time has been booked by someone else.`
              : ""),
        );
      }
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  /** A visit archived early that the patient won't come to: frees its time and emails them. */
  async function cancelVisit(booking: Booking) {
    if (!window.confirm("Cancel this visit? Its time opens for others and the patient is emailed that it is cancelled.")) return;
    setBusy(true);
    setError("");
    setOk("");
    try {
      const response = await fetch(`/api/admin/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "Could not cancel the visit");
        return;
      }
      setBookings((current) => current.map((item) => (item.id === booking.id ? data.booking : item)));
      setOk("Visit cancelled — its time is open again.");
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  const stillOn = (booking: Booking) =>
    booking.keptVisit === true && booking.status === "confirmed" && booking.date >= todayIso;
  const chosenStillOn = kind === "bookings" ? bookingRows.filter((row) => selected.has(row.id) && stillOn(row)).length : 0;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Archive" className="flex gap-1.5">
          {(["bookings", "patients"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={kind === option}
              onClick={() => switchTo(option)}
              className={`focus-ring rounded-full px-4 py-2 text-[14px] font-semibold capitalize transition ${
                kind === option ? "bg-wine text-white" : "border border-line-strong bg-white hover:bg-shell"
              }`}
            >
              {option} <span className="opacity-75">({option === "bookings" ? bookings.length : patients.length})</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN_QUIET} disabled={!count || busy} onClick={() => void run("restore")}>
            Restore{count ? ` (${count})` : ""}
          </button>
          <button type="button" className={BTN_DANGER} disabled={!count || busy} onClick={() => setConfirming(true)}>
            Delete permanently{count ? ` (${count})` : ""}
          </button>
        </div>
      </div>

      {kind === "bookings" ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <StatusPills options={STATUSES} filters={filters} update={update} counts={counts} />
            <SearchAndSelects filters={filters} update={update} />
            <select
              aria-label="Sort"
              value={sort}
              onChange={(event) => setSort(event.target.value as "archived" | "appointment")}
              className={`${FIELD} w-auto!`}
            >
              <option value="appointment">Appointment date — latest first</option>
              <option value="archived">Recently archived first</option>
            </select>
            <MatchCount rows={bookingRows} total={bookings.length} />
          </div>
          <DateFilters filters={filters} update={update} todayIso={todayIso} />
        </>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            value={patientQuery}
            onChange={(event) => setPatientQuery(event.target.value)}
            placeholder="Search name or email"
            aria-label="Search patients"
            className={`${FIELD} sm:max-w-xs`}
          />
          <span className="text-[14px] text-plum-soft">
            {patientRows.length} of {patients.length}
          </span>
        </div>
      )}

      {!confirming && (
        <>
          <Notice tone="error">{error}</Notice>
          <Notice tone="ok">{ok}</Notice>
        </>
      )}

      {ids.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-mist bg-white p-6 text-plum-soft">
          {kind === "bookings"
            ? bookings.length
              ? "No archived bookings match these filters."
              : "No archived bookings."
            : patients.length
              ? "No archived patients match this search."
              : "No archived patients."}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-mist bg-white">
          <table className="w-full min-w-[920px] text-left text-[14px]">
            <thead className="border-b border-mist bg-shell text-[12px] font-semibold uppercase tracking-wide text-plum-soft">
              <tr>
                <th className="w-12 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label={`Select all ${kind} shown`}
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(ids))}
                    className="h-4 w-4 accent-[#7c2c3e]"
                  />
                </th>
                {kind === "bookings" ? (
                  <>
                    <th className="px-3 py-3">Patient</th>
                    <th className="px-3 py-3">Appointment</th>
                    <th className="px-3 py-3">Visit</th>
                    <th className="px-3 py-3">Status</th>
                  </>
                ) : (
                  <>
                    <th className="px-3 py-3">Patient</th>
                    <th className="px-3 py-3">Email</th>
                    <th className="px-3 py-3">Bookings</th>
                  </>
                )}
                <th className="px-3 py-3">Archived</th>
                <th className="px-3 py-3">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist">
              {kind === "bookings"
                ? bookingRows.map((booking) => (
                    <tr key={booking.id} className={selected.has(booking.id) ? "bg-wine-soft/40" : undefined}>
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${booking.patient.firstName} ${booking.patient.lastName}`}
                          checked={selected.has(booking.id)}
                          onChange={() => toggle(booking.id)}
                          className="h-4 w-4 accent-[#7c2c3e]"
                        />
                      </td>
                      <td className="px-3 py-3 font-semibold text-plum">
                        {booking.patient.firstName} {booking.patient.lastName}
                        {booking.patientType === "new" && (
                          <span className="ml-1.5 rounded bg-wine-soft px-1 py-0.5 align-middle text-[10px] font-bold uppercase text-wine-deep">
                            New
                          </span>
                        )}
                        <span className="block text-[13px] font-normal text-plum-soft">{booking.patient.email}</span>
                        {booking.patient.phone && (
                          <span className="block text-[12px] font-normal text-plum-soft">{booking.patient.phone}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {formatShort(booking.date)} · {booking.time}
                        <span className="block text-[12px] text-plum-soft">
                          {booking.providerId ? shortProviderName(booking.providerId) : "—"} ·{" "}
                          {officeById(booking.officeId)?.area ?? "—"}
                        </span>
                      </td>
                      <td className="px-3 py-3">{booking.reason}</td>
                      <td className="px-3 py-3">
                        <StatusBadge status={booking.status} /> <UpdatedBadge at={booking.patientUpdatedAt} />
                        {stillOn(booking) && (
                          <span className="mt-1.5 block text-[12px] text-plum-soft">
                            Time still booked ·{" "}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void cancelVisit(booking)}
                              aria-label={`Cancel visit for ${booking.patient.firstName} ${booking.patient.lastName}`}
                              className="focus-ring font-semibold text-wine link-underline disabled:opacity-60"
                            >
                              Cancel visit
                            </button>
                          </span>
                        )}
                        {booking.source && (
                          <AdTag source={booking.source} className="mt-1.5 block w-fit text-[11px] font-semibold" />
                        )}
                      </td>
                      <td className="px-3 py-3 text-plum-soft">
                        {shortDate(booking.archivedAt ?? "")}
                        {booking.archivedBy ? <span className="block text-[12px]">by {booking.archivedBy}</span> : null}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Link href={`/admin/bookings/${booking.id}`} className="focus-ring font-semibold text-wine link-underline">
                          View
                        </Link>
                      </td>
                    </tr>
                  ))
                : patientRows.map((patient) => (
                    <tr key={patient.id} className={selected.has(patient.id) ? "bg-wine-soft/40" : undefined}>
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${patient.name}`}
                          checked={selected.has(patient.id)}
                          onChange={() => toggle(patient.id)}
                          className="h-4 w-4 accent-[#7c2c3e]"
                        />
                      </td>
                      <td className="px-3 py-3 font-semibold text-plum">{patient.name}</td>
                      <td className="px-3 py-3 text-plum-soft">{patient.email}</td>
                      <td className="px-3 py-3 tabular-nums">{patient.bookings}</td>
                      <td className="px-3 py-3 text-plum-soft">
                        {shortDate(patient.archivedAt)}
                        {patient.archivedBy ? <span className="block text-[12px]">by {patient.archivedBy}</span> : null}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Link href={`/admin/users/${patient.id}`} className="focus-ring font-semibold text-wine link-underline">
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}

      {confirming && (
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center bg-plum/50 p-0 sm:items-center sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) setConfirming(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="purge-title"
            aria-describedby="purge-body"
            className="w-full max-w-lg rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl"
          >
            <h2 id="purge-title" className="font-display text-[1.4rem] font-semibold text-plum">
              Delete {count} {noun} permanently?
            </h2>
            <div id="purge-body" className="mt-3 space-y-2 text-[15px] text-plum-soft">
              <p>
                {kind === "bookings"
                  ? "The patient's details, check-in answers and photos, and emails sent about these bookings are erased."
                  : "Their account, every booking's patient details, check-in photos, emails and chats are erased."}
              </p>
              {chosenStillOn > 0 && (
                <p className="font-semibold text-wine-deep">
                  {chosenStillOn === 1 ? "1 of these visits is" : `${chosenStillOn} of these visits are`} still to come. The
                  time opens for others, and the patient gets no reminder and no email about it.
                </p>
              )}
              <p className="font-semibold text-plum">The dashboard&apos;s booking counts stay the same.</p>
              <p>This can&apos;t be undone.</p>
            </div>
            <Notice tone="error">{error}</Notice>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setConfirming(false)} autoFocus>
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run("delete")}
                className="focus-ring inline-flex items-center justify-center rounded-lg bg-wine px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-wine-deep disabled:opacity-60"
              >
                {busy ? "Deleting…" : "Delete permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

