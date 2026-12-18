import { GeminiService } from "./gemini.service";

/**
 * Labor-only quotes (no material line items) must show the real
 * Estimated Overpayment / Savings instead of a forced $0.
 */
function buildService(): any {
  const config = {
    get: (key: string) => (key === "GEMINI_API_KEY" ? "test-key" : undefined),
  };
  return new GeminiService(config as any, {} as any, {} as any);
}

const laborRow = (name: string, total: number) => ({
  item_name: name,
  description: name,
  labor_total: total,
  total_price: total,
  // How a lump-sum labor row looks after extraction: hours assumed as 1 and
  // the rate derived from the printed total.
  labor_hours: 1,
  labor_hours_assumed_from_missing: true,
  hourly_rate: total,
  hourly_rate_assumed_from_total: true,
});

const marketRow = (index: number, name: string, min: number, max: number) => ({
  item_index: index,
  item_name: name,
  benchmarkable: true,
  benchmark_basis: "job_total",
  benchmark_price_range: { min, max },
  benchmark_price_per_hour: { min, max },
});

describe("GeminiService labor-only savings", () => {
  describe("areAllUnitPricesMissing", () => {
    it("does not treat a quote with no line items as 'all prices missing'", () => {
      const service = buildService();
      expect(service.areAllUnitPricesMissing([])).toBe(false);
      expect(service.areAllUnitPricesMissing(undefined)).toBe(false);
    });

    it("keeps the existing rule when line items exist", () => {
      const service = buildService();
      expect(
        service.areAllUnitPricesMissing([
          { item_name: "a", unit_price: null },
          { item_name: "b", unit_price: 0 },
        ]),
      ).toBe(true);
      expect(
        service.areAllUnitPricesMissing([
          { item_name: "a", unit_price: null },
          { item_name: "b", unit_price: 25 },
        ]),
      ).toBe(false);
    });
  });

  describe("calculateFairness on a labor-only lump-sum quote", () => {
    it("returns quote total minus market value as the overpayment", () => {
      const service = buildService();
      const name = "Labor - Complete Scope of Work";
      const result = service.calculateFairness(
        {
          line_items: [],
          labor_items: [laborRow(name, 5000)],
          quote_totals: { subtotal: 5000, grand_total: 5000 },
        },
        {
          line_item_market_pricing: [],
          labor_market_pricing: [marketRow(0, name, 3500, 6000)],
        },
        60,
        1,
      );

      expect(result.isRetry).toBeFalsy();
      const summary = result.analysis.report_summary;
      expect(summary.savings_potential).toBe(250); // $5,000 − $4,750
      expect(summary.has_missing_unit_prices).toBe(false);
    });

    it("still keeps savings at 0 when a labor rate is really missing", () => {
      const service = buildService();
      const name = "Labor - Complete Scope of Work";
      const row: any = laborRow(name, 5000);
      row.hourly_rate = null;
      const result = service.calculateFairness(
        {
          line_items: [],
          labor_items: [row],
          quote_totals: { subtotal: 5000, grand_total: 5000 },
        },
        {
          line_item_market_pricing: [],
          labor_market_pricing: [marketRow(0, name, 3500, 6000)],
        },
        60,
        1,
      );

      expect(result.analysis.report_summary.savings_potential).toBe(0);
      expect(result.analysis.report_summary.has_missing_unit_prices).toBe(true);
    });
  });
});
