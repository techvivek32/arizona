// Top menu: "Insurance" and "Self Pay" tabs; the old Pricing address redirects;
// plan names awaiting billing's confirmation are not on the site.
const PENDING_PLANS = ["Molina", "Imperial", "UPMC", "HealthSmart", "Multiplan", "Prime Health", "Provider Network of America", "See all accepted plans"];
const clean = (html) => html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

export async function run({ call, check, db }) {
  console.log("\n# Self Pay and Insurance tabs");

  const old = await call(null, "GET", "/pricing");
  check("the old /pricing address sends people to /self-pay", old.status === 308 && (old.headers.get("location") ?? "").endsWith("/self-pay"), `${old.status} ${old.headers.get("location")}`);

  const selfPay = await call(null, "GET", "/self-pay");
  const page = clean(selfPay.text);
  check("the Self Pay page opens with its new headline and subtitle", selfPay.status === 200 && page.includes("Self-Pay Pricing") && page.includes("No insurance? Simple, upfront self-pay prices, with no surprises."));
  check("…says AHCCCS accepted, never WIC accepted", page.includes("AHCCCS accepted") && !page.includes("WIC accepted"));
  check("…keeps the prices", page.includes("$100") && page.includes("$75"));
  check("…no longer lists plans awaiting billing's confirmation", PENDING_PLANS.every((plan) => !page.includes(plan)), PENDING_PLANS.filter((plan) => page.includes(plan)).join(", "));
  check("…and points insured patients to the Insurance tab", page.includes("Have insurance?") && page.includes("See the plans we accept") && page.includes('href="/insurance"'));

  const home = clean((await call(null, "GET", "/")).text);
  check("the menu has Insurance and Self Pay, and no Pricing", home.includes(">Insurance<") && home.includes(">Self Pay<") && !home.includes('href="/pricing"'));
  check("the Home page no longer lists those plans either", PENDING_PLANS.every((plan) => !home.includes(plan)) && home.includes("See the plans we accept"));
  const plans = await db.collection("plans").find().toArray();
  const firstVisit = plans.find((plan) => /new patient/i.test(`${plan.title} ${plan.tag}`));
  check(
    "the Home page's Self Pay card quotes the price from Admin → Pricing",
    Boolean(firstVisit) && home.includes(`${firstVisit.amount.replace(/\.00$/, "")} first visit`),
    firstVisit?.amount,
  );
  check("\"Cash Pay\" appears nowhere", !/cash pay/i.test(home) && !/cash pay/i.test(page));

  const insurance = await call(null, "GET", "/insurance");
  const insurancePage = clean(insurance.text);
  check(
    "the Insurance tab opens with the practice's own wording",
    insurance.status === 200 &&
      insurancePage.includes("We accept most major insurance plans and AHCCCS, and help you use your benefits. If you are pregnant, we can refer you to WIC.") &&
      insurancePage.includes("Search your insurance"),
  );
  // Dec 2026: plans from ASPA's credentialing summary, AHCCCS first.
  const sections = ["AHCCCS (Arizona Medicaid)", "Medicare", "Commercial & Marketplace plans", "PPO networks, auto, workers' comp & discount programs"];
  const at = sections.map((title) => insurancePage.indexOf(`>${title}</h3>`));
  check("…lists AHCCCS first, then Medicare, commercial & Marketplace, then networks", at.every((index, i) => index > 0 && (i === 0 || index > at[i - 1])), at.join(","));
  check(
    "…with every carrier and network from the credentialing summary",
    ["Mercy Care", "Health Choice Arizona", "Molina Complete Care", "UnitedHealthcare Community Plan", "Health Choice Pathway", "Wellcare", "Aetna", "Cigna", "Blue Cross Blue Shield of Arizona", "Velocity", "Provider Select", "Prime Health", "MultiPlan Claritev", "IHP", "Gold Kidney Health Plan", "Galaxy Health", "Fusion", "CorVel", "MCCP", "HealthSmart", "Provider Network of America", "UPMC", "Zelis Healthcare", "Three Rivers Provider Network", "USA Managed Care Organization"].every((name) =>
      insurancePage.includes(`>${name}</h4>`),
    ),
  );
  check(
    "…says who accepts each plan and labels discount programs",
    insurancePage.includes("Dr. Shah") && insurancePage.includes("Julie Denton, NP") && insurancePage.includes("Discount program") && insurancePage.includes("Workers' comp"),
  );
  // The plan list only (the booking flow elsewhere on the page names every bookable provider).
  const planList = insurancePage.slice(insurancePage.indexOf("Accepted plans"), insurancePage.indexOf("t see your insurance?"));
  const held = ["Kylee", "Tate", "Banner Health Network"];
  check(
    "…lists every row of the summary, including the ones ASPA still has to explain",
    ["Letter of Intent – AP", "Prime Health IME – EPO", "Personal Injury Network – AP", "SCAN Desert Health Plan", "HealthSmart ACCEL – IME", "HealthSmart HPO – AP", "Imperial – Wellpoint – IME", "Imperial Marketplace Plan – Discount", "Supplemental – AP"].every((text) => planList.includes(text)),
  );
  check(
    "…and leaves out Kylee and the plan nobody here takes (Banner Health Network)",
    planList.length > 10_000 && held.every((text) => !planList.includes(text)),
    `${planList.length} chars; ${held.filter((text) => planList.includes(text)).join(", ")}`,
  );

  const sitemap = (await call(null, "GET", "/sitemap.xml")).text;
  check("the sitemap lists /insurance and /self-pay, not /pricing", sitemap.includes("/insurance") && sitemap.includes("/self-pay") && !sitemap.includes("/pricing"));
}
