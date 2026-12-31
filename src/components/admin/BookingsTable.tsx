"use client";

import { usePanel } from "./panel-context";
import { insuranceLabel } from "@/lib/practice";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Booking } from "@/lib/models";
import { formatShort } from "@/lib/availability";
import { formatDob } from "@/lib/dob";
import { arizonaTodayIso, officeById, shortProviderName } from "@/lib/scheduling";
import BookForPatient from "./BookForPatient";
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
import { Notice, StatusBadge, UpdatedBadge } from "./ui";

/** Confirmed shows by default; a cancelled booking moves to Cancelled. */
const FILTERS: StatusFilter[] = ["confirmed", "upcoming", "cancelled"];

export default function BookingsTable({ initial }: { initial: Booking[] }) {
  const panel = usePanel();
  const [bookings, setBookings] = useState(initial);
  const [filters, update] = useBookingFilters("confirmed");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  const todayIso = arizonaTodayIso();

  const rows = useMemo(() => filterBookings(bookings, filters, todayIso).sort(byWhen), [bookings, filters, todayIso]);
  const counts = useMemo(() => statusCounts(bookings, todayIso), [bookings, todayIso]);

  async function patchStatus(id: string, status: "confirmed" | "cancelled") {
    if (
      status === "cancelled" &&
      !window.confirm("Cancel this appointment? The time opens up for others.")
    ) {
      return;
    }
    setBusyId(id);
    setError("");
    setOk("");
    try {
      const response = await fetch(`/api/admin/bookings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Could not update the booking");
        return;
      }
      setBookings((prev) => prev.map((item) => (item.id === id ? data.booking : item)));
      setOk(
        status === "cancelled"
          ? "Appointment cancelled — it is now under Cancelled."
          : "Appointment restored — it is back under Confirmed.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id: string) {
    const booking = bookings.find((item) => item.id === id);
    const toCome = booking?.status === "confirmed" && booking.date >= arizonaTodayIso();
    if (
      !window.confirm(
        toCome
          ? "Move this booking to the Archive? The visit stays on: its time stays booked and the patient still gets reminders. If the patient isn't coming, press Cancel instead."
          : "Delete this booking? It moves to Admin → Archive, where you can restore it or delete it permanently. The dashboard still counts it.",
      )
    ) {
      return;
    }
    setBusyId(id);
    setError("");
    try {
      const response = await fetch(`/api/admin/bookings/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json();
        setError(data.error ?? "Could not delete the booking");
        return;
      }
      setBookings((prev) => prev.filter((item) => item.id !== id));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusPills options={FILTERS} filters={filters} update={update} counts={counts} />
        <SearchAndSelects filters={filters} update={update} />
        <MatchCount rows={rows} total={bookings.length} />
        <div className="ml-auto">
          <BookForPatient
            onBooked={(booking, emailed) => {
              setBookings((prev) => [booking, ...prev]);
              setOk(
                `Booked ${booking.patient.firstName} ${booking.patient.lastName} — ${formatShort(booking.date)}, ${booking.time}.` +
                  (emailed
                    ? " Confirmation emailed."
                    : " The confirmation email could not be sent."),
              );
            }}
          />
        </div>
      </div>

      <DateFilters filters={filters} update={update} todayIso={todayIso} />

      <Notice tone="error">{error}</Notice>
      <Notice tone="ok">{ok}</Notice>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-mist bg-white">
        <table className="w-full min-w-[920px] border-collapse text-left text-[14px]">
          <thead className="border-b border-mist bg-shell/70 text-[11px] uppercase tracking-wide text-plum-soft">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Patient</th>
              <th className="px-4 py-2.5 font-semibold">Appointment</th>
              <th className="px-4 py-2.5 font-semibold">Visit</th>
              <th className="px-4 py-2.5 font-semibold">Status</th>
              <th className="px-4 py-2.5 text-right font-semibold">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mist">
            {rows.map((booking) => {
              const checkedIn = Boolean(booking.intake?.submittedAt);
              const emails = [
                booking.confirmationSentAt ? "Confirmation sent" : "No confirmation sent",
                booking.reminders?.threeDay && "3-day reminder sent",
                booking.reminders?.oneDay && "1-day reminder sent",
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <tr key={booking.id} className="align-top transition hover:bg-shell/40">
                  <td className="px-4 py-3">
                    <p className="font-semibold">
                      {booking.patient.firstName} {booking.patient.lastName}
                      {booking.patientType === "new" && (
                        <span className="ml-1.5 rounded bg-wine-soft px-1 py-0.5 align-middle text-[10px] font-bold uppercase text-wine-deep">
                          New
                        </span>
                      )}
                    </p>
                    <p className="text-[12px] text-plum-soft">{booking.patient.email}</p>
                    {booking.patient.phone && <p className="text-[12px] text-plum-soft">{booking.patient.phone}</p>}
                    <p className="text-[12px] text-plum-soft">DOB {formatDob(booking.patient.dob)}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <p className="font-medium">
                      {formatShort(booking.date)} · {booking.time}
                    </p>
                    <p className="text-[12px] text-plum-soft">
                      {booking.providerId ? shortProviderName(booking.providerId) : "—"} ·{" "}
                      {officeById(booking.officeId)?.area ?? "—"}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p>{booking.reason}</p>
                    <p className="text-[12px] text-plum-soft">
                      {booking.insurance
                        ? `${insuranceLabel(booking.insurance)}${booking.insurance.unlisted ? " (verify — not on our list)" : ""}`
                        : "Self Pay"}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <StatusBadge status={booking.status} />
                      <UpdatedBadge at={booking.patientUpdatedAt} />
                    </div>
                    <div
                      className="mt-1.5 flex flex-wrap gap-1 text-[11px] font-semibold"
                      title={emails}
                    >
                      <span
                        className={`rounded px-1.5 py-0.5 ${
                          checkedIn ? "bg-sage-soft text-sage-ink" : "bg-shell text-plum-soft"
                        }`}
                      >
                        {checkedIn ? "✓ Check-in" : "No check-in"}
                      </span>
                      {booking.via === "guest" && (
                        <span className="rounded bg-shell px-1.5 py-0.5 text-plum-soft">Guest</span>
                      )}
                      {booking.via === "staff" && (
                        <span className="rounded bg-shell px-1.5 py-0.5 text-plum-soft">
                          By staff
                        </span>
                      )}
                      {booking.source && <AdTag source={booking.source} />}
                      {booking.lang === "es" && (
                        <span className="rounded bg-shell px-1.5 py-0.5 text-plum-soft">ES</span>
                      )}
                      {!booking.confirmationSentAt && (
                        <span className="rounded bg-wine-soft px-1.5 py-0.5 text-wine-deep">
                          No email
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={`${panel.base}/bookings/${booking.id}`}
                        className="focus-ring inline-flex min-h-9 items-center rounded-lg border border-line-strong px-3 text-[13px] font-semibold transition hover:bg-shell"
                      >
                        View
                      </Link>
                      {booking.status === "confirmed" ? (
                        <button
                          type="button"
                          disabled={busyId === booking.id}
                          onClick={() => patchStatus(booking.id, "cancelled")}
                          className="focus-ring inline-flex min-h-9 items-center rounded-lg px-2.5 text-[13px] font-semibold text-wine transition hover:bg-wine-soft disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === booking.id}
                          onClick={() => patchStatus(booking.id, "confirmed")}
                          className="focus-ring inline-flex min-h-9 items-center rounded-lg px-2.5 text-[13px] font-semibold text-plum transition hover:bg-shell disabled:opacity-60"
                        >
                          Restore
                        </button>
                      )}
                      {/* Deleting a booking (and its check-in photos) is for admins only. */}
                      {panel.role === "admin" && (
                        <button
                          type="button"
                          disabled={busyId === booking.id}
                          onClick={() => remove(booking.id)}
                          aria-label={`Delete booking for ${booking.patient.firstName} ${booking.patient.lastName}`}
                          className="focus-ring inline-flex min-h-9 items-center rounded-lg px-2.5 text-[13px] font-semibold text-plum-soft transition hover:bg-shell hover:text-wine disabled:opacity-60"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-plum-soft">
                  No bookings match this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
