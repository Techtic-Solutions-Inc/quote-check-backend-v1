import { GeminiService } from "./gemini.service";
import {
  detectScopeDuplicateCharges,
  mergeDuplicateChargeFindings,
} from "../utils/quote-analysis-guards.util";

/**
 * Possible duplicate charge (Bruce's invoice): "RGLR Crane Service" is billed
 * on its own for $420 while the $14,650 package scope lists "Crane Service:
 * iComfort will subcontract … crane …". Flagged by code, not only by the AI.
 */
function buildService(): any {
  const config = {
    get: (key: string) => (key === "GEMINI_API_KEY" ? "test-key" : undefined),
  };
  return new GeminiService(config as any, {} as any, {} as any);
}

const PACKAGE_SCOPE = [
  "American Standard 2.5-Ton, Up to 15 SEER, 2-Stage Heat-Pump Package Unit: Qty & Equipment",
  "- (1) American Standard 5WCZ5030A1000A Gold 15 Packaged Heat-Pump System.",
  "- Scope of Work for Heat-Pump Package Unit Installation - Project Overview",
  "- Detailed Scope of Work",
  "- Crane Service: iComfort will subcontract a properly licensed and insured crane service company to remove the existing unit from the roof and set the new unit in place.",
  "- Removal of Old Equipment: iComfort will remove and haul away the existing equipment.",
  "- Electrical Disconnect: iComfort will provide and install a new 230-volt electrical disconnect.",
  "- Labor and Materials: iComfort will provide the necessary labor and miscellaneous materials.",
].join(" ");

const bruceInvoice = () => ({
  line_items: [
    {
      item_name: "RGLR Crane Service",
      description:
        "Regular 100 Crane Service: Licensed & Insured Crane Service Company",
      quantity: 1,
      unit_price: 420,
      total_price: 420,
    },
    {
      item_name: "MIS120015",
      description: "Miscellaneous Level 4: Miscellaneous Level 4",
      quantity: 1,
      unit_price: 1200,
      total_price: 1200,
    },
    {
      item_name: "5WCZ5030A1000A",
      description: PACKAGE_SCOPE,
      quantity: 1,
      unit_price: 14650,
      total_price: 14650,
    },
    {
      item_name: "5WCZ5030A1000A-826",
      description: "American Standard 5WCZ5030A1000A Gold Series 15",
      quantity: 1,
      unit_price: 0,
      total_price: 0,
    },
  ],
  labor_items: [],
  fees_and_taxes_items: [],
});

describe("detectScopeDuplicateCharges", () => {
  it("flags the crane service billed separately on Bruce's invoice", () => {
    const found = detectScopeDuplicateCharges(bruceInvoice());
    expect(found).toEqual([
      `'RGLR Crane Service' ($420.00) is billed separately, but the scope of '5WCZ5030A1000A' also lists "Crane Service" as part of its work.`,
    ]);
  });

  it("gives the same result on every run (no AI involved)", () => {
    const a = detectScopeDuplicateCharges(bruceInvoice());
    const b = detectScopeDuplicateCharges(bruceInvoice());
    expect(a).toEqual(b);
  });

  it("does not flag when the scope says the item is not included", () => {
    const data = bruceInvoice();
    data.line_items[2].description = data.line_items[2].description.replace(
      "Crane Service: iComfort will subcontract",
      "Crane Service: not included, billed separately. iComfort may subcontract",
    );
    expect(detectScopeDuplicateCharges(data)).toEqual([]);
  });

  it("does not flag when the scope does not list the billed item", () => {
    const data = bruceInvoice();
    data.line_items[2].description = "Heat-pump package unit, installed.";
    expect(detectScopeDuplicateCharges(data)).toEqual([]);
  });

  it("does not flag two packages that each list their own crane service", () => {
    const data = bruceInvoice();
    data.line_items[0] = {
      item_name: "Second package unit",
      description: PACKAGE_SCOPE,
      quantity: 1,
      unit_price: 9000,
      total_price: 9000,
    };
    expect(detectScopeDuplicateCharges(data)).toEqual([]);
  });

  it("ignores section titles and single-word labels", () => {
    const data = {
      line_items: [
        {
          item_name: "Electrical",
          description: "Electrical work",
          total_price: 300,
        },
        {
          item_name: "Project overview fee",
          description: "Admin",
          total_price: 100,
        },
        {
          item_name: "Main package",
          description:
            "Project Overview: full install. Electrical: new whip. Scope of Work: complete.",
          total_price: 9000,
        },
      ],
    };
    expect(detectScopeDuplicateCharges(data)).toEqual([]);
  });

  it("does not flag a larger row as a duplicate of a smaller package", () => {
    const data = bruceInvoice();
    data.line_items[0].total_price = 20000;
    data.line_items[0].unit_price = 20000;
    expect(detectScopeDuplicateCharges(data)).toEqual([]);
  });

  it("also checks fee rows billed separately", () => {
    const data: any = bruceInvoice();
    data.line_items.splice(0, 1);
    data.fees_and_taxes_items = [
      { item_name: "Crane service fee", fee_type: "Fee", amount: 420 },
    ];
    expect(detectScopeDuplicateCharges(data)).toHaveLength(1);
  });

  it("returns nothing for empty or missing data", () => {
    expect(detectScopeDuplicateCharges(null)).toEqual([]);
    expect(detectScopeDuplicateCharges({})).toEqual([]);
  });
});

describe("mergeDuplicateChargeFindings", () => {
  const detected = detectScopeDuplicateCharges(bruceInvoice());

  it("adds the code finding when the AI found nothing", () => {
    expect(mergeDuplicateChargeFindings([], detected)).toEqual(detected);
  });

  it("does not repeat a row the AI already flagged", () => {
    const ai = [
      "'RGLR Crane Service' ($420.00) is billed separately, but the scope of '5WCZ5030A1000A' says the crane service is included.",
    ];
    expect(mergeDuplicateChargeFindings(ai, detected)).toEqual(ai);
  });

  it("keeps other AI findings", () => {
    const ai = ["'Haul away' ($150.00) is billed separately, but …"];
    expect(mergeDuplicateChargeFindings(ai, detected)).toEqual([
      ...ai,
      ...detected,
    ]);
  });
});

describe("duplicate charge in the report", () => {
  it("is added by the extraction guardrails even when the AI returns none", () => {
    const data: any = {
      ...bruceInvoice(),
      transparency_issues: { possible_duplicate_charges: [] },
    };
    buildService().applyStructuredDataGuardrails(data);
    expect(data.transparency_issues.possible_duplicate_charges).toHaveLength(1);
    expect(data.transparency_issues.possible_duplicate_charges[0]).toMatch(
      /RGLR Crane Service/,
    );
  });

  it("leaves quotes without a duplicate unchanged", () => {
    const data: any = {
      ...bruceInvoice(),
      transparency_issues: { possible_duplicate_charges: [] },
    };
    data.line_items[2].description = "Heat-pump package unit, installed.";
    buildService().applyStructuredDataGuardrails(data);
    expect(data.transparency_issues.possible_duplicate_charges).toEqual([]);
  });

  it("shows as a key finding and a recommendation, without changing the score", () => {
    const service = buildService();
    const market = {
      line_item_market_pricing: [
        {
          item_index: 0,
          item_name: "RGLR Crane Service",
          pricing_basis: "per_unit",
          benchmarkable: true,
          benchmark_price_range: { min: 500, max: 850, average: 675 },
        },
        {
          item_index: 2,
          item_name: "5WCZ5030A1000A",
          pricing_basis: "installed_package",
          benchmarkable: true,
          benchmark_price_range: { min: 11000, max: 14000, average: 12500 },
        },
      ],
      labor_market_pricing: [],
    };
    const build = (withDuplicate: boolean) => {
      const data: any = {
        ...bruceInvoice(),
        transparency_issues: { possible_duplicate_charges: [] },
        quote_totals: { subtotal: 16270, grand_total: 16270 },
      };
      if (!withDuplicate) {
        data.line_items[2].description = "Heat-pump package unit, installed.";
      }
      service.applyStructuredDataGuardrails(data);
      return service.calculateFairness(data, market, 85, 1);
    };
    const flagged = build(true);
    const plain = build(false);
    const summary = flagged.analysis.report_summary;
    expect(summary.possible_duplicate_charges).toHaveLength(1);
    expect(flagged.analysis.key_findings ?? summary.key_findings ?? []).toEqual(
      expect.arrayContaining([
        expect.stringMatching(
          /^Possible duplicate charge: 'RGLR Crane Service'/,
        ),
      ]),
    );
    expect(typeof flagged.analysis.fairness_analysis.fairness_score).toBe(
      "number",
    );
    expect(flagged.analysis.fairness_analysis?.fairness_score).toBe(
      plain.analysis.fairness_analysis?.fairness_score,
    );
    expect(summary.savings_potential).toBe(
      plain.analysis.report_summary.savings_potential,
    );
  });
});
