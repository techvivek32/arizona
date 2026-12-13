"use client";

import { useMemo, useState, type ReactNode } from "react";
import Ico from "@/components/site/Ico";
import {
  insuranceOfficeNames,
  insuranceProviderNames,
  kindLabels,
  type InsuranceGroup,
  type InsurancePayer,
  type InsurancePlan,
  type InsuranceProvider,
  type PlanKind,
} from "@/lib/insurance";

/** Coverage filters, each a set of plan kinds. */
const KINDS: { key: string; label: string; kinds?: PlanKind[] }[] = [
  { key: "all", label: "All" },
  { key: "ahcccs", label: "AHCCCS", kinds: ["ahcccs"] },
  { key: "medicare", label: "Medicare", kinds: ["medicare"] },
  { key: "commercial", label: "Commercial", kinds: ["commercial", "epo"] },
  { key: "marketplace", label: "Marketplace", kinds: ["marketplace"] },
  { key: "ppo", label: "PPO networks", kinds: ["ppo"] },
  { key: "auto", label: "Auto", kinds: ["auto"] },
  { key: "wc", label: "Workers' comp", kinds: ["workers-comp"] },
  { key: "discount", label: "Discount", kinds: ["discount"] },
];

const PROVIDERS: { key: "any" | InsuranceProvider; label: string }[] = [
  { key: "any", label: "Any provider" },
  { key: "shah", label: insuranceProviderNames.shah },
  { key: "denton", label: insuranceProviderNames.denton },
];

/** The kind each section takes for granted; any other kind gets a tag. */
const GROUP_KIND: Record<InsuranceGroup, PlanKind> = {
  ahcccs: "ahcccs",
  medicare: "medicare",
  commercial: "commercial",
  network: "ppo",
};

const TAG_STYLE: Partial<Record<PlanKind, string>> = {
  auto: "bg-wine-soft text-wine",
  "workers-comp": "bg-wine-soft text-wine",
  discount: "border border-dashed border-wine/40 bg-white text-wine-deep",
};

/** "Galaxy Health" → GH, "MCCP" → MCCP, "Velocity" → V. */
function monogram(short: string) {
  const words = short.split(/\s+/);
  if (words.length > 1) return words.map((word) => word[0]).join("").slice(0, 3).toUpperCase();
  return short === short.toUpperCase() ? short : short[0].toUpperCase();
}

type Group = { key: InsuranceGroup; title: string; body: string };

/**
 * The Insurance page's plan list: AHCCCS first, then Medicare, commercial and
 * Marketplace plans, then networks. Search by plan, carrier or network; filter
 * by kind of coverage or by provider. Every plan stays in the page's HTML.
 * `children` follows the list ("Don't see your insurance?").
 */
export default function InsuranceExplorer({
  groups,
  payers,
  children,
}: {
  groups: Group[];
  payers: InsurancePayer[];
  children?: ReactNode;
}) {
  const [kind, setKind] = useState("all");
  const [provider, setProvider] = useState<"any" | InsuranceProvider>("any");
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();

  const kindOk = (key: string, plan: InsurancePlan) => {
    const kinds = KINDS.find((item) => item.key === key)?.kinds;
    return !kinds || kinds.includes(plan.kind);
  };
  const providerOk = (plan: InsurancePlan) => provider === "any" || plan.accepts.some((item) => item.provider === provider);
  const termOk = (payer: InsurancePayer, plan: InsurancePlan) => {
    if (!term) return true;
    const group = groups.find((item) => item.key === payer.group)?.title ?? "";
    return [payer.name, ...(payer.aka ?? []), plan.name, ...(plan.aka ?? []), kindLabels[plan.kind], group].some((text) =>
      text.toLowerCase().includes(term),
    );
  };
  const visible = (payer: InsurancePayer, plan: InsurancePlan) => kindOk(kind, plan) && providerOk(plan) && termOk(payer, plan);

  const counts = useMemo(
    () =>
      Object.fromEntries(
        KINDS.map((item) => [
          item.key,
          payers.reduce(
            (sum, payer) =>
              sum + payer.plans.filter((plan) => (!item.kinds || item.kinds.includes(plan.kind)) && (provider === "any" || plan.accepts.some((a) => a.provider === provider))).length,
            0,
          ),
        ]),
      ) as Record<string, number>,
    [payers, provider],
  );

  const shownPlans = payers.reduce((sum, payer) => sum + payer.plans.filter((plan) => visible(payer, plan)).length, 0);

  const chip = (active: boolean) =>
    `focus-ring inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[0.92rem] font-medium transition duration-300 ${
      active
        ? "border-plum bg-plum text-white shadow-[0_10px_24px_-14px_rgba(36,28,32,0.9)]"
        : "border-mist bg-white text-plum-soft hover:border-plum/30 hover:text-plum"
    }`;

  return (
    <div>
      {/* Search and filters */}
      <div className="reveal rounded-[24px] border border-mist bg-white/80 p-3 shadow-[0_24px_60px_-40px_rgba(36,28,32,0.45)] backdrop-blur">
        <div className="flex flex-col gap-4 min-[900px]:flex-row min-[900px]:items-center">
          <label className="relative block min-[900px]:w-[300px] min-[900px]:shrink-0">
            <span className="sr-only">Search plans, carriers and networks</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-stone"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your insurance"
              className="focus-ring h-12 w-full rounded-full border border-mist bg-ivory pl-11 pr-4 text-[1rem] text-plum placeholder:text-stone"
            />
          </label>
          <div role="group" aria-label="Filter by coverage" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 min-[900px]:flex-wrap">
            {KINDS.map((item) => {
              const active = kind === item.key;
              return (
                <button key={item.key} type="button" aria-pressed={active} onClick={() => setKind(item.key)} className={chip(active)}>
                  {item.label}
                  <span
                    className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[0.72rem] font-semibold ${
                      active ? "bg-white/15 text-white" : "bg-shell text-stone"
                    }`}
                  >
                    {counts[item.key]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-3 flex flex-col gap-2 border-t border-dashed border-mist pt-3 min-[900px]:flex-row min-[900px]:items-center">
          <span className="px-1 text-[0.78rem] font-semibold uppercase tracking-[0.18em] text-stone min-[900px]:w-[300px] min-[900px]:shrink-0">
            Seeing a provider?
          </span>
          <div role="group" aria-label="Filter by provider" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5">
            {PROVIDERS.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={provider === item.key}
                onClick={() => setProvider(item.key)}
                className={chip(provider === item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="reveal mt-4 flex items-start gap-2 px-1 text-[0.9rem] leading-relaxed text-plum-soft">
        <Ico name="pin" className="mt-[0.2rem] h-4 w-4 shrink-0 text-wine" />
        <span>
          We show an office (Maryvale or Arrowhead) where the plan&apos;s own directory lists that provider there. No office
          shown? Call us and we&apos;ll confirm before your visit.
        </span>
      </p>

      <p aria-live="polite" className="sr-only">
        {shownPlans} {shownPlans === 1 ? "plan" : "plans"} shown
      </p>

      {groups.map((group) => {
        const groupPayers = payers.filter((payer) => payer.group === group.key);
        const groupShown = groupPayers.some((payer) => payer.plans.some((plan) => visible(payer, plan)));
        return (
          <section key={group.key} aria-labelledby={`ins-${group.key}`} hidden={!groupShown} className="mt-10">
            <div className="mb-5 flex flex-col gap-1.5 border-b border-mist pb-4 min-[860px]:flex-row min-[860px]:items-end min-[860px]:justify-between min-[860px]:gap-8">
              <h3 id={`ins-${group.key}`} className="font-display text-[clamp(1.6rem,2.6vw,2.1rem)] leading-tight text-plum">
                {group.title}
              </h3>
              <p className="max-w-[52ch] text-[0.95rem] leading-relaxed text-plum-soft min-[860px]:text-right">{group.body}</p>
            </div>

            <ul className="grid gap-5 min-[680px]:grid-cols-2 min-[1080px]:grid-cols-3">
              {groupPayers.map((payer) => {
                const plans = payer.plans.filter((plan) => visible(payer, plan));
                const mark = monogram(payer.short);
                return (
                  <li
                    key={payer.name}
                    hidden={plans.length === 0}
                    className="group relative overflow-hidden rounded-[26px] border border-mist bg-white p-[clamp(1.35rem,2.4vw,1.75rem)] transition duration-500 ease-[cubic-bezier(.22,1,.36,1)] hover:-translate-y-1 hover:border-wine/20 hover:shadow-[0_30px_60px_-36px_rgba(92,30,45,0.45)]"
                  >
                    {/* Hairline accent that draws in on hover */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-[3px] origin-left scale-x-0 bg-gradient-to-r from-wine via-[#b65a6d] to-sage transition-transform duration-500 group-hover:scale-x-100"
                    />
                    <div className="flex items-start gap-4">
                      <span
                        aria-hidden="true"
                        className={`grid h-[3.4rem] w-[3.4rem] shrink-0 place-items-center rounded-full bg-gradient-to-br from-wine to-wine-deep font-display tracking-[0.04em] text-white ring-[5px] ring-wine-soft transition duration-500 group-hover:ring-[#ecd3d8] ${
                          mark.length > 4 ? "text-[0.62rem]" : mark.length > 3 ? "text-[0.78rem]" : mark.length > 2 ? "text-[0.98rem]" : "text-[1.15rem]"
                        }`}
                      >
                        {mark}
                      </span>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <h4 className="font-display text-[1.4rem] leading-[1.15] text-plum [overflow-wrap:anywhere]">{payer.name}</h4>
                        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[0.72rem] font-semibold uppercase tracking-[0.18em] text-stone">
                          {payer.plans.length} {payer.plans.length === 1 ? "plan" : "plans"}
                          <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 normal-case tracking-normal text-sage-ink">
                            <Ico name="check" className="h-3 w-3" />
                            Accepted
                          </span>
                        </p>
                      </div>
                    </div>

                    <ul aria-label={`${payer.name} plans`} className="mt-5 space-y-4 border-t border-dashed border-mist pt-5">
                      {payer.plans.map((plan) => {
                        const tag = plan.kind !== GROUP_KIND[payer.group];
                        return (
                          <li key={plan.name} hidden={!plans.includes(plan)}>
                            <div className="flex items-start gap-2.5 text-[0.97rem] leading-snug text-plum">
                              <span aria-hidden="true" className="mt-[0.2rem] grid h-4 w-4 shrink-0 place-items-center rounded-full bg-shell text-wine">
                                <Ico name="check" className="h-2.5 w-2.5" />
                              </span>
                              <span className="min-w-0 flex-1 font-medium">
                                {plan.name}
                                {tag && (
                                  <span
                                    className={`ml-2 inline-block translate-y-[-1px] whitespace-nowrap rounded-full px-2 py-0.5 align-middle text-[0.68rem] font-semibold uppercase tracking-[0.08em] ${
                                      TAG_STYLE[plan.kind] ?? "bg-sage-soft text-sage-ink"
                                    }`}
                                  >
                                    {kindLabels[plan.kind]}
                                  </span>
                                )}
                              </span>
                            </div>
                            <ul aria-label={`Who accepts ${plan.name}`} className="mt-2 flex flex-wrap gap-1.5 pl-[1.6rem]">
                              {plan.accepts.map((item) => (
                                <li
                                  key={item.provider}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[0.8rem] leading-none ${
                                    provider === item.provider ? "border-wine/40 bg-wine-soft text-wine-deep" : "border-mist bg-ivory text-plum-soft"
                                  }`}
                                >
                                  <span className="font-medium text-plum">{insuranceProviderNames[item.provider]}</span>
                                  {item.offices && (
                                    <span>
                                      {" "}
                                      · {item.offices.map((office) => insuranceOfficeNames[office]).join(" & ")}
                                    </span>
                                  )}
                                  {item.note && <span className="text-stone"> ({item.note})</span>}
                                </li>
                              ))}
                            </ul>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {shownPlans === 0 && (
        <div className="mt-8 rounded-[26px] border border-dashed border-mist bg-white px-6 py-12 text-center">
          <p className="font-display text-[1.5rem] text-plum">No match in this list</p>
          <p className="mx-auto mt-2 max-w-[44ch] text-plum-soft">
            Call us — we&apos;ll check your plan before your visit.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setKind("all");
              setProvider("any");
            }}
            className="focus-ring mt-5 rounded-full border border-plum/20 px-5 py-2.5 text-[0.95rem] font-medium text-plum transition hover:bg-plum hover:text-white"
          >
            Show all plans
          </button>
        </div>
      )}

      {children && <div className="mt-10">{children}</div>}
    </div>
  );
}
