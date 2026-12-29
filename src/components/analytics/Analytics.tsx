"use client";

import Link from "next/link";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { GOOGLE_TAG_ID, googleTagAllowedOn, initGoogleTag } from "./google";
import { isPrivateLocation } from "./track";

// Vercel exposes the deployment kind to the browser; previews get no pixel.
const PREVIEW = ["preview", "development"].includes(process.env.NEXT_PUBLIC_VERCEL_ENV ?? "");
const PIXEL_ID = PREVIEW ? "" : (process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "");
// Must match CONSENT_COOKIE in lib/meta.ts. "2": the question now names Google too.
const CONSENT_COOKIE = "awsp_consent2";
const SIX_MONTHS = 60 * 60 * 24 * 182;

type Consent = "granted" | "denied";

function readConsent(): Consent | null {
  const match = document.cookie.match(/(?:^|;\s*)awsp_consent2=(granted|denied)/);
  return (match?.[1] as Consent | undefined) ?? null;
}

/**
 * The cookie is the source of truth, so it is read through
 * useSyncExternalStore rather than copied into state inside an effect. The
 * server snapshot is "unread", which renders nothing — that avoids both a
 * hydration mismatch and a banner flashing at visitors who already chose.
 */
let listeners: Array<() => void> = [];

function subscribe(onChange: () => void) {
  listeners.push(onChange);
  return () => {
    listeners = listeners.filter((listener) => listener !== onChange);
  };
}

/**
 * Global Privacy Control and Do Not Track count as an opt-out, so the privacy
 * policy's promise to honour them is true rather than aspirational. These
 * visitors never see the notice either — they have already answered it.
 */
function signalsOptOut(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & {
    globalPrivacyControl?: boolean;
    msDoNotTrack?: string;
  };
  if (nav.globalPrivacyControl === true) return true;
  const dnt = nav.doNotTrack ?? nav.msDoNotTrack;
  return dnt === "1" || dnt === "yes";
}

function getSnapshot(): Consent | null {
  if (signalsOptOut()) return "denied";
  return readConsent();
}

function getServerSnapshot(): "unread" {
  return "unread";
}

/**
 * Someone who tapped one of our ads came to book: on a phone the question
 * covered part of their first screen, with the brightest button on it. So on
 * /book it waits until they scroll down. Until then nothing is loaded, the
 * same as when the question is ignored.
 */
let scrolled = false;

function subscribeScroll(onChange: () => void) {
  const onScroll = () => {
    if (scrolled || window.scrollY < window.innerHeight * 0.75) return;
    scrolled = true;
    onChange();
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => window.removeEventListener("scroll", onScroll);
}

const noticeWaits = () => !scrolled && document.querySelector("[data-ad-visit]") !== null;

function writeConsent(value: Consent) {
  document.cookie = `${CONSENT_COOKIE}=${value};path=/;max-age=${SIX_MONTHS};samesite=lax`;
  for (const listener of listeners) listener();
}

/**
 * Meta pixel. Mounted only after the visitor allows it, so the presence of the
 * script is itself the switch — there is no "loaded but disabled" state to get
 * wrong.
 */
function MetaPixel({ nonce }: { nonce?: string }) {
  const pathname = usePathname();
  const mounted = useRef(false);

  // The base snippet below fires the first PageView. This covers every
  // client-side navigation after it, which would otherwise go uncounted
  // because App Router never reloads the document. Meta's own history
  // tracking is switched off in the snippet (disablePushState), so this is
  // the only PageView source and private pages can be skipped here.
  //
  // usePathname only — deliberately not useSearchParams, which would opt the
  // entire app out of server rendering from the root layout down.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (isPrivateLocation(pathname, window.location.search)) return;
    window.fbq?.("track", "PageView");
  }, [pathname]);

  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive" nonce={nonce}>
        {`!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window,document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq.disablePushState=true;
fbq('set','autoConfig',false,'${PIXEL_ID}');
fbq('dataProcessingOptions',['LDU'],0,0);
fbq('init','${PIXEL_ID}');
fbq('track','PageView');`}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          alt=""
          src={`https://www.facebook.com/tr?id=${PIXEL_ID}&ev=PageView&noscript=1`}
        />
      </noscript>
    </>
  );
}

/**
 * A page that is about one patient must never be reached by a client-side
 * navigation while the Google tag is on the page: Google Analytics records
 * every history change with its full address on its own (a setting we can't
 * switch off from here), and an appointment address is a private link. So
 * those navigations — links, redirects and the Back button — become full page
 * loads, and a page that starts out private never loads the tag at all.
 */
function privateTarget(url: string | URL | null | undefined): URL | null {
  if (url === null || url === undefined) return null;
  try {
    const target = new URL(String(url), window.location.href);
    if (target.origin !== window.location.origin) return null;
    return isPrivateLocation(target.pathname, target.search) ? target : null;
  } catch {
    return null;
  }
}

function guardPrivatePages(): () => void {
  const { pushState, replaceState } = window.history;
  const wrap = (original: History["pushState"]): History["pushState"] =>
    function guarded(this: History, data, unused, url) {
      const target = privateTarget(url);
      if (target && target.href !== window.location.href) {
        window.location.assign(target.href);
        return;
      }
      return original.call(this, data, unused, url);
    };
  window.history.pushState = wrap(pushState);
  window.history.replaceState = wrap(replaceState);
  // Added before gtag.js loads, so it runs first and can stop the others.
  const onPop = (event: PopStateEvent) => {
    if (!isPrivateLocation(window.location.pathname, window.location.search)) return;
    event.stopImmediatePropagation();
    window.location.reload();
  };
  window.addEventListener("popstate", onPop);
  return () => {
    window.history.pushState = pushState;
    window.history.replaceState = replaceState;
    window.removeEventListener("popstate", onPop);
  };
}

/**
 * Google tag: Google Analytics plus the Google Ads booking conversion. Mounted
 * only after "Allow", like the pixel, and only on the live site.
 */
function GoogleTag({ nonce }: { nonce?: string }) {
  // Before the script element is added (passive effects run after this), so
  // the guard and the gtag queue are in place by the time gtag.js runs.
  useLayoutEffect(() => {
    initGoogleTag();
    return guardPrivatePages();
  }, []);
  return (
    <Script
      id="google-tag"
      src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_TAG_ID}`}
      strategy="afterInteractive"
      nonce={nonce}
    />
  );
}

/**
 * Asks first. Nothing from Meta or Google loads until "Allow" — on an OB-GYN site even
 * "this browser booked" is health data under laws such as Washington's My
 * Health My Data Act, which require consent before it is collected. Both
 * buttons write the same cookie, so the question does not come back.
 */
function TrackingNotice({ onChoose }: { onChoose: (value: Consent) => void }) {
  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-mist bg-white shadow-[0_-8px_28px_-18px_rgba(44,32,38,0.45)]"
    >
      {/* Phones (max-sm): smaller text and the two buttons side by side, so
          the notice covers less of the first screen. Same question, same choices. */}
      <div className="mx-auto flex max-w-[1120px] flex-col gap-4 px-[clamp(15px,4vw,40px)] py-4 max-sm:gap-2 max-sm:py-2.5 min-[860px]:flex-row min-[860px]:items-center min-[860px]:justify-between">
        <p className="max-w-[70ch] text-[0.95rem] text-plum-soft max-sm:text-[13px] max-sm:leading-snug">
          {/* Phones: the same question in fewer words; the rest is in the policy. */}
          <span className="sm:hidden">
            May we use Facebook and Google cookies to see if our ads help? Nothing loads unless you
            allow it.{" "}
          </span>
          <span className="max-sm:hidden">
            May we use cookies from Facebook and Google to see whether our ads help people find care?
            Nothing is loaded unless you allow it.{" "}
            <strong className="text-plum">
              We never share your health information, your reason for visit, or your details.
            </strong>{" "}
            Saying no changes nothing on the site.{" "}
          </span>
          <Link href="/privacy" className="font-semibold text-wine link-underline">
            <span className="max-sm:hidden">Read our privacy policy</span>
            <span className="sm:hidden">Privacy policy</span>
          </Link>
        </p>
        <div className="flex shrink-0 gap-2.5">
          <button
            type="button"
            onClick={() => onChoose("denied")}
            className="focus-ring rounded-full border-[1.5px] border-wine px-5 py-2.5 text-[15px] font-semibold text-wine transition hover:bg-wine hover:text-white max-sm:flex-1 max-sm:py-2 max-sm:text-[14px]"
          >
            No thanks
          </button>
          <button
            type="button"
            onClick={() => onChoose("granted")}
            className="focus-ring rounded-full bg-wine px-5 py-2.5 text-[15px] font-semibold text-white transition hover:bg-wine-deep max-sm:flex-1 max-sm:py-2 max-sm:text-[14px]"
          >
            Allow
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Nothing here renders until NEXT_PUBLIC_META_PIXEL_ID is set or the page is
 * on the live domain (the Google tag), so local dev, CI and previews behave
 * exactly as they did before any of this existed.
 */
export default function Analytics({ nonce }: { nonce?: string }) {
  const consent = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const choose = useCallback((value: Consent) => writeConsent(value), []);
  const waits = useSyncExternalStore(subscribeScroll, noticeWaits, () => true);
  const pathname = usePathname();

  // The pixel loads on the first public page a visitor reaches. Someone who
  // arrives straight on a private page (an emailed appointment link, My
  // bookings) never loads it during that visit to it.
  const [publicSeen, setPublicSeen] = useState(false);
  const privateNow =
    typeof window !== "undefined" && isPrivateLocation(pathname, window.location.search);
  if (!publicSeen && consent !== "unread" && !privateNow) setPublicSeen(true);

  const google = typeof window !== "undefined" && !PREVIEW && googleTagAllowedOn(window.location.hostname);
  if ((!PIXEL_ID && !google) || consent === "unread") return null;

  // Opt-in: the pixel and the Google tag load only after "Allow". Ignoring
  // the question counts as no — patients in states with consumer-health-data
  // laws (and the practice, as a HIPAA covered entity) need consent first.
  return (
    <>
      {consent === "granted" && publicSeen && PIXEL_ID && <MetaPixel nonce={nonce} />}
      {consent === "granted" && publicSeen && google && <GoogleTag nonce={nonce} />}
      {consent === null && !waits && <TrackingNotice onChoose={choose} />}
    </>
  );
}
