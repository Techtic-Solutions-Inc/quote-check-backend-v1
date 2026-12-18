import { GeminiService } from "./gemini.service";

/**
 * Line-item units: the printed unit wins, and a market range priced in a
 * different unit is never compared (mold remediation case: per-day air movers
 * vs per-hour range, per-sq-ft tile removal vs per-lot range).
 */
function buildService(): any {
  const config = {
    get: (key: string) => (key === "GEMINI_API_KEY" ? "test-key" : undefined),
  };
  return new GeminiService(config as any, {} as any, {} as any);
}

const line = (
  name: string,
  unit: string,
  quantity: number,
  unitPrice: number,
) => ({
  item_name: name,
  description: null,
  unit,
  quantity,
  unit_price: unitPrice,
  total_price: quantity * unitPrice,
  classification_tag: "Other",
});

const market = (
  index: number,
  name: string,
  min: number,
  max: number,
  benchmarkUnit?: string,
) => ({
  item_index: index,
  item_name: name,
  pricing_basis: "per_unit",
  benchmarkable: true,
  unable_reason: null,
  ...(benchmarkUnit !== undefined ? { benchmark_unit: benchmarkUnit } : {}),
  benchmark_price_range: { min, max, average: (min + max) / 2 },
});

describe("GeminiService line-item units", () => {
  describe("normalizeLineItemUnit keeps the printed unit", () => {
    it.each([
      // [printed unit, item name, expected] — rows from the mold quote
      ["unit-day", "Air movers – bathroom (4 units, 3 days)", "unit-day"],
      ["day", "Dehumidifier (LGR) – bathroom (1 unit, 3 days)", "day"],
      ["SF", "Remove wall tile and setting bed adjacent to shower", "sqft"],
      ["SF", "Remove and dispose of drywall (2 ft flood cut, ~12 lf)", "sqft"],
      ["LF", "Remove tile baseboard", "lf"],
      ["LS", "Independent testing: air and surface sampling, bathroom", "lot"],
      ["day", "HEPA air scrubber / negative air", "day"],
      ["gal", "Interior wall paint", "gal"],
      ["ea", "Fence post 6 ft", "ea"],
    ])("printed %p on %p → %p", (unit, name, expected) => {
      const service = buildService();
      expect(service.normalizeLineItemUnit(unit, name, null)).toBe(expected);
    });

    it("uses whole words only when no unit is printed", () => {
      const service = buildService();
      expect(
        service.normalizeLineItemUnit(null, "Bathroom improvement", null),
      ).toBeNull();
      expect(
        service.normalizeLineItemUnit(null, "Drywall patch", "about 40 sq ft"),
      ).toBe("sqft");
      expect(service.normalizeLineItemUnit(null, null, null)).toBeNull();
    });

    it("still treats a bundled installation scope as a lot", () => {
      const service = buildService();
      expect(
        service.normalizeLineItemUnit(
          "job",
          "Water line",
          "Furnish and install new line, dig and expose, tie into main",
        ),
      ).toBe("lot");
    });
  });

  describe("calculateFairness unit check", () => {
    const tile = "Remove wall tile and setting bed";
    const air = "Air movers";
    const dehu = "Dehumidifier";

    const run = (marketRows: any[]) => {
      const service = buildService();
      const lineItems = [
        line(tile, "sqft", 20, 8), // $160
        line(air, "unit-day", 12, 35), // $420
        line(dehu, "day", 3, 120), // $360
      ];
      return service.calculateFairness(
        {
          line_items: lineItems,
          labor_items: [],
          quote_totals: { subtotal: 940, grand_total: 940 },
        },
        { line_item_market_pricing: marketRows, labor_market_pricing: [] },
        90,
        1,
      );
    };

    it("does not compare a row whose range is in a different unit", () => {
      const result = run([
        market(0, tile, 300, 550, "lot"), // wrong unit (per lot vs per sq ft)
        market(1, air, 25, 45, "day"),
        market(2, dehu, 100, 140, "day"),
      ]);
      const rows = result.analysis.line_item_analysis;

      expect(rows[0].analysis_status).toBe("unable_to_benchmark");
      expect(rows[0].analysis_note).toMatch(/per lot/);
      expect(rows[1].analysis_status).toBe("benchmarked");
      expect(rows[2].analysis_status).toBe("benchmarked");

      // Tile counts at its quoted $160 (not 20 × $425 = $8,500):
      // 160 + 12 × 35 + 3 × 120 = 940
      expect(result.analysis.report_summary.estimated_market_value).toBe(940);
    });

    it("rejects a per-hour range for a per-day item", () => {
      const result = run([
        market(0, tile, 6, 10, "sq ft"),
        market(1, air, 1.5, 2.5, "hour"),
        market(2, dehu, 4, 6.5, "per hour"),
      ]);
      const rows = result.analysis.line_item_analysis;
      expect(rows[0].analysis_status).toBe("benchmarked");
      expect(rows[1].analysis_status).toBe("unable_to_benchmark");
      expect(rows[2].analysis_status).toBe("unable_to_benchmark");
    });

    it("checks an installed package against 'lot' (the unit it was priced in), not a size in its text", () => {
      // HVAC ASA48: no printed unit; "up to 30 feet" in the description made the
      // stored unit "ft", but the row is sent to the market model as "lot".
      const service = buildService();
      const conversion = {
        item_name: "ASA48",
        description:
          "Convert manufactured home from split system to packaged system. Price includes up to 30 feet of electrical and/or gas.",
        unit: "ft",
        quantity: 1,
        unit_price: 4650,
        total_price: 4650,
        classification_tag: "Equipment",
        pricing_basis: "installed_package",
      };
      const result = service.calculateFairness(
        {
          line_items: [conversion],
          labor_items: [],
          quote_totals: { subtotal: 4650, grand_total: 4650 },
        },
        {
          line_item_market_pricing: [
            {
              ...market(0, "ASA48", 3500, 5500, "lot"),
              pricing_basis: "installed_package",
            },
          ],
          labor_market_pricing: [],
        },
        90,
        1,
      );
      const row = result.analysis.line_item_analysis[0];
      expect(row.analysis_status).toBe("benchmarked");
      expect(result.analysis.report_summary.estimated_market_value).toBe(4500);
    });

    it("compares rows as before when units match or no benchmark_unit is returned", () => {
      const withUnits = run([
        market(0, tile, 6, 10, "per square foot"),
        market(1, air, 25, 45, "per air mover per day"),
        market(2, dehu, 100, 140, "day"),
      ]);
      const withoutUnits = run([
        market(0, tile, 6, 10),
        market(1, air, 25, 45),
        market(2, dehu, 100, 140),
      ]);

      for (const result of [withUnits, withoutUnits]) {
        const rows = result.analysis.line_item_analysis;
        expect(rows.map((r: any) => r.analysis_status)).toEqual([
          "benchmarked",
          "benchmarked",
          "benchmarked",
        ]);
        // 20 × 8 + 12 × 35 + 3 × 120 = 160 + 420 + 360
        expect(result.analysis.report_summary.estimated_market_value).toBe(940);
      }
      expect(withUnits.analysis.report_summary).toEqual(
        withoutUnits.analysis.report_summary,
      );
    });
  });
});
