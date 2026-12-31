/**
 * End-to-end tests against a real server and a throwaway database.
 *
 *   npm run test:e2e               build, seed, start, test, clean up
 *   npm run test:e2e -- --no-build  reuse the last `next build`
 *   npm run test:e2e -- --keep      leave the test database for a look afterwards
 *
 * Safety: refuses to run unless MONGODB_URI points at this machine, and only
 * ever touches the "arizona_e2e" database (dropped before and after). Mail
 * goes to a local fake SMTP server; Meta's server events are switched off.
 */
import "../../scripts/load-env.mjs";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";
import { client, reporter, sleep } from "./lib.mjs";
import * as articleAi from "./article-ai.mjs";
import * as articles from "./articles.mjs";
import { startFakeAnthropic } from "./fake-anthropic.mjs";
import * as bookingButtons from "./booking-buttons.mjs";
import * as bookingDraft from "./booking-draft.mjs";
import * as browser from "./browser.mjs";
import * as chat from "./chat.mjs";
import * as checkin from "./checkin.mjs";
import * as doctors from "./doctors.mjs";
import * as insurance from "./insurance.mjs";
import * as login from "./login.mjs";
import * as phone from "./phone.mjs";
import * as patientEdit from "./patient-edit.mjs";
import * as archive from "./archive.mjs";
import * as auditLog from "./audit.mjs";
import * as mfa from "./mfa.mjs";
import * as hardening from "./hardening.mjs";
import * as holidays from "./holidays.mjs";
import * as schedule from "./schedule.mjs";
import * as selfPay from "./self-pay.mjs";
import * as slotHold from "./slot-hold.mjs";
import * as team from "./team.mjs";
import * as security from "./security.mjs";
import * as siteContent from "./site.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DB = "arizona_e2e";
const PORT = Number(process.env.E2E_PORT ?? 3111);
const SMTP_PORT = Number(process.env.E2E_SMTP_PORT ?? 2526);
const AI_PORT = Number(process.env.E2E_AI_PORT ?? 2527);
// Test-only: the scheduler's secret for /api/cron/* in this run.
process.env.E2E_CRON_SECRET = "e2e-cron-secret-not-real-0123456789";
const BASE = `http://localhost:${PORT}`;
const ADMIN = { email: "admin@e2e.test", password: "E2e-admin-pass-1" };
const DOCTOR = { email: "denton@arizonawomen.com", password: "E2e-doctor-pass-1" };
const NEXT_BIN = path.join(root, "node_modules", "next", "dist", "bin", "next");

const uri = process.env.MONGODB_URI ?? "";
const host = (() => {
  try {
    return new URL(uri).hostname;
  } catch {
    return "";
  }
})();
if (!["localhost", "127.0.0.1", "::1", "mongo"].includes(host)) {
  console.error(`Refusing to run: MONGODB_URI must point at this machine (got "${host || "nothing"}").`);
  process.exit(1);
}
if (!process.env.SESSION_SECRET) {
  console.error("SESSION_SECRET is not set.");
  process.exit(1);
}

const run = (args, env = {}) => {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
  if (result.status !== 0) throw new Error(`failed: node ${args.join(" ")}`);
};
const waitForPort = async (port) => {
  for (let i = 0; i < 120; i += 1) {
    const open = await new Promise((resolve) => {
      const socket = net.connect(port, "127.0.0.1", () => {
        socket.end();
        resolve(true);
      });
      socket.on("error", () => resolve(false));
    });
    if (open) return;
    await sleep(500);
  }
  throw new Error(`nothing listening on ${port}`);
};
const dropDb = async () => {
  const mongo = await MongoClient.connect(uri);
  await mongo.db(DB).dropDatabase();
  await mongo.close();
};

const mailDir = fs.mkdtempSync(path.join(os.tmpdir(), "awsp-mail-"));
let server;
let sink;
let fakeAi;
let mongo;
const { check, results } = reporter();

try {
  if (!process.argv.includes("--no-build")) run([NEXT_BIN, "build"]);

  await dropDb();
  const seedEnv = { MONGODB_DB: DB };
  run(["scripts/seed.mjs", "--email", ADMIN.email, "--password", ADMIN.password, "--name", "E2E Admin", "--doctors", "--doctor-password", DOCTOR.password], seedEnv);
  run(["scripts/seed-demo.mjs"], { ...seedEnv, SEED_NEXT_WEEK: "1" });

  // The AI writer talks to a local stand-in, never the real Claude API.
  fakeAi = startFakeAnthropic(AI_PORT);
  sink = spawn(process.execPath, [path.join(root, "tests/e2e/smtp-sink.mjs"), mailDir, String(SMTP_PORT)], { stdio: "ignore" });
  server = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(PORT)], {
    cwd: root,
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      // No Claude credentials from this machine's shell: the AI goes to the stand-in.
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("ANTHROPIC_"))),
      MONGODB_DB: DB,
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(SMTP_PORT),
      SMTP_SECURE: "false",
      SMTP_USER: "sink@example.com",
      SMTP_PASS: "sinkpass",
      SMTP_FROM: "Arizona Women Specialists <info@example.com>",
      META_CAPI_ACCESS_TOKEN: "disabled-for-test",
      HEALTH_KEY: "",
      TRUST_PROXY_HEADERS: "1",
      ANTHROPIC_API_KEY: "e2e-fake-key",
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${AI_PORT}`,
      ARTICLE_AI_MODEL: "",
      CRON_SECRET: process.env.E2E_CRON_SECRET,
    },
  });
  await waitForPort(SMTP_PORT);
  await waitForPort(PORT);

  mongo = await MongoClient.connect(uri);
  const ctx = { call: client(BASE, mailDir), check, base: BASE, db: mongo.db(DB), mailDir, admin: ADMIN, doctor: DOCTOR, root, fakeAi };
  // Order matters: Doctors & Settings changes the admin's password, so it runs last.
  for (const suite of [schedule, security, browser, bookingDraft, siteContent, bookingButtons, insurance, phone, slotHold, patientEdit, checkin, chat, hardening, team, selfPay, archive, auditLog, articles, articleAi, holidays, login, mfa, doctors]) await suite.run(ctx);
} catch (error) {
  check(`run finished without crashing`, false, error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await mongo?.close().catch(() => undefined);
  server?.kill();
  sink?.kill();
  await fakeAi?.close();
  await sleep(500);
  if (!process.argv.includes("--keep")) await dropDb().catch(() => undefined);
  fs.rmSync(mailDir, { recursive: true, force: true });
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) console.log(`Failed:\n  - ${failed.map((result) => result.name).join("\n  - ")}`);
process.exit(failed.length ? 1 : 0);
