import type { AdOffer } from "@/lib/ad-source";
import type { Lang } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import { practice } from "@/lib/practice";

/**
 * Shown on /book only to visitors from our Facebook / Instagram ads: the page
 * they land on says what their ad said (a free pregnancy test, or new patients
 * welcome), with the phone number for those who'd rather call. Kept short so the first open times still show on a phone's first screen.
 */
export default function MetaOfferBanner({ lang, offer, className = "" }: { lang: Lang; offer: AdOffer; className?: string }) {
  const tr = t(lang);
  const title = offer === "new-patients" ? tr.metaNewPatientsTitle : tr.metaOfferTitle;
  const tel = `tel:+1${practice.phone.replace(/\D/g, "")}`;
  return (
    <section
      aria-label={title}
      className={`rounded-xl border border-wine/25 bg-wine-soft px-4 py-3 text-wine-deep max-sm:px-3.5 max-sm:py-2 ${className}`}
    >
      <p className="text-[18px] font-bold leading-snug tracking-tight max-sm:text-[17px]">{title}</p>
      <p className="mt-0.5 text-[15px] leading-snug max-sm:text-[14px]">{tr.metaOfferBody}</p>
      <p className="mt-1 text-[15px] leading-snug max-sm:text-[14px]">
        <a href={tel} className="focus-ring font-semibold underline underline-offset-2">
          {tr.metaOfferCall(practice.phone)}
        </a>
      </p>
    </section>
  );
}
