/**
 * PERMANENT REGRESSION SUITE — quote analysis engine.
 *
 * Runs the real pipeline (extraction post-processing → market merge →
 * fairness → summary) on fixed scenarios with the AI calls mocked, so report
 * logic is verified deterministically before every deployment:
 *
 *   npm test   (or: npx jest test/regression)
 *
 * The "ordinary quotes" block pins results captured from the engine BEFORE
 * the Nov 2026 guardrail changes: those reports must not change.
 * To add a case: add extraction + market JSON to ./fixtures and a describe()
 * block with expected results. A failing case must block the release.
 */
import { byName, clone, runPipeline } from "./harness";
import {
  APPLIANCE_REPAIR,
  GC_PROPOSAL_WITH_ALLOWANCE,
  INVOICE_WITH_DISCOUNT_ROWS,
  ITEMIZED_PLUMBING,
  LABOR_ONLY_MATERIALS_NOT_INCLUDED,
  LUMP_SUM_LABOR,
  NON_CONTRACTOR_DOCUMENT,
  PACKAGE_WITH_ZERO_LABOR,
  PAINTING_PER_GALLON,
} from "./fixtures/scenarios.fixture";
import {
  LOCAL_SHAPE_EXTRACTION,
  MARKET_INSTALLED_PACKAGE,
  MARKET_PROD_SHAPE,
  PROD_SHAPE_EXTRACTION,
} from "./fixtures/invoice-bundled-install.fixture";

const verdicts = (items: any[] | undefined) =>
  (items || []).map((i) => [i.item_name, i.verdict]);
const summaryOf = (r: any) => r.analysis.report_summary as any;

// ---------------------------------------------------------------------------
// 1. Ordinary quotes: results must equal the pre-change engine (baseline).
// ---------------------------------------------------------------------------
describe("Ordinary quotes are unchanged (baseline from the previous engine)", () => {
  const cases = [
    {
      name: "itemized plumbing (branded parts + hourly labor + tax)",
      scenario: ITEMIZED_PLUMBING,
      category: "PLUMBING",
      score: 100,
      emv: 1285,
      savings: -125,
      analyzed: 5,
      lines: [
        ["Bathroom Sink Faucet", "Market Price"],
        ["Shower Valve Kit", "Market Price"],
        ["PVC Drain Pipes (10ft)", "Market Price"],
        ["P-Trap Assembly", "Market Price"],
      ],
      labor: [["Plumbing Labor", "Market Price"]],
    },
    {
      name: "appliance repair services (qty 1, brand + model) + tax",
      scenario: APPLIANCE_REPAIR,
      category: "APPLIANCE_REPAIR",
      score: 67.9,
      emv: 1375,
      savings: 575,
      analyzed: 3,
      lines: [
        ["Refrigerator Cooling System Repair", "Above Market"],
        ["Washing Machine Drum Replacement", "Market Price"],
        ["Dishwasher Motor Repair", "Above Market"],
      ],
      labor: [],
    },
    {
      name: "painting materials priced per gallon",
      scenario: PAINTING_PER_GALLON,
      category: "PAINTING",
      score: 98.9,
      emv: 1937.5,
      savings: -221.5,
      analyzed: 3,
      lines: [
        ["Interior Wall Paint - Premium Matte", "Market Price"],
        ["Primer - Interior Sealer", "Market Price"],
        ["Exterior Trim Gloss", "Market Price"],
      ],
      labor: [],
    },
    {
      name: "per-unit parts + hourly labor + lump-sum labor",
      scenario: LUMP_SUM_LABOR,
      category: "PLUMBING",
      score: 94.2,
      emv: 959.5,
      savings: 31.5,
      analyzed: 4,
      lines: [
        ["1/2in PEX Pipe", "Market Price"],
        ["Shutoff Valve", "Market Price"],
      ],
      labor: [
        ["Labor - repipe", "Market Price"],
        ["Labor - fixture reconnection", "Market Price"],
      ],
    },
  ];

  for (const c of cases) {
    it(c.name, async () => {
      const r = await runPipeline(c.scenario, c.category);
      const s = summaryOf(r);
      expect(r.analysis.fairness_analysis!.fairness_score).toBe(c.score);
      expect(s.estimated_market_value).toBe(c.emv);
      expect(s.savings_potential).toBe(c.savings);
      expect(s.total_items_analyzed).toBe(c.analyzed);
      expect(verdicts(r.structured_data.line_items)).toEqual(c.lines);
      expect(verdicts(r.structured_data.labor_items)).toEqual(c.labor);
      expect(s.requires_admin_review).toBe(false);
      expect(s.included_items_count).toBe(0);
      expect(s.unable_to_benchmark_items_count).toBe(0);
      expect(r.structured_data.vendor_info!.service_category).toBe(c.category);
      // Legacy totals keep their meaning.
      const t: any = r.structured_data.quote_totals;
      expect(t.material + t.labor).toBe(t.subtotal);
      expect(t.bundled_installed).toBe(0);
    });
  }

  it("quote documents keep quote-style recommendations", async () => {
    const s = summaryOf(await runPipeline(ITEMIZED_PLUMBING, "PLUMBING"));
    expect(s.document_type).toBe("quote");
    expect(s.recommendations.join(" ")).toMatch(/Above Market or Below Market/);
    expect(s.recommendations.join(" ")).not.toMatch(/Higher Price|Lower Price/);
  });

  it("surfaces document warranty terms in notes", async () => {
    const r = await runPipeline(ITEMIZED_PLUMBING, "PLUMBING");
    expect(r.structured_data.notes_and_conditions!.notes).toContain(
      "Warranty: Parts 1 year, Labor 1 year",
    );
  });
});

// ---------------------------------------------------------------------------
// 2. Lump-sum labor (no hours, no rate): job total, never "1 hour".
// ---------------------------------------------------------------------------
describe("Lump-sum labor", () => {
  it("is compared as a job total using the job range", async () => {
    const r = await runPipeline(LUMP_SUM_LABOR, "PLUMBING");
    const lump = byName(r.structured_data.labor_items, "Labor - fixture reconnection");
    expect(lump.pricing_basis).toBe("job_total");
    expect(lump.benchmark_price_per_hour).toEqual({ min: 200, max: 400, average: 300 });
    expect(byName(r.structured_data.labor_items, "Labor - repipe").pricing_basis).toBe("per_hour");
    expect(summaryOf(r).key_findings.join(" ")).toMatch(/Labor hours were not stated for 1/);
  });

  it("is Unable to Benchmark when only an hourly range is available", async () => {
    const scenario = clone(LUMP_SUM_LABOR);
    scenario.market.labor_market_pricing[1] = {
      item_name: "Labor - fixture reconnection",
      benchmark_price_per_hour: { min: 95, max: 160, average: 127.5 },
    } as any;
    const r = await runPipeline(scenario, "PLUMBING");
    const lump = byName(r.structured_data.labor_items, "Labor - fixture reconnection");
    expect(lump.verdict).toBe("Unable to Benchmark");
    expect(lump.benchmark_price_per_hour).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 3. General-contractor proposal: allowance + exclusions + % fees + discount.
// ---------------------------------------------------------------------------
describe("Proposal with an allowance", () => {
  let r: any;
  beforeAll(async () => {
    r = await runPipeline(GC_PROPOSAL_WITH_ALLOWANCE, "GENERAL_CONTRACTOR");
  });

  it("does not benchmark the allowance and keeps it out of savings", () => {
    const allowance = byName(r.structured_data.line_items, "Exterior Windows and Doors (Allowance)");
    expect(allowance.pricing_basis).toBe("allowance");
    expect(allowance.verdict).toBe("Unable to Benchmark");
    expect(allowance.benchmark_price_range).toBeNull();
    const s = summaryOf(r);
    expect(s.compared_vendor_total).toBe(5000);
    expect(s.compared_market_total).toBe(2750 + 2500);
    // The $2,000 discount is applied to the compared rows' share of the priced
    // rows: 2000 × 5000 / (5000 + 37000) = 238.10.
    expect(s.compared_discount).toBe(238.1);
    expect(s.compared_vendor_total_after_discount).toBe(4761.9);
    expect(s.savings_potential).toBe(Number((4761.9 - 5250).toFixed(2)));
    expect(s.estimated_market_value).toBe(2750 + 2500 + 37000);
  });

  it("is not flagged for admin review (only a priced verdict on a $0 item flags)", () => {
    const s = summaryOf(r);
    expect(s.requires_admin_review).toBe(false);
    expect(s.quality_flags).toEqual([]);
  });

  it("lists cost-adding exclusions (generic rules) but not catch-alls", () => {
    const costAdding: string[] = r.structured_data.terms_and_conditions.cost_adding_exclusions;
    expect(costAdding).toEqual(
      expect.arrayContaining([
        "Cost of permits and bonds.",
        "Hazardous material removal such as asbestos and lead.",
      ]),
    );
    expect(costAdding).not.toContain(
      "Any/all work not indicated on the project plans provided for proposal.",
    );
    expect(summaryOf(r).key_findings.join(" ")).toMatch(/may cost extra/);
  });

  it("keeps totals, fees and discount unchanged", () => {
    const t = r.structured_data.quote_totals;
    expect([t.subtotal, t.taxes_fees, t.discount, t.grand_total]).toEqual([42000, 4200, 2000, 44200]);
    expect(summaryOf(r).document_type).toBe("proposal");
  });
});

// ---------------------------------------------------------------------------
// 4. Completed invoice with a bundled install ($0 record row, undefined row,
//    duplicate charge) — both extraction shapes the AI produced.
// ---------------------------------------------------------------------------
describe("Completed invoice with a bundled equipment + installation row", () => {
  describe("production extraction shape + stale market answer", () => {
    let r: any;
    beforeAll(async () => {
      r = await runPipeline({ extraction: PROD_SHAPE_EXTRACTION, market: MARKET_PROD_SHAPE }, "HVAC");
    });

    it("never turns the bundled row into 1 hour of labor", () => {
      expect(r.structured_data.labor_items).toHaveLength(0);
      const pkg = byName(r.structured_data.line_items, "PKG-25");
      expect(pkg.pricing_basis).toBe("installed_package");
      expect(pkg.quantity).toBe(1);
      expect(pkg.unit).toBe("lot");
      expect(pkg.total_price).toBe(14650);
    });

    it("does not invent a range when no installed-price benchmark exists", () => {
      const pkg = byName(r.structured_data.line_items, "PKG-25");
      expect(pkg.verdict).toBe("Unable to Benchmark");
      expect(pkg.benchmark_price_range).toBeNull();
      // Flagged only because the document has a $0.00 row (Priced Verdict Check).
      expect(summaryOf(r).quality_flags).toEqual([
        '$0.00 item "PKG-25-REC" — verdict: Informational.',
      ]);
    });

    it("marks the $0.00 record Informational and the undefined row Unable to Benchmark", () => {
      const zero = byName(r.structured_data.line_items, "PKG-25-REC");
      expect(zero.verdict).toBe("Informational");
      expect(zero.benchmark_price_range).toBeNull();
      expect(byName(r.structured_data.line_items, "MSC-0004").verdict).toBe("Unable to Benchmark");
      const s = summaryOf(r);
      expect(s.included_items_count).toBe(1);
      expect(s.unable_to_benchmark_items_count).toBe(2);
      expect(s.total_items_analyzed).toBe(1);
    });
  });

  describe("installed-package market answer (new prompt)", () => {
    const expectCorrectReport = (r: any) => {
      const items = r.structured_data.line_items;
      expect(byName(items, "PKG-25").pricing_basis).toBe("installed_package");
      expect(byName(items, "PKG-25").verdict).toBe("Market Price");
      expect(byName(items, "PKG-25-REC").verdict).toBe("Informational");
      expect(byName(items, "MSC-0004").verdict).toBe("Unable to Benchmark");
      expect(byName(items, "Crane Service").verdict).toBe("Below Market");
      const s = summaryOf(r);
      expect(s.compared_vendor_total).toBe(420 + 14650);
      expect(s.compared_market_total).toBe(675 + 15500);
      expect(s.estimated_market_value).toBe(675 + 15500 + 1200);
      expect(s.savings_potential).toBe(420 + 14650 - (675 + 15500));
      expect(s.total_items_analyzed).toBe(2);
      // The $0.00 record row triggers the Priced Verdict Check.
      expect(s.requires_admin_review).toBe(true);
      expect(r.analysis.fairness_analysis.fairness_score).toBeGreaterThanOrEqual(70);
    };

    it("local extraction shape", async () => {
      expectCorrectReport(
        await runPipeline({ extraction: LOCAL_SHAPE_EXTRACTION, market: MARKET_INSTALLED_PACKAGE }, "HVAC"),
      );
    });

    it("production extraction shape gives the same report", async () => {
      expectCorrectReport(
        await runPipeline({ extraction: PROD_SHAPE_EXTRACTION, market: MARKET_INSTALLED_PACKAGE }, "HVAC"),
      );
    });
  });

  describe("invoice handling and captured details", () => {
    let r: any;
    beforeAll(async () => {
      r = await runPipeline({ extraction: LOCAL_SHAPE_EXTRACTION, market: MARKET_INSTALLED_PACKAGE }, "HVAC");
    });

    it("treats the document as an invoice (no negotiation advice)", () => {
      const s = summaryOf(r);
      expect(s.document_type).toBe("invoice");
      expect(s.key_findings[0]).toMatch(/invoice/i);
      const recs = s.recommendations.join(" ");
      expect(recs).not.toMatch(/negotiat|discussing pricing/i);
      expect(recs).not.toMatch(/Higher Price|Lower Price/);
    });

    it("normalizes the service category away from the company tagline", () => {
      expect(r.structured_data.vendor_info.service_category).toBe("HVAC");
    });

    it("surfaces warranties, license, duplicates and cost-adding exclusions", () => {
      const notes = r.structured_data.notes_and_conditions.notes.join(" | ");
      expect(notes).toMatch(/10-Year Compressor Warranty/);
      expect(notes).toMatch(/2-Year Workmanship Guarantee/);
      const findings = summaryOf(r).key_findings.join(" | ");
      expect(findings).toMatch(/LIC# 0000000/);
      expect(findings).toMatch(/Possible duplicate charge/);
      expect(findings).toMatch(/Building\/Safety Permits/);
      const costAdding: string[] = r.structured_data.terms_and_conditions.cost_adding_exclusions;
      expect(costAdding.some((x) => /^Any other items/.test(x))).toBe(false);
      // The duplicate-charge list is no longer dropped by the missing-fields check.
      expect(r.structured_data.transparency_issues.possible_duplicate_charges).toHaveLength(1);
    });

    it("keeps every customer name as printed", () => {
      expect(r.structured_data.customer_info.customer_name).toBe("Customer A and Customer B");
    });

    it("reports bundled pricing separately while keeping the legacy material total", () => {
      const t = r.structured_data.quote_totals;
      expect([t.subtotal, t.material, t.labor]).toEqual([16270, 16270, 0]);
      expect(t.bundled_installed).toBe(14650);
      expect(t.material_excluding_bundled).toBe(1620);
      expect(t.has_bundled_pricing).toBe(true);
    });

    it("records the audit trail", () => {
      expect(r.analysis.analysis_meta.market_prompt_version).toBe("v6-package-whole-row");
      expect(r.analysis.analysis_meta.market_pricing.line_item_market_pricing).toHaveLength(4);
      expect(typeof r.ai_raw_responses.extraction_json).toBe("string");
    });
  });

  it("sends the pricing basis and item_index to the market model", async () => {
    const r = await runPipeline(
      { extraction: PROD_SHAPE_EXTRACTION, market: MARKET_INSTALLED_PACKAGE },
      "HVAC",
    );
    const marketPrompt: string = r.generateContent.mock.calls
      .map((c: any[]) => c[0].contents)
      .find((c: any) => typeof c === "string");
    expect(marketPrompt).toMatch(/"pricing_basis": "installed_package"/);
    expect(marketPrompt).toMatch(/"pricing_basis": "included"/);
    expect(marketPrompt).toMatch(/"item_index": 0/);
    // Vendor prices are still withheld from benchmark generation.
    expect(marketPrompt).not.toMatch(/14650/);
  });
});

// ---------------------------------------------------------------------------
// 4b. $0.00 labor row inside an installed package (labor is Informational).
// ---------------------------------------------------------------------------
describe("Labor row printed at $0.00 (cost inside another row)", () => {
  let r: any;
  beforeAll(async () => {
    r = await runPipeline(PACKAGE_WITH_ZERO_LABOR, "ROOFING");
  });

  it("is Informational, with no market range, even when the AI priced it", () => {
    const labor = byName(r.structured_data.labor_items, "Labor");
    expect(labor.pricing_basis).toBe("included");
    expect(labor.analysis_status).toBe("included");
    expect(labor.verdict).toBe("Informational");
    expect(labor.benchmark_price_per_hour).toBeNull();
    expect(labor.analysis_note).toMatch(/included in another line/);
  });

  it("stays a labor row (not promoted to a line item)", () => {
    expect(r.structured_data.labor_items).toHaveLength(1);
    expect(r.structured_data.line_items).toHaveLength(3);
  });

  it("adds nothing to market value and is not a missing price", () => {
    const s = summaryOf(r);
    expect(s.estimated_market_value).toBe(16000);
    expect(s.has_missing_unit_prices).toBe(false);
    expect(s.savings_potential).toBe(9000 - 16000);
    expect(s.included_items_count).toBe(3);
    expect(s.total_items_analyzed).toBe(1);
    expect(s.key_findings.join(" ")).toMatch(/3 item\(s\) are listed at \$0\.00.*Labor/);
    expect(s.key_findings.join(" ")).not.toMatch(/Labor hours were not stated/);
    expect(s.key_findings.join(" ")).not.toMatch(/missing unit prices/);
  });

  it("is still listed by the Priced Verdict Check", () => {
    expect(summaryOf(r).quality_flags).toContain('$0.00 item "Labor" — verdict: Informational.');
  });

  it("asks the market model to skip it (pricing_basis included)", async () => {
    const { generateContent } = await runPipeline(PACKAGE_WITH_ZERO_LABOR, "ROOFING");
    const marketPrompt = generateContent.mock.calls
      .map((c: any[]) => c[0].contents)
      .find((c: any) => typeof c === "string") as string;
    expect(marketPrompt).toMatch(/"item_name": "Labor",[\s\S]*?"pricing_basis": "included"/);
  });
});

// ---------------------------------------------------------------------------
// 4c. Discount rows printed as negative items go to the Discount total.
// ---------------------------------------------------------------------------
describe("Discount rows printed in the items table", () => {
  let r: any;
  beforeAll(async () => {
    r = await runPipeline(INVOICE_WITH_DISCOUNT_ROWS, "HVAC");
  });

  it("are not line items (never benchmarked)", () => {
    const names = r.structured_data.line_items.map((i: any) => i.item_name);
    expect(names).toEqual(["Packaged gas system", "Included scope", "Conversion to packaged system"]);
    expect(r.structured_data.line_items.some((i: any) => i.verdict === "Unable to Benchmark")).toBe(false);
  });

  it("fill the Discount box and the totals match the printed total", () => {
    const t = r.structured_data.quote_totals;
    expect(t.material).toBe(22550);
    expect(t.subtotal).toBe(22550);
    expect(t.discount).toBe(3348.85);
    expect(t.grand_total).toBe(19201.15);
    expect(t.has_grand_total_mismatch).toBeFalsy();
    expect(t.discount_items.map((d: any) => d.amount)).toEqual([2755, 593.85]);
  });

  it("are not sent to the market model", async () => {
    const { generateContent } = await runPipeline(INVOICE_WITH_DISCOUNT_ROWS, "HVAC");
    const marketPrompt = generateContent.mock.calls
      .map((c: any[]) => c[0].contents)
      .find((c: any) => typeof c === "string") as string;
    expect(marketPrompt).not.toMatch(/DISCOUNT/);
  });

  it("compares only the priced rows (savings uses benchmarked rows)", () => {
    const s = summaryOf(r);
    expect(s.total_items_analyzed).toBe(2);
    expect(s.estimated_market_value).toBe(17000 + 4750);
  });

  it("compares the price after discount (what the customer paid) with the market", () => {
    const s = summaryOf(r);
    expect(s.compared_vendor_total).toBe(22550);
    expect(s.compared_discount).toBe(3348.85);
    expect(s.compared_vendor_total_after_discount).toBe(19201.15);
    // 19,201.15 − 21,750 (not 22,550 − 21,750)
    expect(s.savings_potential).toBe(-2548.85);
  });
});

// ---------------------------------------------------------------------------
// 4d. "Not included" rows are exclusions, not line items.
// ---------------------------------------------------------------------------
describe("Row that only says 'Not Included' (no price)", () => {
  let r: any;
  beforeAll(async () => {
    r = await runPipeline(LABOR_ONLY_MATERIALS_NOT_INCLUDED, "GENERAL_CONTRACTOR");
  });

  it("is not a line item (the report shows no line items)", () => {
    expect(r.structured_data.line_items).toEqual([]);
  });

  it("is listed under exclusions/notes and as a cost-adding exclusion", () => {
    expect(r.structured_data.terms_and_conditions.exclusions).toContain("Materials: Not Included");
    expect(r.structured_data.notes_and_conditions.notes).toContain("Materials: Not Included");
    expect(r.structured_data.terms_and_conditions.cost_adding_exclusions).toContain("Materials: Not Included");
  });

  it("does not trigger the missing-price warning; labor is still compared", () => {
    const s = summaryOf(r);
    expect(s.has_missing_unit_prices).toBe(false);
    expect(s.key_findings.join(" ")).not.toMatch(/missing unit prices/);
    expect(byName(r.structured_data.labor_items, "Labor - Complete Scope of Work").verdict).toBe("Market Price");
    expect(r.structured_data.quote_totals.grand_total).toBe(5000);
  });
});

// ---------------------------------------------------------------------------
// 5. Priced Verdict Check (admin review), non-quote documents, malformed AI
//    output, duplicates. Rule (client requirement): any $0.00 item flags the
//    report for admin review; no other condition does.
// ---------------------------------------------------------------------------
describe("Priced Verdict Check and robustness", () => {
  it("flags a report that contains a $0.00 item, naming it with its verdict", async () => {
    const r = await runPipeline({ extraction: LOCAL_SHAPE_EXTRACTION, market: MARKET_INSTALLED_PACKAGE }, "HVAC");
    const s = summaryOf(r);
    expect(byName(r.structured_data.line_items, "PKG-25-REC").verdict).toBe("Informational");
    expect(s.requires_admin_review).toBe(true);
    expect(s.quality_flags).toEqual(['$0.00 item "PKG-25-REC" — verdict: Informational.']);
  });

  it("does not flag for other reasons (e.g. large savings) when there is no $0.00 item", async () => {
    const scenario = clone(PAINTING_PER_GALLON);
    scenario.market.line_item_market_pricing[0].benchmark_price_range = { min: 200, max: 300, average: 250 };
    const s = summaryOf(await runPipeline(scenario, "PAINTING"));
    expect(s.requires_admin_review).toBe(false);
    expect(s.quality_flags).toEqual([]);
  });

  it("does not treat a missing price as a $0.00 item", async () => {
    const scenario: any = clone(LUMP_SUM_LABOR);
    scenario.extraction.labor_items[1].labor_total = null;
    const s = summaryOf(await runPipeline(scenario, "PLUMBING"));
    expect(s.quality_flags).toEqual([]);
  });

  it("notes a document that is not a contractor quote (key finding, no flag)", async () => {
    const s = summaryOf(await runPipeline(NON_CONTRACTOR_DOCUMENT, "OTHER"));
    expect(s.document_type).toBe("other");
    expect(s.requires_admin_review).toBe(false);
    expect(s.key_findings[0]).toMatch(/does not appear to be a contractor quote/);
  });

  it("still produces a report from slightly malformed AI JSON (no crash)", async () => {
    const malformed = JSON.stringify(ITEMIZED_PLUMBING.extraction).replace(/}$/, ",}");
    const r = await runPipeline({ extraction: malformed, market: ITEMIZED_PLUMBING.market }, "PLUMBING");
    expect(r.structured_data.line_items).toHaveLength(4);
    expect(summaryOf(r).requires_admin_review).toBe(false);
  });

  it("uses item_index to give same-named rows their own benchmarks", async () => {
    const scenario: any = clone(LUMP_SUM_LABOR);
    scenario.extraction.line_items = [
      { ...scenario.extraction.line_items[1], unit_price: 18, total_price: 36 },
      { ...scenario.extraction.line_items[1], quantity: 1, unit_price: 90, total_price: 90 },
    ];
    scenario.extraction.labor_items = [];
    scenario.extraction.quote_totals = { subtotal: 126, discount: null, grand_total: 126 };
    scenario.market.labor_market_pricing = [];
    scenario.market.line_item_market_pricing = [
      { item_index: 1, item_name: "Shutoff Valve", benchmark_price_range: { min: 70, max: 110, average: 90 } },
      { item_index: 0, item_name: "Shutoff Valve", benchmark_price_range: { min: 12, max: 25, average: 18.5 } },
    ];
    const r = await runPipeline(scenario, "PLUMBING");
    const [first, second] = r.structured_data.line_items as any[];
    expect(first.benchmark_price_range.min).toBe(12);
    expect(second.benchmark_price_range.min).toBe(70);
  });
});
