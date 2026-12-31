"use client";

import type { Address } from "@/lib/models";
import type { InsuranceChoice } from "@/lib/practice";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { defaultVisitReason } from "@/lib/practice";
import type { DayAvailability, DaySlot, PatientType } from "@/lib/availability";
import { loadDraft } from "@/lib/booking-draft";
import type { OfficeId, ProviderId } from "@/lib/scheduling";
import { HOLD_HEADER, holdId } from "@/lib/slot-hold";
import InsuranceModal from "./InsuranceModal";
import BookingFlowModal from "./BookingFlowModal";

export type Insurance = InsuranceChoice | null;

/** "any" means the patient has not narrowed it down. */
export type OfficeChoice = OfficeId | "any";
export type ProviderChoice = ProviderId | "any";
export type SlotFilters = { officeId: OfficeChoice; providerId: ProviderChoice; reason?: string };

/** A time already chosen outside the modal, e.g. on a provider's card. */
export type PreselectedSlot = { iso: string; slot: DaySlot };

/** The appointment being moved, when /book was opened from "Reschedule". */
export type Reschedule = {
  token: string;
  label: string;
  /** Carried over from the visit being moved, so the patient doesn't re-enter them. */
  reason?: string;
  reasonNote?: string;
  insurance?: Insurance;
  patientType?: PatientType;
  address?: Address;
  /** The visit being moved has an ID photo, which the new booking keeps. */
  hasIdPhoto?: boolean;
} | null;

type BookingState = {
  todayIso: string;
  /** providerId -> the visit reasons their booking form offers. */
  providerReasons: Record<string, readonly string[]>;
  reason: string;
  setReason: (value: string) => void;
  /** Optional: the patient's own words about the visit, typed under the reason. */
  reasonNote: string;
  setReasonNote: (value: string) => void;
  insurance: Insurance;
  setInsurance: (value: Insurance) => void;
  insuranceChosen: boolean;
  patientType: PatientType;
  setPatientType: (value: PatientType) => void;
  officeId: OfficeChoice;
  setOfficeId: (value: OfficeChoice) => void;
  providerId: ProviderChoice;
  setProviderId: (value: ProviderChoice) => void;
  reschedule: Reschedule;
  clearReschedule: () => void;
  openInsurance: () => void;
  /** Opens the booking modal on a day — or straight at "about you" for a chosen time. */
  openBooking: (iso?: string | null, slot?: PreselectedSlot | null) => void;
  /** Fetches a window of real availability from the server. */
  loadAvailability: (startIso: string, days: number) => Promise<DayAvailability[]>;
  /** Bumped after a booking so open calendars refetch. */
  version: number;
  bumpVersion: () => void;
};

const BookingContext = createContext<BookingState | null>(null);

export function useBooking() {
  const ctx = useContext(BookingContext);
  if (!ctx) throw new Error("useBooking must be used inside <BookingProvider>");
  return ctx;
}

/** Shared fetch + cache-free helper so both the card and the modal agree. */
export async function fetchAvailability(
  startIso: string,
  days: number,
  filters?: SlotFilters,
): Promise<DayAvailability[]> {
  const params = new URLSearchParams({ start: startIso, days: String(days) });
  if (filters && filters.officeId !== "any") params.set("office", filters.officeId);
  if (filters && filters.providerId !== "any") params.set("provider", filters.providerId);
  if (filters?.reason) params.set("reason", filters.reason);
  const hold = holdId();
  const response = await fetch(`/api/availability?${params}`, {
    cache: "no-store",
    ...(hold ? { headers: { [HOLD_HEADER]: hold } } : {}),
  });
  if (!response.ok) throw new Error("Could not load availability");
  const data = (await response.json()) as { days: DayAvailability[] };
  return data.days;
}

export function BookingProvider({
  todayIso,
  providerReasons,
  initialOfficeId = "any",
  initialProviderId = "any",
  initialReschedule = null,
  initialReason,
  initialTime = null,
  children,
}: {
  todayIso: string;
  providerReasons: Record<string, readonly string[]>;
  /** Pre-selected from the link, e.g. "Book again" or "Reschedule". */
  initialOfficeId?: OfficeChoice;
  initialProviderId?: ProviderChoice;
  initialReschedule?: Reschedule;
  /** A reason to start on, e.g. "Pregnancy Test" for visitors from the pregnancy-test ad. */
  initialReason?: string;
  /** Open the form on this time straight away (/book?time=…, see QuickTimes). */
  initialTime?: PreselectedSlot | null;
  children: React.ReactNode;
}) {
  const [reason, setReason] = useState<string>(
    initialReschedule?.reason ?? initialReason ?? defaultVisitReason,
  );
  const [reasonNote, setReasonNote] = useState<string>(initialReschedule?.reasonNote ?? "");
  const [insurance, setInsuranceState] = useState<Insurance>(initialReschedule?.insurance ?? null);
  const [insuranceChosen, setInsuranceChosen] = useState(
    initialReschedule?.insurance !== undefined,
  );
  const [patientType, setPatientType] = useState<PatientType>(
    initialReschedule?.patientType ?? "existing",
  );
  const [officeId, setOfficeId] = useState<OfficeChoice>(initialOfficeId);
  const [providerId, setProviderId] = useState<ProviderChoice>(initialProviderId);
  const [reschedule, setReschedule] = useState<Reschedule>(initialReschedule);
  const [insuranceOpen, setInsuranceOpen] = useState(false);
  const [bookingIso, setBookingIso] = useState<string | null>(null);
  const [bookingSlot, setBookingSlot] = useState<PreselectedSlot | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  /** Where a booking put back from the kept form reopens. */
  const [bookingStep, setBookingStep] = useState<"visit" | "about" | null>(null);
  const [version, setVersion] = useState(0);

  // The page reloaded mid-booking (Facebook's and Instagram's own browsers do
  // this when the patient checks their email for the code): reopen the form
  // where they were, with what they had typed. See src/lib/booking-draft.ts.
  // Read after hydrating (the server can't see this browser's storage), in a
  // callback so the page has painted before the form opens over it.
  useEffect(() => {
    if (initialReschedule) return;
    const timer = window.setTimeout(() => {
      if (initialTime) {
        // Once: a reload or the Back button shouldn't open the form again.
        const url = new URL(window.location.href);
        if (!url.searchParams.has("time")) return;
        url.searchParams.delete("time");
        window.history.replaceState(null, "", url);
        if (initialTime.slot.providerId) setProviderId(initialTime.slot.providerId as ProviderChoice);
        setBookingIso(initialTime.iso);
        setBookingSlot(initialTime);
        setBookingOpen(true);
        return;
      }
      const draft = loadDraft();
      const picked = draft?.picked;
      if (!draft || !picked || picked.iso < todayIso) return;
      if (draft.reason) setReason(draft.reason);
      if (typeof draft.reasonNote === "string") setReasonNote(draft.reasonNote);
      if (draft.insuranceChosen) {
        setInsuranceState(draft.insurance ?? null);
        setInsuranceChosen(true);
      }
      if (draft.patientType === "new" || draft.patientType === "existing") setPatientType(draft.patientType);
      setBookingIso(picked.iso);
      setBookingSlot({
        iso: picked.iso,
        slot: { id: picked.slotId, time: picked.time, providerId: picked.providerId, officeId: picked.officeId },
      });
      setBookingStep(draft.step === "about" && draft.insuranceChosen ? "about" : "visit");
      setBookingOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialReschedule, initialTime, todayIso]);

  // One lock so closing the stacked insurance modal doesn't unlock the page
  // while the booking modal is still open.
  useEffect(() => {
    if (!insuranceOpen && !bookingOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [insuranceOpen, bookingOpen]);

  const bumpVersion = useCallback(() => setVersion((prev) => prev + 1), []);

  const value = useMemo<BookingState>(
    () => ({
      todayIso,
      providerReasons,
      reason,
      setReason,
      reasonNote,
      setReasonNote,
      insurance,
      setInsurance: (next: Insurance) => {
        setInsuranceState(next);
        setInsuranceChosen(true);
      },
      insuranceChosen,
      patientType,
      setPatientType,
      officeId,
      setOfficeId,
      providerId,
      setProviderId,
      reschedule,
      clearReschedule: () => setReschedule(null),
      openInsurance: () => setInsuranceOpen(true),
      openBooking: (iso?: string | null, slot?: PreselectedSlot | null) => {
        setBookingIso(iso ?? null);
        setBookingSlot(slot ?? null);
        setBookingStep(null);
        setBookingOpen(true);
      },
      loadAvailability: fetchAvailability,
      version,
      bumpVersion,
    }),
    [
      todayIso,
      providerReasons,
      reason,
      reasonNote,
      insurance,
      insuranceChosen,
      patientType,
      officeId,
      providerId,
      reschedule,
      version,
      bumpVersion,
    ],
  );

  return (
    <BookingContext.Provider value={value}>
      {children}
      {bookingOpen && (
        <BookingFlowModal
          initialIso={bookingIso}
          initialSlot={bookingSlot}
          initialStep={bookingStep}
          onClose={() => setBookingOpen(false)}
        />
      )}
      {insuranceOpen && <InsuranceModal onClose={() => setInsuranceOpen(false)} />}
    </BookingContext.Provider>
  );
}
