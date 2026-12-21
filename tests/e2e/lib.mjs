// Shared helpers for the end-to-end suites (see tests/e2e/run.mjs).
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A 1×1 PNG — a real picture, since the server checks a photo's own bytes. */
export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
export const TEST_ADDRESS = { street: "4700 N 51st Ave", unit: "Apt 5", city: "Phoenix", state: "AZ", zip: "85031" };

/**
 * What the booking form sends (POST /api/bookings): the details as JSON in
 * "data" plus a photo ID. A test home address is added when the patient has
 * none. `photo: false` leaves the photo out; `photo` can also be a Blob.
 */
export function bookingForm(body, { photo = true } = {}) {
  const data = { ...body, patient: { address: TEST_ADDRESS, ...(body.patient ?? {}) } };
  const form = new FormData();
  form.set("data", JSON.stringify(data));
  if (photo) form.set("idPhoto", photo instanceof Blob ? photo : new Blob([TINY_PNG], { type: "image/png" }), "id.png");
  return form;
}

/** Collects pass/fail lines; run.mjs prints the total and sets the exit code. */
export function reporter() {
  const results = [];
  const check = (name, ok, detail = "") => {
    results.push({ name, ok: Boolean(ok) });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  };
  return { check, results };
}

let ipCounter = 0;
/**
 * A cookie jar with its own client IP (the test server runs with
 * TRUST_PROXY_HEADERS=1), so one suite's rate limits never block another's.
 */
export function jar() {
  ipCounter += 1;
  return { cookies: new Map(), ip: `10.${Math.floor(ipCounter / 250) % 250}.${ipCounter % 250}.7` };
}

/**
 * Staff sign-ins have a second step (a code by email). The test client does it
 * the way a person would: reads the code the fake mail server received and
 * sends it, ticking "remember this computer". The remembered-browser cookie is
 * then reused for that address, so later sign-ins skip the code — like staff
 * on their own computer. A jar with `noAutoMfa: true` gets the raw responses
 * (the MFA suite tests the steps themselves).
 */
const remembered = new Map();
const STAFF_SIGN_IN = new Set(["/api/admin/session", "/api/auth/session"]);

export function client(base, mailDir) {
  const raw = rawClient(base);
  return async function call(j, method, url, body, extra = {}) {
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : null;
    const auto = Boolean(j && !j.noAutoMfa && method === "POST" && STAFF_SIGN_IN.has(url) && email && mailDir);
    if (auto && remembered.has(email) && !j.cookies.has("aws_trust")) j.cookies.set("aws_trust", remembered.get(email));
    const before = Date.now();
    const result = await raw(j, method, url, body, extra);
    if (!auto || !result.data?.mfa) return result;
    const { code } = await codeFor(mailDir, email, before - 1000);
    const done = await raw(j, "POST", "/api/auth/mfa", { code, remember: true }, extra);
    if (j.cookies.has("aws_trust")) remembered.set(email, j.cookies.get("aws_trust"));
    return done;
  };
}

function rawClient(base) {
  return async function call(j, method, url, body, extra = {}) {
    const headers = { ...extra };
    if (j) {
      headers["x-forwarded-for"] = j.ip;
      if (j.cookies.size) headers.cookie = [...j.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    }
    let payload;
    if (body instanceof FormData) payload = body;
    else if (typeof body === "string") {
      headers["content-type"] = "application/json";
      payload = body;
    } else if (body !== undefined) {
      headers["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const response = await fetch(base + url, { method, headers, body: payload, redirect: "manual" });
    if (j) {
      for (const cookie of response.headers.getSetCookie()) {
        const [pair] = cookie.split(";");
        const index = pair.indexOf("=");
        const name = pair.slice(0, index);
        const value = pair.slice(index + 1);
        if (!value || /max-age=0/i.test(cookie)) j.cookies.delete(name);
        else j.cookies.set(name, value);
      }
    }
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: response.status, data, text, headers: response.headers };
  };
}

/** The 6-digit code most recently emailed to `to` after `after` (ms). */
export async function codeFor(mailDir, to, after) {
  for (let i = 0; i < 30; i += 1) {
    const files = fs.existsSync(mailDir)
      ? fs.readdirSync(mailDir).map((file) => path.join(mailDir, file)).filter((file) => fs.statSync(file).mtimeMs > after)
      : [];
    for (const file of files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)) {
      const body = fs.readFileSync(file, "utf8");
      if (body.includes(to)) return { code: body.match(/\b(\d{6})\b/)?.[1] ?? null, body };
    }
    await sleep(500);
  }
  return { code: null, body: "" };
}

/** Same signing as src/lib/booking-links.ts, so tests can open any booking's link. */
export function manageToken(bookingId) {
  const signature = createHmac("sha256", `${process.env.SESSION_SECRET}:manage-appointment`)
    .update(bookingId)
    .digest("base64url")
    .slice(0, 32);
  return `${bookingId}.${signature}`;
}

/** Today in Arizona (UTC-7, no daylight saving). */
export const arizonaToday = () => new Date(Date.now() - 7 * 3600e3).toISOString().slice(0, 10);

export function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const mondayOf = (iso) => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));

/** Fetches a page until `test` passes (pages may take a moment to show a change). */
export async function pageUntil(call, url, test, tries = 8) {
  let text = "";
  for (let i = 0; i < tries; i += 1) {
    text = (await call(null, "GET", url)).text.replace(/<!-- -->/g, "");
    if (test(text)) return text;
    await sleep(1500);
  }
  return text;
}

/** Encoded-word headers ("=?UTF-8?Q?…?=") back into text. */
function decodeWords(value) {
  return value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?utf-8\?([qb])\?([^?]*)\?=/gi, (_, kind, text) =>
      kind.toUpperCase() === "B"
        ? Buffer.from(text, "base64").toString("utf8")
        : Buffer.from(text.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (__, hex) => String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8"),
    );
}

/** One saved .eml: who it went to, the subject and the decoded text and HTML. */
export function readMail(raw) {
  const [head] = raw.split(/\r\n\r\n/);
  const headers = head.replace(/\r\n[ \t]+/g, " ");
  const header = (name) => decodeWords(headers.match(new RegExp(`^${name}: (.*)$`, "mi"))?.[1] ?? "");
  const parts = [];
  for (const match of raw.matchAll(/Content-Transfer-Encoding: (\S+)\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)(?=\r\n--|$)/gi)) {
    const [, encoding, body] = match;
    if (/base64/i.test(encoding)) parts.push(Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8"));
    else if (/quoted-printable/i.test(encoding))
      parts.push(Buffer.from(body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8"));
    else parts.push(body);
  }
  return { to: header("To"), subject: header("Subject"), body: parts.join("\n"), raw };
}

/** Mail to `to` saved after `after` (ms) whose subject contains `subject` — waits up to ~10 s. */
export async function mailTo(mailDir, to, subject, after) {
  for (let i = 0; i < 20; i += 1) {
    const files = fs.existsSync(mailDir) ? fs.readdirSync(mailDir).map((file) => path.join(mailDir, file)) : [];
    const found = files
      .filter((file) => fs.statSync(file).mtimeMs > after)
      .sort()
      .map((file) => readMail(fs.readFileSync(file, "utf8")))
      .filter((mail) => mail.to.toLowerCase().includes(to.toLowerCase()) && mail.subject.includes(subject));
    if (found.length) return found;
    await sleep(500);
  }
  return [];
}
