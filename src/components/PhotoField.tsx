"use client";

import { useEffect, useMemo, useState } from "react";
import { useLang } from "@/components/lang-context";

/**
 * One photo: take it with the camera or pick one already on the phone (or
 * computer), then see it before sending. On a computer "Take photo" opens
 * the file picker too. Used by check-in (insurance card, ID) and by the
 * booking form (ID).
 */
export default function PhotoField({
  name,
  label,
  onFile,
  hasExisting,
  chosen,
  hint,
  invalid = false,
}: {
  name: string;
  label: React.ReactNode;
  onFile: (file: File | null) => void;
  hasExisting: boolean;
  chosen: File | null;
  /** A line under the label, e.g. what kinds of ID are fine. */
  hint?: string;
  /** Outlines the box when a required photo is missing. */
  invalid?: boolean;
}) {
  const { tr } = useLang();
  // A local link to the chosen picture, released when it changes.
  const preview = useMemo(() => (chosen ? URL.createObjectURL(chosen) : null), [chosen]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  // Some formats (HEIC on most computers) can't be shown; then the name is.
  const [failed, setFailed] = useState<string | null>(null);
  const previewFailed = failed !== null && failed === preview;
  const altLabel = typeof label === "string" ? label : name;

  const BUTTON =
    "focus-within:outline-2 focus-within:outline-wine inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-plum/20 bg-white px-4 text-[14px] font-medium text-plum transition hover:border-plum";
  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    onFile(event.target.files?.[0] ?? null);
    // Picking the same picture again after removing it still counts.
    event.target.value = "";
  };

  return (
    <div className={`rounded-2xl border bg-white p-4 ${invalid ? "border-wine" : "border-mist"}`}>
      <p className="text-[14px] font-medium text-plum">{label}</p>
      {hint && <p className="mt-0.5 text-[13px] text-plum-soft">{hint}</p>}

      {chosen && preview && !previewFailed ? (
        // eslint-disable-next-line @next/next/no-img-element -- a local preview of the patient's own photo
        <img
          src={preview}
          alt={`${altLabel} — ${tr.photoPreview}`}
          onError={() => setFailed(preview)}
          className="mt-3 max-h-48 w-full rounded-xl border border-mist bg-shell object-contain"
        />
      ) : chosen ? (
        <p className="mt-3 truncate text-[14px] text-sage-ink">✓ {chosen.name}</p>
      ) : hasExisting ? (
        <p className="mt-3 text-[14px] text-sage-ink">✓ {tr.photoOnFile}</p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className={BUTTON}>
          {chosen || hasExisting ? tr.retakePhoto : tr.takePhoto}
          <input type="file" name={`${name}-camera`} accept="image/*" capture="environment" className="sr-only" onChange={pick} />
        </label>
        <label className={BUTTON}>
          {tr.chooseFromPhone}
          <input type="file" name={name} accept="image/*" className="sr-only" onChange={pick} />
        </label>
        {chosen && (
          <button type="button" onClick={() => onFile(null)} className="focus-ring text-[14px] font-medium text-plum-soft link-underline">
            {tr.removePhoto}
          </button>
        )}
      </div>
    </div>
  );
}
