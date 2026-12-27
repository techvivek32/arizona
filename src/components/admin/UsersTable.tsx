"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatShort } from "@/lib/availability";
import { initialsOf, shortDate } from "@/lib/format";
import { filterPatients, PATIENT_GROUPS, type PatientFilters, type PatientGroup, type PatientRow } from "@/lib/patient-rows";
import { arizonaTodayIso } from "@/lib/scheduling";
import { DateFilters, SearchAndSelects, useBookingFilters } from "./booking-filters";
import { BTN_DANGER, BTN_QUIET, FIELD, Notice } from "./ui";

type Sort = "newest" | "name" | "bookings" | "visit";

const GROUP_LABELS: Record<PatientGroup, string> = {
  all: "All",
  upcoming: "Upcoming visit",
  visited: "Visited before",
  cancelled: "Cancelled",
  never: "Never booked",
  norecord: "No old record",
};

export default function UsersTable({ initial }: { initial: PatientRow[] }) {
  const [users, setUsers] = useState(initial);
  const [filters, update] = useBookingFilters("all");
  const [group, setGroup] = useState<PatientGroup>("all");
  const [kind, setKind] = useState<PatientFilters["kind"]>("all");
  const [count, setCount] = useState<PatientFilters["count"]>("any");
  const [dateBy, setDateBy] = useState<PatientFilters["dateBy"]>("visit");
  const [sort, setSort] = useState<Sort>("newest");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function remove(user: PatientRow) {
    setBusyId(user.id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/admin/users/${user.id}`, { method: "DELETE" });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error ?? "Could not delete this patient");
        return;
      }

      setUsers((prev) => prev.filter((row) => row.id !== user.id));
      setConfirmId(null);
      setNotice(
        `Moved ${user.name} to the Archive` +
          (data.archivedBookings
            ? ` with ${data.archivedBookings} booking${data.archivedBookings === 1 ? "" : "s"}` +
              (data.freedSlots ? `, ${data.freedSlots} slot(s) freed.` : ".")
            : ".") +
          " Restore or delete permanently from Admin → Archive.",
      );
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusyId(null);
    }
  }

  const todayIso = arizonaTodayIso();
  const { query, office, provider, day, from, to } = filters;

  // Everything but the group, so each pill shows how many it would list.
  const inGroup = useMemo(() => {
    const rest = { kind, count, query, office, provider, dateBy, day, from, to };
    return Object.fromEntries(
      PATIENT_GROUPS.map((value) => [value, filterPatients(users, { ...rest, group: value }, todayIso)]),
    ) as Record<PatientGroup, PatientRow[]>;
  }, [users, kind, count, query, office, provider, dateBy, day, from, to, todayIso]);

  const rows = useMemo(() => {
    const sorted = [...inGroup[group]];
    switch (sort) {
      case "name":
        return sorted.sort((a, b) => a.name.localeCompare(b.name));
      case "bookings":
        return sorted.sort((a, b) => b.bookingsTotal - a.bookingsTotal);
      case "visit":
        return sorted.sort((a, b) => (b.lastBookingDate ?? "").localeCompare(a.lastBookingDate ?? ""));
      default:
        return sorted;
    }
  }, [inGroup, group, sort]);

  const filtered = group !== "all" || kind !== "all" || count !== "any" || office !== "all" || provider !== "all" || Boolean(query || day || from || to);
  function clearAll() {
    update({ query: "", office: "all", provider: "all", day: "", from: "", to: "" });
    setGroup("all");
    setKind("all");
    setCount("any");
    setDateBy("visit");
  }

  const accounts = users.filter((user) => user.kind === "account").length;
  const booked = users.filter((user) => user.bookingsTotal > 0).length;
  const noRecord = users.filter((user) => user.noRecord).length;

  return (
    <div className="mt-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile value={users.length} label={`Patients · ${accounts} with an account, ${users.length - accounts} guests`} />
        <Tile value={booked} label="Have booked" />
        <Tile value={users.filter((user) => user.bookingsUpcoming > 0).length} label="With an upcoming visit" />
        <Tile value={users.length - booked - noRecord} label="Registered, never booked" />
      </div>
      {noRecord > 0 && (
        <p className="mt-3 text-[14px] text-plum-soft">
          {noRecord} older accounts show <strong className="font-semibold">No record</strong>: they registered before the first
          booking still kept here, so any earlier bookings of theirs can&apos;t be counted.
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-1.5">
        {PATIENT_GROUPS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={group === value}
            onClick={() => setGroup(value)}
            className={`focus-ring rounded-full px-3.5 py-1.5 text-[14px] font-semibold transition ${
              group === value ? "bg-wine text-white" : "border border-line-strong bg-white hover:bg-shell"
            }`}
          >
            {GROUP_LABELS[value]} <span className="font-normal opacity-80">({inGroup[value].length})</span>
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <SearchAndSelects filters={filters} update={update} placeholder="Search name, email or phone" label="Search patients" />
        <select
          aria-label="Account or guest"
          value={kind}
          onChange={(event) => setKind(event.target.value as PatientFilters["kind"])}
          className={`${FIELD} w-auto!`}
        >
          <option value="all">Accounts and guests</option>
          <option value="account">With an account</option>
          <option value="guest">Guests</option>
        </select>
        <select
          aria-label="Number of bookings"
          value={count}
          onChange={(event) => setCount(event.target.value as PatientFilters["count"])}
          className={`${FIELD} w-auto!`}
        >
          <option value="any">Any number of bookings</option>
          <option value="one">1 booking</option>
          <option value="more">2 or more bookings</option>
        </select>
        <select
          aria-label="Sort by"
          value={sort}
          onChange={(event) => setSort(event.target.value as Sort)}
          className={`${FIELD} w-auto!`}
        >
          <option value="newest">Newest first</option>
          <option value="name">Name A–Z</option>
          <option value="visit">Latest visit</option>
          <option value="bookings">Most bookings</option>
        </select>
        <span className="text-[14px] text-plum-soft">
          {rows.length} of {users.length}
        </span>
        {filtered && (
          <button
            type="button"
            onClick={clearAll}
            className="focus-ring rounded-full px-3 py-1.5 text-[14px] font-semibold text-wine hover:bg-wine-soft"
          >
            Clear all filters
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="mt-3 flex flex-col gap-1 text-[13px] font-semibold text-plum-soft">
          Dates are
          <select
            value={dateBy}
            onChange={(event) => setDateBy(event.target.value as PatientFilters["dateBy"])}
            className={`${FIELD} w-auto! py-1.5!`}
          >
            <option value="visit">Appointment date</option>
            <option value="added">Date added</option>
          </select>
        </label>
        <DateFilters filters={filters} update={update} todayIso={todayIso} />
      </div>

      <Notice tone="error">{error}</Notice>
      <Notice tone="ok">{notice}</Notice>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-mist bg-white">
        <table className="w-full min-w-[760px] border-collapse text-left text-[14px]">
          <thead className="bg-shell text-[13px] uppercase tracking-wide text-plum-soft">
            <tr>
              <th className="px-4 py-3 font-semibold">Patient</th>
              <th className="px-4 py-3 font-semibold">Added</th>
              <th className="px-4 py-3 font-semibold">Last sign-in</th>
              <th className="px-4 py-3 font-semibold">Bookings</th>
              <th className="px-4 py-3 font-semibold">Latest visit</th>
              <th className="px-4 py-3 font-semibold" />
            </tr>
          </thead>
          <tbody className="divide-y divide-mist">
            {rows.map((user) => (
              <tr key={user.id}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-wine-soft text-[13px] font-bold text-wine">
                      {initialsOf(user.name)}
                    </span>
                    <div>
                      <p className="font-semibold">
                        {user.name || "No name"}
                        {user.kind === "guest" && (
                          <span className="ml-1.5 rounded bg-shell px-1.5 py-0.5 text-[11px] font-semibold text-plum-soft">
                            Guest
                          </span>
                        )}
                      </p>
                      <p className="text-[13px] text-plum-soft">{user.email}</p>
                      {user.phone && <p className="text-[13px] text-plum-soft">{user.phone}</p>}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-plum-soft">
                  {user.createdAt ? shortDate(user.createdAt) : "—"}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-plum-soft">
                  {user.lastLoginAt ? shortDate(user.lastLoginAt) : "—"}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-shell px-2.5 py-1 text-[12px] font-semibold">
                      {user.noRecord ? "No record" : `${user.bookingsTotal} total`}
                    </span>
                    {user.bookingsUpcoming > 0 && (
                      <span className="rounded-full bg-sage-soft px-2.5 py-1 text-[12px] font-semibold text-sage-ink">
                        {user.bookingsUpcoming} upcoming
                      </span>
                    )}
                    {user.bookingsCancelled > 0 && (
                      <span className="rounded-full bg-wine-soft px-2.5 py-1 text-[12px] font-semibold text-wine-deep">
                        {user.bookingsCancelled} cancelled
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-plum-soft">
                  {user.lastBookingDate ? formatShort(user.lastBookingDate) : "—"}
                </td>
                <td className="px-4 py-3">
                  {confirmId === user.id ? (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <span className="text-[13px] text-plum-soft">
                        Delete
                        {user.bookingsTotal > user.bookingsArchived
                          ? ` + ${user.bookingsTotal - user.bookingsArchived} booking(s)`
                          : ""}
                        ?
                      </span>
                      <button
                        type="button"
                        disabled={busyId === user.id}
                        onClick={() => remove(user)}
                        className={BTN_DANGER}
                      >
                        {busyId === user.id ? "Deleting…" : "Yes"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === user.id}
                        onClick={() => setConfirmId(null)}
                        className={BTN_QUIET}
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <div className="flex justify-end gap-2">
                      <Link
                        href={user.kind === "guest" ? `/admin/bookings/${user.visits[0].bookingId}` : `/admin/users/${user.id}`}
                        className="focus-ring inline-flex rounded-lg border border-line-strong bg-white px-3 py-2 text-[14px] font-semibold transition hover:bg-shell"
                      >
                        {user.kind === "guest" ? "View booking" : "View"}
                      </Link>
                      {/* A guest has no account to delete; their bookings are deleted one by one. */}
                      {user.kind === "account" && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmId(user.id);
                            setError("");
                            setNotice("");
                          }}
                          className={BTN_DANGER}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-plum-soft">
                  {users.length === 0
                    ? "No one has booked or registered yet."
                    : "No patient matches these filters."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-2xl border border-mist bg-white p-5">
      <p className="font-display text-[2rem] leading-none tabular-nums text-wine">{value}</p>
      <p className="mt-2 text-[14px] text-plum-soft">{label}</p>
    </div>
  );
}
