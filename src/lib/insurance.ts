/**
 * The plans on the Insurance page (Dec 2026).
 *
 * Source: ASPA's "Provider Credentialing Status Summary" (Lin Hoang, Jul 4
 * 2026) — both tabs: "ASPA Membership Insurance Plans" (62 plan headings) and
 * "DIRECT Insurance Plans" (16 rows). Dr. Shah's rules for the page:
 * - AHCCCS first, then commercial, Marketplace and Medicare products by the
 *   name on the member's card, then the PPO / auto / workers' comp / discount
 *   networks, each clearly labeled.
 * - Show whether Dr. Shah or Julie Denton accepts each one. Kylee Tate is
 *   left out of new listings.
 * - Show an office (Maryvale / Arrowhead) only where the plan's own provider
 *   directory lists that provider there (read-only checks, Nov 24 2026).
 * - Every row on the summary is listed (Yash, Dec 13 2026) except Banner
 *   Health Network (NON PAR for everyone); duplicate headings are merged.
 *   Rows whose wording is unclear ("- AP", "IME", "Letter of Intent") are
 *   listed under ASPA's names and are on the tracker for ASPA to explain.
 *
 * Booking's insurance picker gets the network names from here
 * (`acceptedNetworks` in practice.ts).
 */

export type InsuranceGroup = "ahcccs" | "medicare" | "commercial" | "network";
export type PlanKind = "ahcccs" | "medicare" | "commercial" | "marketplace" | "ppo" | "epo" | "auto" | "workers-comp" | "discount" | "other";
export type InsuranceProvider = "shah" | "denton";
export type InsuranceOffice = "maryvale" | "arrowhead";

/** Who accepts a plan, and the offices the plan's directory confirms. */
export type Accepts = { provider: InsuranceProvider; offices?: InsuranceOffice[]; note?: string };
export type InsurancePlan = { name: string; kind: PlanKind; accepts: Accepts[]; aka?: string[] };
export type InsurancePayer = { name: string; short: string; group: InsuranceGroup; plans: InsurancePlan[]; aka?: string[] };

export const insuranceGroups: { key: InsuranceGroup; title: string; body: string }[] = [
  {
    key: "ahcccs",
    title: "AHCCCS (Arizona Medicaid)",
    body: "AHCCCS and the AHCCCS Complete Care health plans we're contracted with.",
  },
  {
    key: "medicare",
    title: "Medicare",
    body: "Original Medicare and the Medicare Advantage and dual (D-SNP) plans we accept.",
  },
  {
    key: "commercial",
    title: "Commercial & Marketplace plans",
    body: "Employer plans and individual plans, including ACA Marketplace plans where shown.",
  },
  {
    key: "network",
    title: "PPO networks, auto, workers' comp & discount programs",
    body: "If your card shows one of these networks, we're in it. Auto, workers' comp and discount programs are labeled — a discount program is not insurance.",
  },
];

export const kindLabels: Record<PlanKind, string> = {
  ahcccs: "AHCCCS",
  medicare: "Medicare",
  commercial: "Commercial",
  marketplace: "Marketplace",
  ppo: "PPO",
  epo: "EPO",
  auto: "Auto",
  "workers-comp": "Workers' comp",
  discount: "Discount program",
  other: "Other",
};

const S = (offices?: InsuranceOffice[], note?: string): Accepts => ({ provider: "shah", ...(offices ? { offices } : {}), ...(note ? { note } : {}) });
const J = (offices?: InsuranceOffice[], note?: string): Accepts => ({ provider: "denton", ...(offices ? { offices } : {}), ...(note ? { note } : {}) });
const BOTH = [S(), J()];
const plan = (name: string, kind: PlanKind, accepts: Accepts[], aka?: string[]): InsurancePlan => ({ name, kind, accepts, ...(aka ? { aka } : {}) });

export const insurancePayers: InsurancePayer[] = [
  // ── AHCCCS ──────────────────────────────────────────────────────────────
  {
    // DIRECT: AHCCCS (Dr. Shah 07/01/1997; Julie: AHCCCS provider ID on file).
    name: "AHCCCS",
    short: "AHC",
    group: "ahcccs",
    aka: ["Arizona Medicaid", "Medicaid"],
    plans: [plan("AHCCCS fee-for-service", "ahcccs", BOTH, ["AIHP", "American Indian Health Program"])],
  },
  {
    // DIRECT: Banner University Health Plan (BUHP). Banner's directory lists
    // Dr. Shah under B-UFC/ACC at Maryvale only; Julie not listed there yet.
    name: "Banner – University Family Care",
    short: "BUFC",
    group: "ahcccs",
    aka: ["Banner University Health Plans", "BUHP", "B-UFC", "BUFC"],
    plans: [plan("Banner – University Family Care (AHCCCS Complete Care)", "ahcccs", [S(["maryvale"]), J()])],
  },
  {
    // DIRECT: Health Choice + ASPA: "Health Choice - AHCCCS" (same plan, merged).
    // Health Choice's directory lists both at Maryvale.
    name: "Health Choice Arizona",
    short: "HCA",
    group: "ahcccs",
    aka: ["Health Choice", "Blue Cross Blue Shield of Arizona Health Choice", "BCBSAZ Health Choice"],
    plans: [plan("Health Choice Arizona (AHCCCS Complete Care)", "ahcccs", [S(["maryvale"]), J(["maryvale"])])],
  },
  {
    // DIRECT: Mercy Care Plan. Julie: "PAR" with no effective date and not in
    // Mercy Care's directory yet, so no office shown for her.
    name: "Mercy Care",
    short: "Mercy",
    group: "ahcccs",
    aka: ["Mercy Care Plan", "MCP"],
    plans: [plan("Mercy Care (AHCCCS Complete Care)", "ahcccs", [S(["maryvale"]), J()])],
  },
  {
    // ASPA: "Molina - AHCCCS". Molina's directory: Dr. Shah Maryvale; Julie both offices.
    name: "Molina Complete Care",
    short: "Molina",
    group: "ahcccs",
    aka: ["Molina", "Molina Healthcare", "MCC"],
    plans: [plan("Molina Complete Care (AHCCCS Complete Care)", "ahcccs", [S(["maryvale"]), J(["maryvale", "arrowhead"])])],
  },
  {
    // DIRECT: UHC - AHCCCS MEDICAID. UHC's directory: Dr. Shah Maryvale; Julie not listed yet.
    name: "UnitedHealthcare Community Plan",
    short: "UHC",
    group: "ahcccs",
    aka: ["UHC", "United Health Care", "UnitedHealthcare", "UHCCP"],
    plans: [plan("UnitedHealthcare Community Plan (AHCCCS Complete Care)", "ahcccs", [S(["maryvale"]), J()])],
  },

  // ── Medicare ────────────────────────────────────────────────────────────
  {
    // DIRECT: MEDICARE (PTANs on file). CMS data: both at Maryvale.
    name: "Medicare",
    short: "Medicare",
    group: "medicare",
    aka: ["Original Medicare", "Part B", "CMS"],
    plans: [plan("Original Medicare (Part B)", "medicare", [S(["maryvale"]), J(["maryvale"])])],
  },
  {
    // DIRECT: AETNA "-Managed Choice/PPO/HMO/EPO/Medicare HMO/Medicare PPO".
    name: "Aetna Medicare",
    short: "aetna",
    group: "medicare",
    aka: ["Aetna"],
    plans: [plan("Aetna Medicare HMO", "medicare", BOTH), plan("Aetna Medicare PPO", "medicare", BOTH)],
  },
  {
    // DIRECT: BUHP. Banner's directory lists Dr. Shah for BMA Dual (Maryvale) only.
    name: "Banner Medicare Advantage",
    short: "BMA",
    group: "medicare",
    aka: ["Banner", "BUHP", "Banner University Health Plans"],
    plans: [plan("Banner Medicare Advantage Dual (HMO D-SNP)", "medicare", [S(["maryvale"])])],
  },
  {
    // ASPA: "Health Choice - Generations Medicare". The plan was renamed
    // Health Choice Pathway (HMO D-SNP); cards carry the new name.
    name: "Health Choice Pathway",
    short: "HCP",
    group: "medicare",
    aka: ["Health Choice Generations", "Health Choice", "BCBSAZ Health Choice Pathway"],
    plans: [plan("Health Choice Pathway (HMO D-SNP) — formerly Health Choice Generations", "medicare", BOTH)],
  },
  {
    // DIRECT: Humana (Dr. Shah 12/1/2009; Julie 11/3/2026). Humana's Medicare
    // directory: Dr. Shah at Arrowhead; Julie at Maryvale and Arrowhead.
    name: "Humana",
    short: "Humana",
    group: "medicare",
    plans: [plan("Humana Medicare Advantage", "medicare", [S(["arrowhead"]), J(["maryvale", "arrowhead"])])],
  },
  {
    // ASPA: "Imperial - Medicare".
    name: "Imperial Health Plan Medicare",
    short: "Imperial",
    group: "medicare",
    aka: ["Imperial"],
    plans: [plan("Imperial Health Plan Medicare Advantage", "medicare", BOTH)],
  },
  {
    // DIRECT: UHC - MEDICARE.
    name: "UnitedHealthcare Medicare",
    short: "UHC",
    group: "medicare",
    aka: ["UHC", "United Health Care", "AARP Medicare Advantage"],
    plans: [plan("UnitedHealthcare Medicare Advantage", "medicare", BOTH, ["AARP Medicare Advantage from UnitedHealthcare"])],
  },
  {
    // DIRECT: "Allwell (Previously CARE FIRST)" — now Wellcare. Julie: "Wellcare
    // PPO" only. Wellcare's directory: both at Maryvale.
    name: "Wellcare",
    short: "WC",
    group: "medicare",
    aka: ["Allwell", "Wellcare by Allwell", "Care1st", "Care First"],
    plans: [plan("Wellcare Medicare Advantage (formerly Allwell)", "medicare", [S(["maryvale"]), J(["maryvale"], "Wellcare PPO only")])],
  },

  // ── Commercial & Marketplace ────────────────────────────────────────────
  {
    // DIRECT: AETNA. Aetna's directory (Open Choice PPO): Dr. Shah Maryvale; Julie Arrowhead.
    name: "Aetna",
    short: "aetna",
    group: "commercial",
    plans: [
      plan("Aetna Open Choice PPO", "commercial", [S(["maryvale"]), J(["arrowhead"])], ["Aetna PPO"]),
      plan("Aetna Managed Choice", "commercial", BOTH),
      plan("Aetna HMO", "commercial", BOTH),
      plan("Aetna EPO", "commercial", BOTH),
    ],
  },
  {
    // DIRECT: Blue Cross Blue Shield of AZ (products not itemized). AZ Blue's
    // directory (Statewide / National PPO): both at Maryvale.
    name: "Blue Cross Blue Shield of Arizona",
    short: "BCBS",
    group: "commercial",
    aka: ["BCBS", "BCBSAZ", "AZ Blue", "Blue Cross"],
    plans: [plan("Blue Cross Blue Shield of Arizona (AZ Blue) plans", "commercial", [S(["maryvale"]), J(["maryvale"])])],
  },
  {
    // DIRECT: Cigna. Cigna's directory: Dr. Shah at Maryvale; Julie listed
    // under another practice (Mountain Park Health), so no office shown for her.
    name: "Cigna",
    short: "Cigna",
    group: "commercial",
    plans: [plan("Cigna plans", "commercial", [S(["maryvale"]), J()])],
  },
  {
    // ASPA: "Imperial - HealthCosmos Medical Group - EPO", "Imperial -
    // Marketplace Plan - Discount", "Imperial - Wellpoint - IME".
    name: "Imperial Health Plan",
    short: "Imperial",
    group: "commercial",
    aka: ["Imperial", "HealthCosmos", "Wellpoint"],
    plans: [
      plan("Imperial Health Plan – HealthCosmos Medical Group EPO", "epo", BOTH),
      plan("Imperial Marketplace Plan – Discount", "discount", BOTH),
      plan("Imperial – Wellpoint – IME", "other", BOTH),
    ],
  },
  {
    // DIRECT: UHC - COMMERCIAL and UHC - Exchange.
    name: "UnitedHealthcare",
    short: "UHC",
    group: "commercial",
    aka: ["UHC", "United Health Care"],
    plans: [
      plan("UnitedHealthcare employer plans", "commercial", BOTH),
      plan("UnitedHealthcare Individual & Family ACA Marketplace plans", "marketplace", BOTH, ["Exchange", "Obamacare", "healthcare.gov"]),
    ],
  },

  // ── PPO networks, auto, workers' comp, discount ─────────────────────────
  {
    name: "ACPN",
    short: "ACPN",
    group: "network",
    plans: [plan("ACPN PPO", "ppo", BOTH)],
  },
  {
    name: "AmeriPlan",
    short: "AP",
    group: "network",
    plans: [plan("AmeriPlan Discount Card", "discount", BOTH)],
  },
  {
    name: "Antidote",
    short: "Antidote",
    group: "network",
    plans: [plan("Antidote PPO", "ppo", [S()])],
  },
  {
    name: "CorVel",
    short: "CorVel",
    group: "network",
    plans: [plan("CorVel PPO", "ppo", BOTH), plan("CorVel Auto", "auto", BOTH), plan("CorVel Workers' Comp", "workers-comp", BOTH)],
  },
  {
    // DIRECT: First Health/Coventry (Dr. Shah 2/1/2007; Julie NON PAR).
    name: "First Health Network",
    short: "FHN",
    group: "network",
    aka: ["First Health", "Coventry"],
    plans: [plan("First Health Network (Coventry)", "ppo", [S()])],
  },
  {
    name: "Fusion",
    short: "Fusion",
    group: "network",
    plans: [plan("Fusion PPO", "ppo", [S()])],
  },
  {
    name: "Galaxy Health",
    short: "Galaxy",
    group: "network",
    plans: [
      plan("Galaxy Health PPO", "ppo", BOTH),
      plan("Galaxy Health Workers' Comp", "workers-comp", BOTH),
      plan("Galaxy Health Savings Card", "discount", BOTH),
    ],
  },
  {
    name: "Gold Kidney Health Plan",
    short: "GKHP",
    group: "network",
    plans: [plan("Gold Kidney Health Plan", "discount", [S()])],
  },
  {
    name: "HealthSmart",
    short: "HS",
    group: "network",
    plans: [
      plan("HealthSmart PPO", "ppo", BOTH),
      plan("HealthSmart Auto", "auto", BOTH),
      plan("HealthSmart Workers' Comp", "workers-comp", BOTH),
      plan("HealthSmart ACCEL – IME", "other", BOTH),
      plan("HealthSmart HPO – AP", "other", BOTH),
    ],
  },
  {
    name: "IHP",
    short: "IHP",
    group: "network",
    aka: ["Claritev"],
    plans: [
      plan("IHP – Claritev PPO", "ppo", BOTH),
      plan("IHP – Claritev Auto", "auto", BOTH),
      plan("IHP – Claritev Workers' Comp", "workers-comp", BOTH),
      plan("IHP – Claritev Discount Card", "discount", BOTH),
    ],
  },
  {
    name: "MCCP",
    short: "MCCP",
    group: "network",
    plans: [plan("MCCP PPO", "ppo", [S()]), plan("MCCP Auto", "auto", [S()]), plan("MCCP Workers' Comp", "workers-comp", [S()])],
  },
  {
    // ASPA lists Julie (and Kylee) only. MultiPlan's directory: Julie at both offices.
    name: "MultiPlan Claritev",
    short: "MP",
    group: "network",
    aka: ["MultiPlan", "Claritev", "PHCS"],
    plans: [
      plan("MultiPlan Claritev PPO", "ppo", [J(["maryvale", "arrowhead"])]),
      plan("MultiPlan Claritev Medicare Advantage plans", "medicare", [J()]),
      plan("MultiPlan Claritev Auto", "auto", [J()]),
      plan("MultiPlan Claritev Workers' Comp", "workers-comp", [J()]),
      plan("MultiPlan Claritev ValuePoint", "discount", [J()]),
    ],
  },
  {
    // ASPA "Prime Health PPO, Auto, WC" is one row with three products.
    name: "Prime Health",
    short: "Prime",
    group: "network",
    plans: [
      plan("Prime Health PPO", "ppo", BOTH),
      plan("Prime Health Auto", "auto", BOTH),
      plan("Prime Health Workers' Comp", "workers-comp", BOTH),
      plan("Prime Health Telemedicine Program for Workers' Comp", "workers-comp", BOTH),
      plan("Prime Health WTC", "discount", BOTH),
      plan("Prime Health IME – EPO", "epo", BOTH),
      plan("Prime Health Personal Injury Network – AP", "auto", BOTH),
    ],
  },
  {
    // ASPA: Prospect rows (Julie: SCAN Desert Health Plan; Dr. Shah: Letter of Intent).
    name: "Prospect",
    short: "Prospect",
    group: "network",
    aka: ["SCAN", "Prospect Medical"],
    plans: [
      plan("Prospect – SCAN Desert Health Plan – AP", "medicare", [J()]),
      plan("Prospect – Letter of Intent – AP", "other", [S()]),
    ],
  },
  {
    name: "Provider Network of America",
    short: "PNOA",
    group: "network",
    aka: ["PNOA"],
    plans: [
      plan("Provider Network of America Primary PPO", "ppo", BOTH),
      plan("Provider Network of America Auto", "auto", BOTH),
      plan("Provider Network of America Workers' Comp", "workers-comp", BOTH),
      plan("Provider Network of America Supplemental – AP", "other", BOTH),
    ],
  },
  {
    name: "Provider Select",
    short: "PS",
    group: "network",
    plans: [plan("Provider Select PPO", "ppo", BOTH)],
  },
  {
    name: "Three Rivers Provider Network",
    short: "TRPN",
    group: "network",
    aka: ["Contigo Health", "TRPN"],
    plans: [plan("Three Rivers Provider Network – Contigo Health PPO", "ppo", BOTH)],
  },
  {
    name: "UPMC",
    short: "UPMC",
    group: "network",
    plans: [plan("UPMC PPO", "ppo", BOTH)],
  },
  {
    name: "USA Managed Care Organization",
    short: "USA MCO",
    group: "network",
    aka: ["USA MCO"],
    plans: [plan("USA Managed Care PPO", "ppo", BOTH), plan("USA Auto Medical", "auto", BOTH), plan("USA Workers' Comp", "workers-comp", BOTH)],
  },
  {
    name: "Velocity",
    short: "Velocity",
    group: "network",
    plans: [plan("Velocity PPO", "ppo", BOTH), plan("Velocity Auto", "auto", [S()]), plan("Velocity Workers' Comp", "workers-comp", [S()])],
  },
  {
    // "Zelis Healthcare Medicare" appears twice in ASPA's list (page break) —
    // one plan. Workers' comp: Julie is listed without an effective date.
    name: "Zelis Healthcare",
    short: "Zelis",
    group: "network",
    aka: ["Zelis"],
    plans: [
      plan("Zelis Healthcare Primary Plan PPO", "ppo", BOTH),
      plan("Zelis Healthcare Medicare", "medicare", BOTH),
      plan("Zelis Healthcare Medicaid / AHCCCS", "ahcccs", BOTH),
      plan("Zelis Healthcare Auto", "auto", BOTH),
      plan("Zelis Healthcare Workers' Comp", "workers-comp", BOTH),
      plan("Zelis Healthcare Supplemental", "discount", BOTH),
    ],
  },
];

/** "Dr. Shah", "Julie Denton, NP" — the names patients know. */
export const insuranceProviderNames: Record<InsuranceProvider, string> = {
  shah: "Dr. Shah",
  denton: "Julie Denton, NP",
};

export const insuranceOfficeNames: Record<InsuranceOffice, string> = {
  maryvale: "Maryvale",
  arrowhead: "Arrowhead",
};

/** Month the list was last checked against the credentialing summary. */
export const insuranceUpdated = "December 2026";
