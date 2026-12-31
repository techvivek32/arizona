import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before every page render.
 *
 * Next 16 renamed this convention from `middleware` to `proxy`; the export
 * name matters. Kept deliberately free of shared imports — proxy code can be
 * deployed to the CDN separately from the app, so the cookie name below is
 * repeated as a literal rather than imported from src/lib/meta.ts. If you
 * rename it there, rename it here.
 */

const CLICK_COOKIE = "awsp_fbclid";
const NINETY_DAYS = 60 * 60 * 24 * 90;
/** Same name and lifetime as SOURCE_COOKIE / SOURCE_DAYS in src/lib/ad-source.ts. */
const SOURCE_COOKIE = "awsp_src";
const THIRTY_DAYS = 60 * 60 * 24 * 30;
/** Same name and lifetime as LANG_COOKIE in src/lib/i18n.ts and its toggle. */
const LANG_COOKIE = "awsp_lang";
const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Content-Security-Policy with a fresh nonce per page view. Only scripts that
 * carry the nonce (Next's own, the Meta pixel snippet and the Google tag) run;
 * anything injected into a page does not. 'strict-dynamic' lets those trusted
 * scripts load what they need (connect.facebook.net, googletagmanager.com).
 * The Google hosts below are the ones Google lists for Analytics + Ads. Inline style
 * attributes are allowed — a nonce can't cover them, and they can't run code.
 * Nonces need every page rendered per request (see app/layout.tsx).
 */
const GOOGLE_IMG =
  "https://*.google-analytics.com https://*.googletagmanager.com https://*.g.doubleclick.net https://*.google.com";
const GOOGLE_CONNECT = `${GOOGLE_IMG} https://*.analytics.google.com https://pagead2.googlesyndication.com`;

function contentSecurityPolicy(nonce: string): string {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: https://www.facebook.com ${GOOGLE_IMG}`,
    "font-src 'self'",
    `connect-src 'self' https://www.facebook.com https://connect.facebook.net ${GOOGLE_CONNECT}${dev ? " ws: wss:" : ""}`,
    // Google Ads measures conversions through this one frame.
    "frame-src https://td.doubleclick.net https://www.googletagmanager.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";

  // One canonical hostname. Serving both www and the apex splits cookies and
  // ad attribution across two origins, so one visitor looks like two.
  if (host.toLowerCase().startsWith("www.")) {
    const target = new URL(request.url);
    target.host = host.slice(4);
    return NextResponse.redirect(target, 308);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  // Next reads the nonce from the request's CSP header and puts it on its own
  // scripts; x-nonce hands it to the layout for the pixel snippet.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  // A Spanish ad links to /book?lang=es, so the page opens in Spanish. Only
  // until the visitor picks a language themselves: their choice always wins.
  const wanted = request.nextUrl.searchParams.get("lang");
  const lang = (wanted === "es" || wanted === "en") && !request.cookies.has(LANG_COOKIE) ? wanted : null;
  if (lang) {
    const sent = request.headers.get("cookie");
    requestHeaders.set("cookie", `${sent ? `${sent}; ` : ""}${LANG_COOKIE}=${lang}`);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (lang) response.cookies.set(LANG_COOKIE, lang, { maxAge: ONE_YEAR, sameSite: "lax", path: "/", httpOnly: false });
  response.headers.set("Content-Security-Policy", csp);

  // An ad click arrives with ?fbclid=... exactly once. Park it in a first-party
  // cookie, in Meta's own _fbc format, so a redirect, a consent banner or a
  // slow-loading pixel cannot lose it. Nothing is transmitted here — the value
  // only reaches Meta if the visitor accepts advertising cookies, which is the
  // promise /privacy makes.
  const fbclid = request.nextUrl.searchParams.get("fbclid");
  if (fbclid && !request.cookies.has(CLICK_COOKIE)) {
    response.cookies.set(CLICK_COOKIE, `fb.1.${Date.now()}.${fbclid}`, {
      maxAge: NINETY_DAYS,
      sameSite: "lax",
      path: "/",
      httpOnly: false,
    });
  }

  // Which ad brought this visitor (utm_source / utm_campaign / utm_content on
  // the ad link), kept so a booking can note it for the office's own count of
  // bookings per campaign and per ad. Never sent anywhere; the latest ad click
  // wins. "|" separates the parts, so it is dropped from the names.
  const utmSource = request.nextUrl.searchParams.get("utm_source");
  if (utmSource) {
    const channel = utmSource.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 20);
    const part = (name: string) => (request.nextUrl.searchParams.get(name) ?? "").replace(/\|/g, " ").slice(0, 80);
    const campaign = part("utm_campaign");
    const ad = part("utm_content");
    if (channel) {
      response.cookies.set(SOURCE_COOKIE, ad ? `${channel}|${campaign}|${ad}` : `${channel}|${campaign}`, {
        maxAge: THIRTY_DAYS,
        sameSite: "lax",
        path: "/",
        httpOnly: true,
      });
    }
  }

  return response;
}

export const config = {
  // Without a matcher this runs on static files and image optimisation too.
  matcher: [
    // Not /api: the proxy only parks the ad click id, and running it on API
    // routes would buffer (and cap) request bodies such as check-in photos.
    "/((?!api/|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|avif)$).*)",
  ],
};
