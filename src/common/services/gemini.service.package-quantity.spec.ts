import { GeminiService } from "./gemini.service";

/**
 * Bundled (installed_package) rows that cover several packages — e.g.
 * "Install (6) new AFCI breakers" $480 extracted as 6 × $80 — are priced by the
 * market model as the WHOLE row. The backend must turn that into a one-package
 * range, not compare $80 with the whole-row range or multiply it by 6 again.
 */
function buildService(): any {
  const config = {
    get: (key: string) => (key === "GEMINI_API_KEY" ? "test-key" : undefined),
  };
  return new GeminiService(config as any, {} as any, {} as any);
}

const pkg = (name: string, quantity: number, unitPrice: number) => ({
  item_name: name,
  description: null,
  unit: "lot",
  quantity,
  unit_price: unitPrice,
  total_price: Number((quantity * unitPrice).toFixed(2)),
  classification_tag: "Equipment",
  pricing_basis: "installed_package",
});

const market = (
  index: number,
  name: string,
  min: number,
  max: number,
  extra: Record<string, any> = {},
) => ({
  item_index: index,
  item_name: name,
  pricing_basis: "installed_package",
  benchmarkable: true,
  unable_reason: null,
  benchmark_unit: "lot",
  benchmark_price_range: { min, max, average: (min + max) / 2 },
  ...extra,
});

const PANEL = "200-amp panel upgrade (replace existing 100A)";
const AFCI = "Install (6) new AFCI breakers per code";
const CIRCUIT = "Add 20A dedicated circuit - kitchen";
const GFCI = "Replace 3 faulty outlets - GFCI (bathrooms)";
const EV = "EV charger rough-in (garage) - conduit + wire";
const MISC = "Misc supplies / materials";

function runElectrical(marketOverrides: Record<string, any> = {}) {
  const lineItems = [
    pkg(PANEL, 1, 2800),
    pkg(AFCI, 6, 80),
    pkg(CIRCUIT, 1, 310),
    pkg(GFCI, 3, 75),
    pkg(EV, 1, 640),
    {
      item_name: MISC,
      description: null,
      unit: null,
      quantity: 1,
      unit_price: 185,
      total_price: 185,
      classification_tag: "Material",
    },
  ];
  const marketRows = [
    market(0, PANEL, 3000, 4200, { benchmark_quantity: 1 }),
    market(1, AFCI, 500, 750, {
      benchmark_quantity: 6,
      ...marketOverrides.afci,
    }),
    market(2, CIRCUIT, 500, 800, { benchmark_quantity: 1 }),
    market(3, GFCI, 225, 350, {
      benchmark_quantity: 3,
      ...marketOverrides.gfci,
    }),
    market(4, EV, 700, 1200, { benchmark_quantity: 1 }),
    {
      item_index: 5,
      item_name: MISC,
      pricing_basis: "per_unit",
      benchmarkable: false,
      unable_reason: "Generic supplies",
      benchmark_price_range: null,
    },
  ];
  return buildService().calculateFairness(
    {
      line_items: lineItems,
      labor_items: [],
      quote_totals: { subtotal: 4640, grand_total: 4942 },
    },
    { line_item_market_pricing: marketRows, labor_market_pricing: [] },
    76,
    1,
  ).analysis;
}

const rowRange = (row: any) => [
  Number((row.benchmark_price_range.min * row.quantity).toFixed(2)),
  Number((row.benchmark_price_range.max * row.quantity).toFixed(2)),
];

describe("GeminiService multi-package bundled rows", () => {
  it("compares the whole row: $225 vs $225–$350 is Market Price", () => {
    const rows = runElectrical().line_item_analysis;
    const gfci = rows.find((r: any) => r.item_name === GFCI);
    expect(gfci.verdict).toBe("Market Price");
    // What both UIs show (per-unit range × quantity) is the whole-row range.
    expect(rowRange(gfci)).toEqual([225, 350]);

    const afci = rows.find((r: any) => r.item_name === AFCI);
    expect(afci.verdict).toBe("Below Market"); // $480 < $500
    expect(rowRange(afci)).toEqual([500, 750]);
  });

  it("adds each whole-row range to the market value once", () => {
    const s = runElectrical().report_summary;
    // 3,600 + 625 + 650 + 287.50 + 950 + 185 (misc at quoted price)
    expect(s.estimated_market_value).toBe(6297.5);
    // compared rows: 4,455 vendor vs 6,112.50 market
    expect(s.savings_potential).toBe(-1657.5);
    expect(Math.abs(s.savings_potential)).toBeLessThan(4640);
    expect(s.market_price_items_count).toBe(1);
    expect(s.lower_price_items_count).toBe(4);
  });

  it("uses package_quantity when the model does not report benchmark_quantity", () => {
    const s = runElectrical({
      afci: { benchmark_quantity: undefined },
      gfci: { benchmark_quantity: undefined },
    }).report_summary;
    expect(s.estimated_market_value).toBe(6297.5);
  });

  it("does not divide when the model says it priced one package", () => {
    // Model priced ONE breaker ($100–$150) and ONE outlet ($75–$120).
    const a = runElectrical({
      afci: {
        benchmark_quantity: 1,
        benchmark_price_range: { min: 100, max: 150, average: 125 },
      },
      gfci: {
        benchmark_quantity: 1,
        benchmark_price_range: { min: 75, max: 120, average: 97.5 },
      },
    });
    const afci = a.line_item_analysis.find((r: any) => r.item_name === AFCI);
    expect(rowRange(afci)).toEqual([600, 900]);
    // 3,600 + 6 × 125 + 650 + 3 × 97.5 + 950 + 185
    expect(a.report_summary.estimated_market_value).toBe(6427.5);
  });

  it("leaves per-unit rows and single-package rows unchanged", () => {
    const service = buildService();
    const pipe = {
      item_name: "PEX pipe",
      unit: "ft",
      quantity: 50,
      unit_price: 2.5,
      total_price: 125,
      classification_tag: "Material",
      pricing_basis: "per_unit",
    };
    expect(service.packageQuantityForLineItem(pipe)).toBeNull();
    expect(service.packageQuantityForLineItem(pkg(PANEL, 1, 2800))).toBeNull();
    expect(
      service.packageQuantityForLineItem({
        ...pkg(AFCI, 6, 80),
        quantity_assumed_from_missing: true,
      }),
    ).toBeNull();
    expect(service.packageQuantityForLineItem(pkg(AFCI, 6, 80))).toBe(6);

    const a = service.calculateFairness(
      {
        line_items: [pipe],
        labor_items: [],
        quote_totals: { subtotal: 125, grand_total: 125 },
      },
      {
        line_item_market_pricing: [
          {
            item_index: 0,
            item_name: "PEX pipe",
            pricing_basis: "per_unit",
            benchmarkable: true,
            benchmark_unit: "ft",
            benchmark_quantity: 50, // ignored for per-unit rows
            benchmark_price_range: { min: 2, max: 3, average: 2.5 },
          },
        ],
        labor_market_pricing: [],
      },
      90,
      1,
    ).analysis;
    expect(a.line_item_analysis[0].benchmark_price_range.min).toBe(2);
    expect(a.report_summary.estimated_market_value).toBe(125);
  });

  it("sends package_quantity to the market model only for multi-package bundled rows", () => {
    const service = buildService();
    const prompt: string = service.buildMarketPricingUserPrompt(
      {
        line_items: [
          pkg(AFCI, 6, 80),
          pkg(PANEL, 1, 2800),
          {
            item_name: "PEX pipe",
            unit: "ft",
            quantity: 50,
            unit_price: 2.5,
            total_price: 125,
            pricing_basis: "per_unit",
          },
        ],
        labor_items: [],
        quote_totals: { subtotal: 3405, grand_total: 3405 },
      },
      "ELECTRICAL",
      "91405",
    );
    const input = JSON.parse(
      prompt
        .split(
          "benchmark_input_line_items (use this for benchmark generation):",
        )[1]
        .split("benchmark_input_labor_items")[0]
        .trim(),
    );
    expect(input.map((i: any) => i.package_quantity)).toEqual([6, null, null]);
    // Prices and quantities are still hidden from the model.
    expect(input.every((i: any) => i.quantity === null)).toBe(true);
    expect(input.every((i: any) => i.unit_price === null)).toBe(true);
  });

  it("does not reuse cached prices when a bundled row's package count changes", () => {
    const service = buildService();
    const fp = (qty: number) =>
      service.buildPricingFingerprint(
        { line_items: [pkg(AFCI, qty, 80)], labor_items: [] },
        "ELECTRICAL",
        "91405",
      );
    expect(fp(6)).not.toBe(fp(3));
    expect(fp(6)).toBe(fp(6));
  });
});
