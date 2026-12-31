// In a real (headless) Chrome, phone size: a half-filled booking survives a
// reload (Facebook's in-app browser does this while the patient fetches the
// code), "Start over" empties it, nothing stays after booking — and the
// free-pregnancy-test box shows only to visitors from the Meta ads.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CHROME_CANDIDATES } from "./browser.mjs";
import { codeFor, jar, sleep, TINY_PNG } from "./lib.mjs";

const EMAIL = "kept.form@e2e.test";

export async function run({ call, check, base, db, mailDir, admin }) {
  console.log("\n# Booking form kept on the device");
  const chromePath = CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate));
  if (!chromePath) {
    console.log("SKIP  no Chrome found (set CHROME_PATH to run the browser checks)");
    return;
  }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "awsp-e2e-"));
  const picture = path.join(profile, "id.png");
  fs.writeFileSync(picture, TINY_PNG);
  const port = 9800 + Math.floor(Math.random() * 150);
  const chrome = spawn(chromePath, ["--headless=new", `--remote-debugging-port=${port}`, "--disable-gpu", "--no-sandbox", `--user-data-dir=${path.join(profile, "chrome")}`, "about:blank"]);
  try {
    let targets;
    for (let i = 0; i < 60 && !targets; i += 1) {
      await sleep(500);
      targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => undefined);
    }
    const ws = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve) => ws.addEventListener("open", resolve));
    let id = 0;
    const pending = new Map();
    const errors = [];
    ws.addEventListener("message", (message) => {
      const event = JSON.parse(message.data);
      if (event.id && pending.has(event.id)) {
        pending.get(event.id)(event);
        pending.delete(event.id);
      } else if (event.method === "Runtime.exceptionThrown") {
        errors.push(event.params.exceptionDetails.exception?.description?.slice(0, 200) ?? "exception");
      }
    });
    const send = (method, params = {}) =>
      new Promise((resolve) => {
        id += 1;
        pending.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });
    const js = async (expression) =>
      (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.result?.value;
    /** Waits (up to 15 s) until the expression is true in the page. */
    const until = async (expression) => {
      for (let i = 0; i < 60; i += 1) {
        if (await js(expression)) return true;
        await sleep(250);
      }
      return false;
    };
    const open = async (url) => {
      await send("Page.navigate", { url: `${base}${url}` });
      await sleep(1500);
      await until(`document.readyState === "complete"`);
    };
    const reload = async () => {
      await send("Page.reload");
      await sleep(1500);
      await until(`document.readyState === "complete"`);
    };
    const click = (text) =>
      js(`(() => { const b = [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === ${JSON.stringify(text)}).pop(); b?.click(); return !!b; })()`);
    const type = (selector, value) =>
      js(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement : el.tagName === "SELECT" ? HTMLSelectElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
        return true;
      })()`);
    const read = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.value ?? null`);
    const dialog = (pattern) => `${pattern}.test(document.querySelector('[role=dialog]')?.innerText ?? "")`;
    const D = "[role=dialog] ";

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Network.enable");
    await send("DOM.enable");
    await send("Network.setBlockedURLs", { urls: ["*facebook*", "*fbcdn*"] });
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

    // The offer box.
    await open("/book");
    check("a plain visitor sees no ad offer", !(await js(`document.body.innerText.includes("Free pregnancy test") || !!document.querySelector("[data-quick-times]")`)));
    await send("Network.setCookie", { name: "awsp_lang", value: "es", url: base });
    await open("/book?utm_source=meta");
    const spanish = await js(`document.querySelector('a[href^="tel:"]')?.closest('section,aside,div')?.innerText ?? ""`);
    check("the offer shows in Spanish", /AHCCCS/.test(spanish) && !/Free pregnancy test/.test(spanish), spanish.replace(/\s+/g, " ").slice(0, 120));
    await send("Network.setCookie", { name: "awsp_lang", value: "en", url: base });
    await open("/book?utm_source=meta");
    check("a visitor from the Meta ad sees the free pregnancy test offer", await js(`document.body.innerText.includes("Free pregnancy test")`));

    // The "New Patients" ads: their own words, the ordinary visit reason, and
    // Spanish straight away from the Spanish one. Not counted, so the totals
    // checked at the end stay this visitor's own.
    const stepsBefore = await js(`localStorage.getItem("awsp_ad_steps")`);
    await send("Network.setBlockedURLs", { urls: ["*facebook*", "*fbcdn*", "*/api/ad-visits*"] });
    await send("Network.clearBrowserCookies");
    await open("/book?lang=es&utm_source=meta&utm_campaign=E2E&utm_content=New%20Patients%20-%20ES");
    check("the Spanish new-patients ad opens the page in Spanish", await js(`document.body.innerText.includes("Aceptamos pacientes nuevas") && !/pregnancy test|prueba de embarazo gratis/i.test(document.body.innerText)`));
    await click("English");
    check("…and English can still be picked", await until(`document.body.innerText.includes("New patients welcome")`));
    await reload();
    check("…and stays picked on a reload of the same link", await js(`document.body.innerText.includes("New patients welcome")`));
    await open("/book");
    check("coming back later still shows that ad's words", await js(`document.body.innerText.includes("New patients welcome")`));
    await js(`document.querySelector('[data-quick-times] button')?.click()`);
    await until(`!!document.querySelector('#visit-reason')`);
    const usual = await js(`(() => { const e = document.querySelector("#visit-reason"); return e?.value || e?.innerText || ""; })()`);
    check("…and the form starts on the ordinary visit reason", usual !== "" && !/pregnan/i.test(usual), usual);
    await js(`(() => {
      Object.keys(localStorage).filter((k) => k.startsWith("awsp_")).forEach((k) => localStorage.removeItem(k));
      const steps = ${JSON.stringify(stepsBefore)};
      if (steps) localStorage.setItem("awsp_ad_steps", steps);
    })()`);
    await send("Network.setBlockedURLs", { urls: ["*facebook*", "*fbcdn*"] });
    await send("Network.clearBrowserCookies");
    await open("/book?utm_source=meta");

    // Phones from the ad: open times on the first screen, one tap from the form.
    await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
    const quick = `[...document.querySelectorAll('[data-quick-times] button')]`;
    check("ad visitors on a phone get the next open times first", await until(`${quick}.length > 0`));
    const fits = await js(`(() => { const r = ${quick}[0].getBoundingClientRect(); return r.height > 0 && r.bottom < innerHeight - 150 ? "" : JSON.stringify(r); })()`);
    check("…on the first screen, clear of the cookie notice", fits === "", fits);
    const cards = await js(`JSON.stringify(${quick}.map((b) => ({ name: b.querySelector("[data-who]")?.innerText ?? "", cut: (() => { const e = b.querySelector("[data-who]"); return !e || e.scrollWidth > e.clientWidth; })(), face: !!b.querySelector("img, .rounded-full"), label: b.getAttribute("aria-label") })))`);
    check("…each with who it is with: face and full short name", JSON.parse(cards).every((c) => c.name && !c.cut && c.face && c.label.includes(c.name)), cards);
    check("the cookie notice waits while an ad visitor is on the first screen", !(await js(`!!document.querySelector('[aria-label="Cookie notice"]')`)));
    await js(`window.scrollTo({ top: innerHeight, behavior: "instant" })`);
    check("…and asks once they scroll down", await until(`!!document.querySelector('[aria-label="Cookie notice"]')`));
    await js(`window.scrollTo({ top: 0, behavior: "instant" })`);
    check("staying on the page for 10 seconds is counted", await until(`(localStorage.getItem("awsp_ad_steps") ?? "").includes("stay")`));
    const html = await fetch(`${base}/book?utm_source=meta`).then((response) => response.text());
    const inPage = html.match(/<button[^>]*name="time"[^>]*value="([^"]+)"|<button[^>]*value="([^"]+)"[^>]*name="time"/);
    check("the open times are in the page before any script runs", Boolean(inPage));
    await open(`/book?time=${inPage?.[1] ?? inPage?.[2]}`);
    check("a time tapped before the scripts loaded opens the form", await until(`!!document.querySelector('[role=dialog]')`));
    check("…once: the address no longer carries it", !(await js("location.search.includes('time=')")));
    await js("localStorage.removeItem('awsp_booking_draft')");
    await open("/book?utm_source=meta");
    await until(`${quick}.length > 0`);
    check("…each on its own day, soonest first", await js(`(() => { const d = ${quick}.map((b) => b.getAttribute("aria-label").split(",").slice(0, 2).join()); return new Set(d).size === d.length && d.length <= 3; })()`));

    // The office's own reason list, without "Pregnancy Test" on it (as live).
    const A = jar();
    await call(A, "POST", "/api/admin/session", admin);
    const OWN = "Pregnancy, Missed Period or Possible Pregnancy";
    const was = (await call(A, "GET", "/api/admin/provider-reasons")).data.reasons;
    const added = await call(A, "POST", "/api/admin/visit-reasons", { reason: OWN });
    const put = await call(A, "PUT", "/api/admin/provider-reasons", { reasons: Object.fromEntries(Object.keys(was).map((key) => [key, ["Gynecology Consultation", OWN]])) });
    await open("/book?utm_source=meta");
    check("the open times still show when the office renames its reasons", await until(`${quick}.length > 0`), `${added.status} ${put.status} ${put.text.slice(0, 120)}`);
    await js(`${quick}[0].click()`);
    await until(`!!document.querySelector('#visit-reason-note')`);
    const reason = await js(`(() => { const e = document.querySelector("#visit-reason"); return e?.value || e?.innerText || ""; })()`);
    check("…and the form starts on the office's own pregnancy reason", reason.includes(OWN), reason);
    await call(A, "PUT", "/api/admin/provider-reasons", { reasons: was });
    if (!Object.values(was).flat().includes(OWN)) await call(A, "DELETE", "/api/admin/visit-reasons", { reason: OWN });
    await js(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
    await js(`Object.keys(localStorage).filter((k) => k.startsWith("awsp_booking_draft")).forEach((k) => localStorage.removeItem(k))`);
    await open("/book?utm_source=meta");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

    // Pick a time and fill in the visit details (the first button is a quick time).
    const slot = `[...document.querySelectorAll('[role="group"] button')].find((b) => /\\d:\\d\\d/.test(b.textContent) && !b.disabled)`;
    // The visits above left the form open and wiped the device: forget what they still hold.
    await db.collection("slots").updateMany({ holds: { $exists: true } }, { $unset: { holds: "" } });
    await until(`!!${slot}`);
    await js(`${slot}.click()`);
    check("a time opens the visit details", await until(`!!document.querySelector('#visit-reason-note')`));
    // The time is kept for this patient while they fill in the form.
    const running = () => db.collection("slots").find({ holds: { $elemMatch: { until: { $gt: new Date() } } } }).toArray();
    const notice = `document.querySelector('[role=dialog] [data-hold="on"]')?.innerText ?? ""`;
    check("the form says the time is held for 10 minutes", await until(`${notice}.includes("held for you for 10 minutes")`), await js(notice));
    const [heldSlot, ...more] = await running();
    check("…it is, and it is the only one this patient holds", Boolean(heldSlot) && more.length === 0, `${more.length + (heldSlot ? 1 : 0)}`);
    const holdOf = async () => (await db.collection("slots").findOne({ _id: heldSlot._id })).holds?.[0];
    const { by } = await holdOf();
    await type("#visit-reason-note", "Kept note");
    await js(`[...document.querySelectorAll('[role=dialog] button')].find((b) => /Insurance carrier and plan/.test(b.textContent))?.click()`);
    await until(`[...document.querySelectorAll('button')].some((b) => /Self Pay/i.test(b.textContent))`);
    await js(`[...document.querySelectorAll('button')].filter((b) => /Self Pay/i.test(b.textContent)).pop().click()`);
    await sleep(400);
    await reload();
    check("reload on the visit details reopens them", await until(`document.querySelector('#visit-reason-note')?.value === "Kept note"`));
    check("…and the time is still held by the same patient", await until(`${notice} !== ""`) && (await holdOf())?.by === by && (await running()).length === 1);
    check("the insurance answer is kept", await js(dialog("/Self Pay/i")));
    await click("Continue");
    await until(`!!document.querySelector('${D}[autocomplete="given-name"]')`);

    // About you, then a reload.
    const fields = {
      [`${D}[autocomplete="email"]`]: EMAIL,
      [`${D}[autocomplete="given-name"]`]: "Kept",
      [`${D}[autocomplete="family-name"]`]: "Form",
      [`${D}[autocomplete="bday"]`]: "04-12-1994",
      "#booking-phone": "(602) 555-0142",
      [`${D}[autocomplete="address-line1"]`]: "4700 N 51st Ave",
      [`${D}[autocomplete="address-level2"]`]: "Phoenix",
      [`${D}[autocomplete="postal-code"]`]: "85031",
    };
    const fill = async () => {
      for (const [selector, value] of Object.entries(fields)) await type(selector, value);
      const { result } = await send("DOM.getDocument");
      const input = await send("DOM.querySelector", { nodeId: result.root.nodeId, selector: `${D}input[name="idPhoto"]` });
      await send("DOM.setFileInputFiles", { nodeId: input.result.nodeId, files: [picture] });
      await until(`!!localStorage.getItem("awsp_booking_draft_photo")`);
      await sleep(400);
    };
    const values = async () => {
      const all = {};
      for (const selector of Object.keys(fields)) all[selector] = await read(selector);
      return JSON.stringify(all);
    };
    await fill();
    const before = await values();
    await reload();
    check("reload on the form says it was kept", await until(dialog("/We kept what you typed earlier/")));
    const after = await values();
    check("every field comes back", after === before && !/null|""/.test(after), after === before ? "" : `${before} → ${after}`);
    check("the photo ID comes back", await until(`(document.querySelector('[role=dialog] img[src^="blob:"]')?.naturalWidth ?? 0) > 0`));

    // Start over.
    await click("Start over");
    await sleep(400);
    check("Start over empties the form and the photo",
      (await read(`${D}[autocomplete="given-name"]`)) === "" &&
        !(await js(`!!localStorage.getItem("awsp_booking_draft_photo")`)) &&
        !(await js(`(localStorage.getItem("awsp_booking_draft") ?? "").includes("Kept")`)));

    // The code step, then a reload while "checking email".
    await fill();
    await db.collection("slots").updateOne({ _id: heldSlot._id }, { $set: { "holds.0.until": new Date(Date.now() + 30_000) } });
    const asked = Date.now() - 1000;
    await click("Continue");
    const codeBox = `document.querySelector('[role=dialog] [autocomplete="one-time-code"]')`;
    check("Continue asks for the emailed code", await until(`!!${codeBox}`), await js(`document.querySelector('[role=dialog] [role=alert]')?.innerText ?? ""`));
    check("asking for the code gives another 10 minutes", (await holdOf())?.until - Date.now() > 9 * 60_000);
    const { code } = await codeFor(mailDir, EMAIL, asked);
    await reload();
    check("reload on the code step reopens the code box", await until(`!!${codeBox}`));
    await type(`${D}[autocomplete="one-time-code"]`, code ?? "");
    await click("Verify & book");
    const booked = await until(`!!document.querySelector('[role=dialog]') && !document.querySelector('[role=dialog] [autocomplete="one-time-code"]') && !document.querySelector('[role=dialog] [autocomplete="given-name"]')`);
    check("the code still books the visit", booked, booked ? "" : await js(`document.querySelector('[role=dialog]')?.innerText.slice(-300)`));
    const saved = await db.collection("bookings").find({ "patient.email": EMAIL }).toArray();
    check("exactly one booking was saved", saved.length === 1, `${saved.length}`);
    check("nothing is left on the device after booking", (await js(`Object.keys(localStorage).filter((k) => k.startsWith("awsp_booking_draft")).length`)) === 0);
    await reload();
    await sleep(1500);
    check("the form does not reopen after booking", !(await js(`!!document.querySelector('[role=dialog]')`)));
    check("nothing stays held after booking", (await running()).length === 0);

    // Closing the form, and losing the time to someone else.
    await until(`!!${slot}`);
    await js(`${slot}.click()`);
    await until(`${notice} !== ""`);
    const wasHeld = (await running()).length;
    await js(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
    await sleep(700);
    check("closing the form opens the time again", wasHeld === 1 && (await running()).length === 0);
    await js(`${slot}.click()`);
    await until(`${notice} !== ""`);
    const [lost] = await running();
    await db.collection("slots").updateOne({ _id: lost._id }, { $set: { holds: [{ by: "f".repeat(32), until: new Date(Date.now() + 600_000) }] } });
    await reload();
    check("a time lost meanwhile: back to the open times, saying so", await until(dialog("/no longer open. Please pick another/")));
    await db.collection("slots").updateOne({ _id: lost._id }, { $set: { holds: [] } });
    await js(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
    const counted = await db.collection("ad_visits").find().toArray();
    const sum = (step) => counted.reduce((total, row) => total + (row[step] ?? 0), 0);
    check("the ad visitor counts once at each step, however often the page reloads",
      ["visit", "stay", "time", "form", "code"].every((step) => sum(step) === 1), JSON.stringify(counted));
    check("…and only totals are stored", counted.every((row) => Object.keys(row).every((key) => ["_id", "day", "campaign", "ad", "visit", "stay", "call", "time", "form", "code"].includes(key))));
    check("no JS errors", errors.length === 0, errors.join(" | "));
    ws.close();
  } finally {
    chrome.kill();
    await sleep(500);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
