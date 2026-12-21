"use client";

import Link from "next/link";
import { useLang } from "./lang-context";

/**
 * Online booking allows one upcoming appointment at a time. Shown on /book to
 * a signed-in patient who already has one, and in the booking form when the
 * server refuses a second one.
 */
export default function AlreadyBookedNotice({
  label,
  manageToken,
  className = "",
}: {
  label: string;
  manageToken: string;
  className?: string;
}) {
  const { tr } = useLang();
  return (
    <div
      role="alert"
      className={`rounded-xl border border-wine/25 bg-wine-soft px-4 py-3.5 text-[15px] text-wine-deep ${className}`}
    >
      <p className="font-semibold">{tr.alreadyBookedTitle}</p>
      <p className="mt-1">{tr.alreadyBooked(label)}</p>
      {manageToken && (
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            href={`/book?reschedule=${encodeURIComponent(manageToken)}`}
            className="focus-ring rounded-lg bg-wine px-3.5 py-2 font-semibold text-white transition hover:bg-wine-deep"
          >
            {tr.alreadyBookedReschedule}
          </a>
          <Link
            href={`/appointment/${encodeURIComponent(manageToken)}`}
            className="focus-ring rounded-lg border border-wine/30 bg-white px-3.5 py-2 font-semibold text-wine-deep transition hover:bg-cream"
          >
            {tr.alreadyBookedManage}
          </Link>
        </div>
      )}
    </div>
  );
}
