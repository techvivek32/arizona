"use client";

import type { CountryCode } from "libphonenumber-js/min";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import PhoneInput from "@/components/PhoneInput";
import PhotoField from "@/components/PhotoField";
import VisitReasonSelect from "@/components/VisitReasonSelect";
import { DobInput } from "@/components/form-fields";
import { useLang } from "@/components/lang-context";
import Ico from "@/components/site/Ico";
import type { Booking } from "@/lib/models";
import { cleanPhone, splitPhone } from "@/lib/phone";
import { carriers, plansFor, REASON_NOTE_MAX } from "@/lib/practice";
import { arizonaTodayIso } from "@/lib/scheduling";
import { ID_PHOTO_TYPES, MAX_FILE_BYTES, shrinkImage } from "@/lib/upload-limits";

const FIELD =
  "focus-ring w-full rounded-lg border border-line-strong bg-white px-3.5 py-3 text-[16px] placeholder:text-muted";
const LABEL = "mb-1.5 block text-[15px] font-semibold text-plum";
const SUB = "mb-1 block text-[14px] text-plum-soft";

/**
 * The patient changes the details of an upcoming visit: name, date of birth,
 * phone, home address, photo ID, visit reason, note and insurance. The office
 * sees the booking marked "Updated" and gets an email (without the details).
 */
export default function EditBookingForm({
  booking,
  hasIdPhoto,
  canEdit,
  label,
  reasons,
}: {
  booking: Booking;
  hasIdPhoto: boolean;
  canEdit: boolean;
  label: string;
  reasons: string[];
}) {
  const { lang, tr } = useLang();
  const router = useRouter();
  const [form, setForm] = useState(() => {
    const phone = splitPhone(booking.patient.phone);
    const home = booking.patient.address;
    return {
      firstName: booking.patient.firstName,
      lastName: booking.patient.lastName,
      dob: booking.patient.dob,
      phone: phone.number,
      phoneCountry: phone.country as CountryCode,
      street: home?.street ?? "",
      unit: home?.unit ?? "",
      city: home?.city ?? "",
      state: home?.state ?? "AZ",
      zip: home?.zip ?? "",
      reason: booking.reason,
      reasonNote: booking.reasonNote ?? "",
      carrier: booking.insurance?.carrier ?? "",
      plan: booking.insurance?.plan ?? "",
    };
  });
  const [idPhoto, setIdPhoto] = useState<File | null>(null);
  const [idInvalid, setIdInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setSaved("");
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  // A carrier typed on the booking form isn't in the list — keep it choosable.
  const carrierNames = carriers.map((carrier) => carrier.name);
  const carrierOptions =
    booking.insurance && !carrierNames.includes(booking.insurance.carrier)
      ? [booking.insurance.carrier, ...carrierNames]
      : carrierNames;
  const basePlans = form.carrier ? plansFor(form.carrier) : [];
  const planOptions = form.plan && !basePlans.includes(form.plan) ? [form.plan, ...basePlans] : basePlans;

  async function chooseIdPhoto(file: File | null) {
    setIdInvalid(false);
    setError("");
    setSaved("");
    if (!file) {
      setIdPhoto(null);
      return;
    }
    const small = await shrinkImage(file, 1600, ID_PHOTO_TYPES.has(file.type) ? undefined : 0);
    if (!ID_PHOTO_TYPES.has(small.type)) {
      setIdPhoto(null);
      setIdInvalid(true);
      setError(tr.idPhotoType);
      return;
    }
    if (small.size > MAX_FILE_BYTES) {
      setIdPhoto(null);
      setIdInvalid(true);
      setError(tr.photoTooBig);
      return;
    }
    setIdPhoto(small);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!cleanPhone(form.phone, form.phoneCountry)) {
      setError(tr.phoneInvalid);
      return;
    }
    setBusy(true);
    setError("");
    setSaved("");
    const { street, unit, city, state, zip, carrier, plan, reason, reasonNote, ...person } = form;
    const sameCarrier = booking.insurance?.carrier === carrier;
    const body = new FormData();
    body.set(
      "data",
      JSON.stringify({
        reason,
        reasonNote: reasonNote.trim(),
        // Self Pay is no carrier. A member ID given at booking stays with its carrier.
        insurance: carrier
          ? { carrier, plan, ...(sameCarrier && booking.insurance?.memberId ? { memberId: booking.insurance.memberId } : {}) }
          : null,
        patient: { ...person, address: { street, unit, city, state, zip } },
      }),
    );
    if (idPhoto) body.set("idPhoto", idPhoto, idPhoto.name);
    try {
      const response = await fetch(`/api/my/bookings/${booking.id}`, { method: "PUT", body });
      const data = await response.json().catch(() => ({}));
      if (response.status === 413) {
        setIdInvalid(true);
        setError(tr.photoTooBig);
        return;
      }
      if (!response.ok) {
        if (data.field === "idPhoto") setIdInvalid(true);
        setError(data.error ?? tr.saveFailed);
        return;
      }
      setIdPhoto(null);
      setSaved(Array.isArray(data.changed) && data.changed.length === 0 ? tr.noChanges : tr.changesSaved);
      router.refresh();
    } catch {
      setError(tr.serverDown);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Link
        href="/my-bookings/appointments"
        className="focus-ring inline-flex items-center gap-1.5 text-[15px] font-medium text-plum-soft link-underline"
      >
        <Ico name="chev" className="h-4 w-4 rotate-90" />
        {tr.backToAppointments}
      </Link>

      <header>
        <h1 className="font-display text-[clamp(1.6rem,3.4vw,2.2rem)] leading-tight text-plum">{tr.editTitle}</h1>
        <p className="mt-1.5 text-[15px] font-semibold text-wine">{label}</p>
        <p className="mt-1 max-w-2xl text-[15px] text-plum-soft">{tr.editSub}</p>
      </header>

      {!canEdit ? (
        <p role="alert" className="rounded-xl bg-wine-soft px-4 py-3 text-[15px] text-wine-deep">
          {tr.editLocked}
        </p>
      ) : (
        <form
          onSubmit={save}
          className="space-y-5 rounded-[20px] border border-mist bg-white p-5 sm:p-6"
          lang={lang}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={LABEL}>{tr.firstName}</span>
              <input
                required
                autoComplete="given-name"
                maxLength={60}
                value={form.firstName}
                onChange={(event) => set("firstName", event.target.value)}
                className={FIELD}
              />
            </label>
            <label className="block">
              <span className={LABEL}>{tr.lastName}</span>
              <input
                required
                autoComplete="family-name"
                maxLength={60}
                value={form.lastName}
                onChange={(event) => set("lastName", event.target.value)}
                className={FIELD}
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={LABEL}>{tr.dob}</span>
              <DobInput
                required
                autoComplete="bday"
                min="1900-01-01"
                max={arizonaTodayIso()}
                value={form.dob}
                onChange={(dob) => set("dob", dob)}
                placeholder={tr.dobPlaceholder}
                invalidMessage={tr.dobInvalid}
                className={FIELD}
              />
            </label>
            <div>
              <label htmlFor="edit-phone" className={LABEL}>
                {tr.mobilePhone}
              </label>
              <PhoneInput
                id="edit-phone"
                required
                lang={lang}
                country={form.phoneCountry}
                number={form.phone}
                onChange={({ country, number }) => {
                  setSaved("");
                  setForm((prev) => ({ ...prev, phoneCountry: country, phone: number }));
                }}
                countryLabel={tr.phoneCountry}
                title={tr.mobilePhoneFormat}
                inputClassName={FIELD}
              />
            </div>
          </div>

          <fieldset>
            <legend className={LABEL}>{tr.homeAddress}</legend>
            <div className="space-y-3">
              <label className="block">
                <span className={SUB}>{tr.street}</span>
                <input
                  required
                  autoComplete="address-line1"
                  maxLength={120}
                  value={form.street}
                  onChange={(event) => set("street", event.target.value)}
                  className={FIELD}
                />
              </label>
              <label className="block">
                <span className={SUB}>
                  {tr.unit} <span className="text-muted">{tr.optional}</span>
                </span>
                <input
                  autoComplete="address-line2"
                  maxLength={40}
                  value={form.unit}
                  onChange={(event) => set("unit", event.target.value)}
                  className={FIELD}
                />
              </label>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_96px_128px]">
                <label className="col-span-2 block sm:col-span-1">
                  <span className={SUB}>{tr.city}</span>
                  <input
                    required
                    autoComplete="address-level2"
                    maxLength={60}
                    value={form.city}
                    onChange={(event) => set("city", event.target.value)}
                    className={FIELD}
                  />
                </label>
                <label className="block">
                  <span className={SUB}>{tr.state}</span>
                  <input
                    required
                    autoComplete="address-level1"
                    maxLength={30}
                    value={form.state}
                    onChange={(event) => set("state", event.target.value)}
                    className={FIELD}
                  />
                </label>
                <label className="block">
                  <span className={SUB}>{tr.zip}</span>
                  <input
                    required
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={10}
                    pattern="[A-Za-z0-9][A-Za-z0-9 \-]{2,9}"
                    title={tr.zip}
                    value={form.zip}
                    onChange={(event) => set("zip", event.target.value)}
                    className={FIELD}
                  />
                </label>
              </div>
            </div>
          </fieldset>

          <PhotoField
            name="idPhoto"
            label={tr.idPhotoLabel}
            hint={hasIdPhoto && !idPhoto ? tr.editIdKept : tr.idPhotoHint}
            hasExisting={hasIdPhoto}
            chosen={idPhoto}
            onFile={(file) => void chooseIdPhoto(file)}
            invalid={idInvalid}
          />

          <div>
            <label htmlFor="edit-reason" className={LABEL}>
              {tr.reasonQuestion}
            </label>
            <VisitReasonSelect id="edit-reason" value={form.reason} onChange={(value) => set("reason", value)} options={reasons} />
          </div>

          <label className="block">
            <span className={LABEL}>
              {tr.reasonNoteLabel} <span className="font-normal text-plum-soft">{tr.reasonNoteOptional}</span>
            </span>
            <textarea
              rows={3}
              maxLength={REASON_NOTE_MAX}
              value={form.reasonNote}
              onChange={(event) => set("reasonNote", event.target.value)}
              placeholder={tr.reasonNotePlaceholder}
              className={`${FIELD} resize-y`}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={LABEL}>{tr.insuranceQuestion}</span>
              <select
                value={form.carrier}
                onChange={(event) => {
                  const carrier = event.target.value;
                  setSaved("");
                  setForm((prev) => ({ ...prev, carrier, plan: carrier ? (plansFor(carrier)[0] ?? "") : "" }));
                }}
                className={FIELD}
              >
                <option value="">{tr.selfPay}</option>
                {carrierOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={LABEL}>{tr.editPlan}</span>
              <select
                value={form.plan}
                disabled={!form.carrier}
                onChange={(event) => set("plan", event.target.value)}
                className={`${FIELD} disabled:bg-ivory disabled:text-muted`}
              >
                {(!form.carrier || planOptions.length === 0) && <option value="">—</option>}
                {planOptions.map((plan) => (
                  <option key={plan} value={plan}>
                    {plan}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-wine-soft px-3 py-2 text-[15px] text-wine-deep">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="flex items-center gap-2 rounded-lg bg-sage-soft px-3 py-2 text-[15px] text-sage-ink">
              <Ico name="check" className="h-4 w-4" />
              {saved}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="focus-ring rounded-full bg-wine px-6 py-3 text-[16px] font-semibold text-white transition hover:bg-wine-deep disabled:opacity-60"
            >
              {busy ? tr.saving : tr.saveChanges}
            </button>
            <Link href="/my-bookings/appointments" className="focus-ring text-[15px] font-medium text-plum-soft link-underline">
              {tr.backToAppointments}
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
