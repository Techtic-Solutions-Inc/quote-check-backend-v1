import { GeminiService } from "./gemini.service";

/**
 * Savings / overpayment must compare the price AFTER the quote discount
 * (what the customer pays) with the market value.
 */
function buildService(): any {
  const config = {
    get: (key: string) => (key === "GEMINI_API_KEY" ? "test-key" : undefined),
  };
  return new GeminiService(config as any, {} as any, {} as any);
}

const line = (name: string, price: number) => ({
  item_name: name,
  description: null,
  unit: "ea",
  quantity: 1,
  unit_price: price,
  total_price: price,
  classification_tag: "Equipment",
});

const market = (
  index: number,
  name: string,
  min: number,
  max: number,
  benchmarkable = true,
) => ({
  item_index: index,
  item_name: name,
  pricing_basis: "per_unit",
  benchmarkable,
  unable_reason: benchmarkable ? null : "No comparable product",
  benchmark_price_range: benchmarkable
    ? { min, max, average: (min + max) / 2 }
    : null,
});

function run(lineItems: any[], marketRows: any[], discount: any) {
  const subtotal = lineItems.reduce((s, i) => s + i.total_price, 0);
  return buildService().calculateFairness(
    {
      line_items: lineItems,
      labor_items: [],
      quote_totals: {
        subtotal,
        discount,
        grand_total: subtotal - (Math.abs(Number(discount)) || 0),
      },
    },
    { line_item_market_pricing: marketRows, labor_market_pricing: [] },
    86,
    1,
  ).analysis;
}

describe("GeminiService savings after quote discount", () => {
  // HVAC invoice: $17,900 + $4,650 = $22,550, discount $3,348.85, paid $19,201.15.
  const hvacLines = [
    line("Packaged gas system", 17900),
    line("Split to packaged conversion", 4650),
  ];
  const hvacMarket = [
    market(0, "Packaged gas system", 8500, 12500), // avg 10,500
    market(1, "Split to packaged conversion", 2800, 4500), // avg 3,650
  ];

  it("uses the discounted price for the overpayment", () => {
    const a = run(hvacLines, hvacMarket, 3348.85);
    const s = a.report_summary;
    expect(s.estimated_market_value).toBe(14150);
    expect(s.compared_vendor_total).toBe(22550);
    expect(s.compared_discount).toBe(3348.85);
    expect(s.compared_vendor_total_after_discount).toBe(19201.15);
    expect(s.savings_potential).toBe(5051.15); // not 8,400
    expect(a.fairness_analysis.savings_potential).toBe(5051.15);
  });

  it("raises the fairness score to match the lower price", () => {
    const withDiscount = run(hvacLines, hvacMarket, 3348.85);
    const withoutDiscount = run(hvacLines, hvacMarket, 0);
    expect(withoutDiscount.fairness_analysis.fairness_score).toBe(59.5);
    expect(withDiscount.fairness_analysis.fairness_score).toBe(67.4);
  });

  it("reads a negative discount the same way", () => {
    const s = run(hvacLines, hvacMarket, -3348.85).report_summary;
    expect(s.savings_potential).toBe(5051.15);
  });

  it("leaves quotes without a discount unchanged", () => {
    for (const discount of [0, null, undefined, "", "abc"]) {
      const s = run(hvacLines, hvacMarket, discount).report_summary;
      expect(s.compared_discount).toBe(0);
      expect(s.savings_potential).toBe(8400);
    }
  });

  it("applies only the compared rows' share when some rows are not compared", () => {
    // $3,000 compared + $1,000 not benchmarked; $400 discount → 3000/4000 × 400 = $300.
    const s = run(
      [line("Furnace", 3000), line("Custom part", 1000)],
      [market(0, "Furnace", 2000, 3000), market(1, "Custom part", 0, 0, false)],
      400,
    ).report_summary;
    expect(s.compared_discount).toBe(300);
    expect(s.compared_vendor_total_after_discount).toBe(2700);
    expect(s.savings_potential).toBe(200); // 2,700 − 2,500
  });

  it("ignores a discount that is not smaller than the priced rows", () => {
    const s = run(hvacLines, hvacMarket, 22550).report_summary;
    expect(s.compared_discount).toBe(0);
    expect(s.savings_potential).toBe(8400);
  });
});
