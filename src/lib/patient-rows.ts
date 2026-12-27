/**
 * Admin → Patients: one row per person, whether they registered an account or
 * booked as a guest (most do), with every booking of theirs — including the
 * ones the office moved to the Archive after the visit. Bookings deleted for
 * good are not here. No database code, so the page and the tests share it.
 */

export type PatientVisit = {
  bookingId: string;
  date: string;
  status: "confirmed" | "cancelled";
  officeId: string | null;
  providerId: string | null;
  archived: boolean;
};

export type PatientRow = {
  /** The account id, or "guest-<newest booking id>". */
  id: string;
  kind: "account" | "guest";
  name: string;
  email: string;
  phone: string;
  /** Registered, or for a guest when they first booked (ISO). */
  createdAt: string;
  lastLoginAt: string | null;
  bookingsTotal: number;
  bookingsUpcoming: number;
  bookingsCancelled: number;
  bookingsArchived: number;
  lastBookingDate: string | null;
  /**
   * An account older than the first booking we still hold, with none of its own.
   * Until Nov 18, 2026 "Delete" erased a booking for good, so "never booked"
   * would be a guess: the page says "No record" instead.
   */
  noRecord: boolean;
  /** Newest appointment first. */
  visits: PatientVisit[];
};

export type AccountInput = { id: string; name: string; email: string; createdAt: string; lastLoginAt: string | null };
export type BookingInput = PatientVisit & {
  userId: string | null;
  email: string;
  name: string;
  phone: string;
  createdAt: string;
};

const isUpcoming = (visit: PatientVisit, today: string) =>
  // An archived booking gave its time back, so it isn't an upcoming visit.
  visit.status === "confirmed" && !visit.archived && visit.date >= today;
const isPast = (visit: PatientVisit, today: string) => visit.status === "confirmed" && visit.date < today;

export function buildPatientRows(
  accounts: AccountInput[],
  bookings: BookingInput[],
  /** Accounts in the Archive: they and their bookings stay off this page. */
  archived: { id: string; email: string }[],
  today: string,
): PatientRow[] {
  const hiddenIds = new Set(archived.map((user) => user.id));
  const hiddenEmails = new Set(archived.map((user) => user.email.toLowerCase()));
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const byEmail = new Map(accounts.map((account) => [account.email.toLowerCase(), account]));
  const own = new Map<string, BookingInput[]>();
  const guests = new Map<string, BookingInput[]>();
  const add = (map: Map<string, BookingInput[]>, key: string, booking: BookingInput) =>
    map.set(key, [...(map.get(key) ?? []), booking]);

  for (const booking of bookings) {
    const email = booking.email.toLowerCase();
    const owners = new Set(
      [booking.userId ? byId.get(booking.userId) : undefined, byEmail.get(email)].flatMap((user) => (user ? [user.id] : [])),
    );
    if (owners.size > 0) owners.forEach((id) => add(own, id, booking));
    else if (email && !hiddenEmails.has(email) && !(booking.userId && hiddenIds.has(booking.userId))) add(guests, email, booking);
  }

  const totals = (list: BookingInput[]) => {
    const sorted = [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const visits = sorted.map(({ bookingId, date, status, officeId, providerId, archived }) => ({ bookingId, date, status, officeId, providerId, archived }));
    return {
      phone: sorted.find((booking) => booking.phone)?.phone ?? "",
      bookingsTotal: visits.length,
      bookingsUpcoming: visits.filter((visit) => isUpcoming(visit, today)).length,
      bookingsCancelled: visits.filter((visit) => visit.status === "cancelled").length,
      bookingsArchived: visits.filter((visit) => visit.archived).length,
      lastBookingDate: visits[0]?.date ?? null,
      visits,
    };
  };

  const recordsFrom = bookings.map((booking) => booking.createdAt).filter(Boolean).sort()[0] ?? "";

  return [
    ...accounts.map((account): PatientRow => {
      const list = own.get(account.id) ?? [];
      return { ...account, kind: "account", noRecord: list.length === 0 && account.createdAt < recordsFrom, ...totals(list) };
    }),
    ...[...guests.values()].map((list): PatientRow => {
      const row = totals(list);
      const newest = list.find((booking) => booking.bookingId === row.visits[0].bookingId)!;
      return {
        id: `guest-${newest.bookingId}`,
        kind: "guest",
        name: newest.name,
        email: newest.email,
        createdAt: list.map((booking) => booking.createdAt).filter(Boolean).sort()[0] ?? "",
        lastLoginAt: null,
        noRecord: false,
        ...row,
      };
    }),
  ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

export const PATIENT_GROUPS = ["all", "upcoming", "visited", "cancelled", "never", "norecord"] as const;
export type PatientGroup = (typeof PATIENT_GROUPS)[number];

export type PatientFilters = {
  group: PatientGroup;
  kind: "all" | PatientRow["kind"];
  /** How many bookings: any, exactly one, or two and more. */
  count: "any" | "one" | "more";
  query: string;
  office: string;
  provider: string;
  /** What the dates below mean. */
  dateBy: "visit" | "added";
  day: string;
  from: string;
  to: string;
};

const inDates = (date: string, f: PatientFilters) =>
  f.day ? date === f.day : (!f.from || date >= f.from) && (!f.to || date <= f.to);
/** The Arizona date (UTC−7 all year) of an ISO timestamp. */
const arizonaDate = (iso: string) => (iso ? new Date(Date.parse(iso) - 7 * 3_600_000).toISOString().slice(0, 10) : "");

/**
 * The patients that pass every filter. Office, provider, appointment dates and
 * the group (upcoming, visited, cancelled) must all fit one and the same visit:
 * "Upcoming" + "Glendale" means an upcoming visit in Glendale.
 */
export function filterPatients(rows: PatientRow[], f: PatientFilters, today: string): PatientRow[] {
  const term = f.query.trim().toLowerCase();
  const digits = /^[\d\s()+.-]+$/.test(term) ? term.replace(/\D/g, "") : "";
  const dated = Boolean(f.day || f.from || f.to);
  const byVisit = dated && f.dateBy === "visit";
  const aboutVisits = f.office !== "all" || f.provider !== "all" || byVisit || ["upcoming", "visited", "cancelled"].includes(f.group);
  return rows.filter((row) => {
    if (f.kind !== "all" && row.kind !== f.kind) return false;
    if (f.group === "never" && (row.visits.length > 0 || row.noRecord)) return false;
    if (f.group === "norecord" && !row.noRecord) return false;
    if (f.count === "one" && row.visits.length !== 1) return false;
    if (f.count === "more" && row.visits.length < 2) return false;
    if (dated && f.dateBy === "added" && !inDates(arizonaDate(row.createdAt), f)) return false;
    if (
      aboutVisits &&
      !row.visits.some(
        (visit) =>
          (f.office === "all" || visit.officeId === f.office) &&
          (f.provider === "all" || visit.providerId === f.provider) &&
          (!byVisit || inDates(visit.date, f)) &&
          (f.group !== "upcoming" || isUpcoming(visit, today)) &&
          (f.group !== "visited" || isPast(visit, today)) &&
          (f.group !== "cancelled" || visit.status === "cancelled"),
      )
    )
      return false;
    if (!term) return true;
    return (
      `${row.name} ${row.email} ${row.phone}`.toLowerCase().includes(term) ||
      (digits.length > 0 && row.phone.replace(/\D/g, "").includes(digits))
    );
  });
}
