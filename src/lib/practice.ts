import { insurancePayers } from "./insurance";

export const practice = {
  name: "Arizona Women's Specialists",
  specialty: "Gynecologist",
  addressLine: "4700 N 51st Ave, Ste 5, Phoenix, AZ",
  addressFull: "4700 N 51st Ave, Ste 5, Phoenix, AZ 85031",
  address: {
    street: "4700 N 51st Ave, Ste 5",
    city: "Phoenix",
    state: "AZ",
    zip: "85031",
  },
  phone: "(623) 846-7597",
  timezone: "MST",
  mapsQuery: "4700 N 51st Ave Ste 5, Phoenix, AZ 85031",
  photoAlt: "Arizona Women's Specialists logo",
  bookingPartner: "The office partners with Arizona to schedule appointments",
  /** First paragraph shows collapsed; "show more" reveals the rest. */
  bio: [
    "Arizona Women's Specialists is a highly skilled gynecology practice. The team sees patients at their office in Phoenix, AZ.",
    "As part of their formal education and training, the physicians at Arizona Women's Specialists completed medical degrees at the University of Arizona, Tucson, and residencies at Banner - University Medical Center, Phoenix. They are certified by the American Board of Obstetrics and Gynecology.",
    "The team is fluent in English and Spanish, which allows them to serve patients from diverse linguistic backgrounds. During consultations, they listen to patients, explain their conditions, and develop personalized treatment plans tailored to their needs, goals, and preferences.",
  ],
} as const;

/**
 * Every visit reason, named exactly as on the practice's Zocdoc listings
 * (checked Oct 6, 2026). `popular` is the first group of the dropdown.
 */
export const visitReasons = {
  popular: [
    "Annual Pap Smear / GYN Exam",
    "Birth Control / Contraception",
    "Gynecology Consultation",
    "New Patient Visit",
    "OB-GYN Consultation",
  ],
  all: [
    "Abnormal Pap Test",
    "Breast Pain",
    "Confirmation of Pregnancy",
    "Female Infertility",
    "Fertility Awareness / Natural Family Planning",
    "First Trimester Screening",
    "Genetic Counseling / Pregnancy Screening",
    "IUD Insertion",
    "IUD Removal",
    "Missed Periods",
    "OB Consultation",
    "OB-GYN Follow Up",
    "Pre-conception Counseling",
    "Pregnancy Follow Up",
    "Pregnancy Test",
    "Prenatal Care",
    "Prenatal Care - First Trimester",
    "Prenatal Care - Second Trimester",
    "Recurrent Pregnancy Loss",
    "Sexually Transmitted Infection (STI) Testing",
    "Ultrasound",
    "Ultrasound Scan - Abdominal / Pelvic",
    "Unwanted Pregnancy",
    "Vaginal Discharge / Infection",
    "Weight Loss Consultation",
    "Weight Loss Follow Up",
    "Weight Management",
  ],
} as const;

export const ALL_VISIT_REASONS: readonly string[] = [...visitReasons.popular, ...visitReasons.all];

/**
 * Each provider's own list, in the order their Zocdoc booking form shows it —
 * the first five are that provider's "popular" group. Admin → Appointment
 * slots → Visit reasons can change these; until it does, these apply.
 */
export const zocdocReasons: Record<string, readonly string[]> = {
  denton: [
    "Annual Pap Smear / GYN Exam",
    "Birth Control / Contraception",
    "Gynecology Consultation",
    "New Patient Visit",
    "OB-GYN Consultation",
    "Confirmation of Pregnancy",
    "First Trimester Screening",
    "Missed Periods",
    "OB Consultation",
    "OB-GYN Follow Up",
    "Pre-conception Counseling",
    "Pregnancy Follow Up",
    "Pregnancy Test",
    "Prenatal Care",
    "Prenatal Care - First Trimester",
    "Prenatal Care - Second Trimester",
    "Sexually Transmitted Infection (STI) Testing",
    "Ultrasound",
    "Vaginal Discharge / Infection",
  ],
  tate: [
    "Annual Pap Smear / GYN Exam",
    "Birth Control / Contraception",
    "OB-GYN Consultation",
    "OB-GYN Follow Up",
    "Vaginal Discharge / Infection",
    "Breast Pain",
    "Confirmation of Pregnancy",
    "First Trimester Screening",
    "Missed Periods",
    "Pregnancy Test",
    "Prenatal Care - First Trimester",
    "Ultrasound",
  ],
  shah: [
    "Birth Control / Contraception",
    "Gynecology Consultation",
    "New Patient Visit",
    "OB-GYN Consultation",
    "Weight Loss Consultation",
    "Abnormal Pap Test",
    "Confirmation of Pregnancy",
    "Female Infertility",
    "Fertility Awareness / Natural Family Planning",
    "First Trimester Screening",
    "Genetic Counseling / Pregnancy Screening",
    "IUD Insertion",
    "IUD Removal",
    "Missed Periods",
    "OB-GYN Follow Up",
    "Pregnancy Test",
    "Prenatal Care - First Trimester",
    "Recurrent Pregnancy Loss",
    "Ultrasound",
    "Ultrasound Scan - Abdominal / Pelvic",
    "Unwanted Pregnancy",
    "Vaginal Discharge / Infection",
    "Weight Loss Follow Up",
    "Weight Management",
  ],
};

export const defaultVisitReason = "OB-GYN Consultation";

/** Longest optional note a patient can type under the visit reason when booking. */
export const REASON_NOTE_MAX = 300;

/** The reason to start a provider's form on: the current one if they take it. */
export function reasonFor(options: readonly string[], current: string): string {
  if (options.includes(current)) return current;
  return options.includes(defaultVisitReason) ? defaultVisitReason : (options[0] ?? current);
}

/**
 * The reason to start on for visitors from the free-pregnancy-test ad. The
 * office renames reasons in Admin → Doctors, so it is looked up in the lists
 * of the providers who can be booked instead of relying on one fixed name.
 */
export function pregnancyReason(lists: readonly (readonly string[])[]): string {
  const all = lists.flat();
  return (
    all.find((reason) => reason === "Pregnancy Test") ??
    all.find((reason) => /pregnancy test|possible pregnancy|confirmation of pregnancy/i.test(reason)) ??
    "Pregnancy Test"
  );
}

export const highlights = [
  {
    icon: "calendar" as const,
    title: "New patient appointments",
    body: "Appointments available for new patients on Arizona",
  },
  {
    icon: "shield" as const,
    title: "In-network insurances",
    body: "Aetna, BlueCross BlueShield, Cigna, Medicare, UnitedHealthcare",
    action: "insurance" as const,
    actionLabel: "(200+) more in-network plans",
  },
  {
    icon: "clock" as const,
    title: "Short wait times",
    body: "Patients are typically seen within 15 minutes of their scheduled time",
  },
  {
    icon: "globe" as const,
    title: "Languages spoken",
    body: "English, Spanish, Gujarati, and Hindi are spoken in the office",
  },
];

export type Carrier = {
  name: string;
  /** Text shown inside the logo tile — stand-in for the carrier mark. */
  short: string;
  color: string;
  popular?: boolean;
};

/** "CorVel PPO" under CorVel → "PPO"; "IHP – Claritev PPO" under IHP → "Claritev PPO". */
function bookingPlanName(network: string, plan: string) {
  const rest = plan.startsWith(`${network} `) ? plan.slice(network.length).replace(/^\s*[–-]?\s*/, "") : "";
  return rest && !rest.startsWith("(") ? rest : plan;
}

/**
 * The PPO, auto, workers' comp and discount networks from the Insurance page
 * (src/lib/insurance.ts), with the plans under each. Booking offers them as
 * carriers.
 */
export const acceptedNetworks: { name: string; short: string; plans: string[] }[] = insurancePayers
  .filter((payer) => payer.group === "network")
  .map(({ name, short, plans }) => ({ name, short, plans: plans.map((plan) => bookingPlanName(name, plan.name)) }));

const listed: Carrier[] = [
  { name: "1199SEIU National Benefit Fund", short: "1199", color: "#1b4f9c" },
  { name: "6 Degrees Health", short: "6DH", color: "#0f766e" },
  { name: "Aetna", short: "aetna", color: "#7d3f98", popular: true },
  { name: "AHCCCS", short: "AHC", color: "#1f6f4a", popular: true },
  { name: "Ambetter from Arizona Complete Health", short: "AMB", color: "#5b2d90" },
  // Not on the practice's roster as a quick pick (Nov 2026): our Blue Cross plan is BCBS of Arizona.
  { name: "Anthem Blue Cross Blue Shield", short: "Anthem", color: "#005eb8" },
  { name: "Banner University Family Care", short: "BUFC", color: "#00427e" },
  { name: "Beech Street", short: "BS", color: "#4a5568" },
  { name: "Blue Cross Blue Shield of Arizona", short: "BCBS", color: "#0067b1", popular: true },
  { name: "Bright HealthCare", short: "Bright", color: "#e0592a" },
  { name: "CareFirst", short: "CF", color: "#0071ce" },
  { name: "ChoiceCare Network", short: "CCN", color: "#146c43" },
  { name: "Cigna", short: "Cigna", color: "#e35205", popular: true },
  { name: "Coventry Health Care", short: "CHC", color: "#8b1f41" },
  { name: "Devoted Health", short: "DH", color: "#2b6cb0" },
  { name: "Emblem Health", short: "EH", color: "#00857d" },
  { name: "First Health Network", short: "FHN", color: "#1b4f9c" },
  { name: "Freedom Life", short: "FL", color: "#4a5568" },
  { name: "GEHA", short: "GEHA", color: "#0b5cab" },
  { name: "Golden Rule", short: "GR", color: "#b8860b" },
  { name: "Health Choice Arizona", short: "HCA", color: "#1f6f4a" },
  { name: "Health Net", short: "HN", color: "#0067b1" },
  { name: "Humana", short: "Humana", color: "#5c8727" },
  { name: "Magellan Health", short: "MH", color: "#00549f" },
  // Not a quick-pick box any more (Nov 2026); still in "All carriers" while the practice decides.
  { name: "Medicare", short: "Medicare", color: "#0b5cab" },
  { name: "Mercy Care", short: "Mercy", color: "#12100c", popular: true },
  { name: "Molina Healthcare", short: "Molina", color: "#00a1a1" },
  { name: "Nippon Life Benefits", short: "NLB", color: "#a51c30" },
  { name: "Oscar Health", short: "Oscar", color: "#0f4c81" },
  { name: "Oxford Health Plans", short: "OHP", color: "#1b4f9c" },
  { name: "PHCS Network", short: "PHCS", color: "#003b71" },
  { name: "Premera Blue Cross", short: "PBC", color: "#0067b1" },
  { name: "Sana Benefits", short: "Sana", color: "#2f855a" },
  { name: "SelectHealth", short: "SH", color: "#00857d" },
  { name: "TRICARE For Life", short: "TFL", color: "#1b4f9c" },
  { name: "Tricare West", short: "TW", color: "#1b4f9c" },
  { name: "UMR", short: "UMR", color: "#1c4f9c" },
  { name: "UnitedHealthcare", short: "UHC", color: "#1c4f9c", popular: true },
  { name: "US Health Group", short: "USHG", color: "#4a5568" },
  { name: "WellCare", short: "WC", color: "#00579c" },
  { name: "Wellpoint", short: "WP", color: "#005eb8" },
];

export const carriers: Carrier[] = [
  ...listed,
  ...acceptedNetworks
    .filter(({ name }) => !listed.some((carrier) => carrier.name === name))
    .map(({ name, short }) => ({ name, short, color: "#5c1e2d" })),
].sort((a, b) => a.name.localeCompare(b.name, "en"));

const CARRIER_PLANS: Record<string, string[]> = {
  Aetna: [
    "Choice POS II",
    "Managed Choice POS (Open Access)",
    "Open Access Elect Choice EPO",
    "Signature Administrators PPO",
  ],
  "Blue Cross Blue Shield of Arizona": [
    "Blue Card PPO",
    "Alliance HMO",
    "Blue Choice PPO",
    "Blue Advantage HMO",
  ],
  Cigna: ["Open Access Plus", "PPO", "LocalPlus", "SureFit"],
  UnitedHealthcare: ["Choice Plus POS", "Options PPO", "Navigate HMO", "Charter Balanced"],
  Medicare: ["Medicare Part B", "Medicare Advantage"],
  "Mercy Care": ["Mercy Care Complete Care", "Mercy Care Advantage", "Mercy Care DDD"],
  "Anthem Blue Cross Blue Shield": ["Blue Access PPO", "Pathway HMO", "National PPO (BlueCard)"],
  Humana: ["ChoiceCare Network PPO", "National POS", "Gold Plus HMO"],
  AHCCCS: ["Health Choice Arizona", "Mercy Care", "Banner University Family Care"],
  ...Object.fromEntries(acceptedNetworks.map(({ name, plans }) => [name, plans])),
};

const DEFAULT_PLANS = ["PPO", "HMO", "POS", "EPO"];

/**
 * The insurance a patient gave when booking. `unlisted` marks a carrier they
 * typed in because it isn't in our list — the front desk checks coverage
 * before the visit. `memberId` is optional and only ever shown to staff.
 */
export type InsuranceChoice = { carrier: string; plan: string; memberId?: string; unlisted?: boolean };

/** "Cigna · PPO", or just the name for a typed-in carrier without a plan. */
export function insuranceLabel(insurance: Pick<InsuranceChoice, "carrier" | "plan">): string {
  return insurance.plan ? `${insurance.carrier} · ${insurance.plan}` : insurance.carrier;
}

const plainText = (value: unknown, max: number) =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";

/**
 * Insurance from a booking request. Whether the carrier is in our list is
 * decided here, on the server — never taken from the browser.
 */
export function cleanInsurance(value: unknown): InsuranceChoice | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const carrier = plainText(input.carrier, 80);
  if (!carrier) return null;
  const plan = plainText(input.plan, 80);
  const memberId = plainText(input.memberId, 30);
  const unlisted = !carriers.some((item) => item.name === carrier);
  return { carrier, plan, ...(memberId ? { memberId } : {}), ...(unlisted ? { unlisted: true } : {}) };
}

export function plansFor(carrier: string): string[] {
  return CARRIER_PLANS[carrier] ?? DEFAULT_PLANS;
}


/** A women's practice: the booking form offers Female only (Nov 2026). */
export const BOOKING_SEX = "Female";
