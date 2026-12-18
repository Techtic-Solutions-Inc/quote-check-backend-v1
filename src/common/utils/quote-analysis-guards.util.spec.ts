import {
  buildQualityFlags,
  collectWarrantyStatements,
  detectCostAddingExclusions,
  isAllowanceLine,
  isBundledInstallLaborItem,
  isIncludedLine,
  isUnbenchmarkableItem,
  isUndefinedScopeItem,
  mergeWarrantiesIntoNotes,
  normalizeDocumentType,
  isIncludedLaborItem,
  moveDiscountRowsToQuoteDiscount,
  movePlaceholderRowsToExclusions,
  resolveLaborPricingBasis,
  resolveLinePricingBasis,
  withoutCatchAllExclusions,
} from "./quote-analysis-guards.util";

describe("quote-analysis-guards", () => {
  describe("isIncludedLine", () => {
    it("treats a printed $0.00 row as included", () => {
      expect(isIncludedLine({ unit_price: 0, total_price: 0 })).toBe(true);
    });
    it("does not treat a missing price as included", () => {
      expect(isIncludedLine({ unit_price: null, total_price: null })).toBe(false);
    });
    it("ignores an 'included' tag when the row has a positive price", () => {
      expect(
        isIncludedLine({ pricing_basis: "included", unit_price: 50, total_price: 50 }),
      ).toBe(false);
    });
  });

  describe("isAllowanceLine", () => {
    it("detects allowance rows from text or tag", () => {
      expect(isAllowanceLine({ item_name: "Windows and Doors (Allowance)" })).toBe(true);
      expect(isAllowanceLine({ item_name: "Fixtures", pricing_basis: "allowance" })).toBe(true);
    });
    it("does not flag ordinary rows", () => {
      expect(isAllowanceLine({ item_name: "Demolition" })).toBe(false);
    });
  });

  describe("isBundledInstallLaborItem", () => {
    it("detects goods + labor in one lump sum with no hours", () => {
      expect(
        isBundledInstallLaborItem({
          item_name: "Model XYZ-100 unit",
          description: "Remove old unit and install new. Labor and materials included.",
          labor_hours: null,
          hourly_rate: null,
          labor_total: 9000,
        }),
      ).toBe(true);
    });
    it("never re-classifies a row whose title says labor", () => {
      expect(
        isBundledInstallLaborItem({
          item_name: "Labor (8 hrs @ $100/hr)",
          description: "furnish and install",
          labor_total: 800,
        }),
      ).toBe(false);
    });
    it("keeps rows with printed hours or rate as labor", () => {
      expect(
        isBundledInstallLaborItem({
          item_name: "Install",
          description: "labor with materials",
          labor_hours: 3,
          hourly_rate: 120,
        }),
      ).toBe(false);
    });
    it("keeps labor-only rows as labor", () => {
      expect(
        isBundledInstallLaborItem({
          item_name: "Fixture install",
          description: "Labor only — customer-supplied fixture and parts",
          labor_total: 300,
        }),
      ).toBe(false);
    });
    it("does not bundle a plain service description", () => {
      expect(
        isBundledInstallLaborItem({
          item_name: "Reconnect supply lines",
          description: "Technician labor to reconnect lines",
          labor_total: 350,
        }),
      ).toBe(false);
    });
  });

  describe("resolveLinePricingBasis", () => {
    it("keeps ordinary per-unit materials per_unit (itemized quotes unchanged)", () => {
      expect(
        resolveLinePricingBasis({
          item_name: "Bathroom Sink Faucet",
          model_number: "BSF-300",
          brand: "Delta",
          quantity: 1,
          unit_price: 180,
        }),
      ).toBe("per_unit");
      expect(
        resolveLinePricingBasis({
          item_name: "Interior Wall Paint",
          quantity: 20,
          unit: "gal",
          unit_price: 48,
        }),
      ).toBe("per_unit");
    });
    it("keeps repair-service rows per_unit", () => {
      expect(
        resolveLinePricingBasis({
          item_name: "Refrigerator Cooling System Repair",
          brand: "Samsung",
          quantity: 1,
          unit_price: 750,
        }),
      ).toBe("per_unit");
    });
    it("does not bundle multi-quantity rows", () => {
      expect(
        resolveLinePricingBasis({
          item_name: "Ceiling fan",
          description: "furnish and install",
          quantity: 3,
          unit_price: 250,
        }),
      ).toBe("per_unit");
    });
    it("bundles a single furnish-and-install row", () => {
      expect(
        resolveLinePricingBasis({
          item_name: "Unit replacement",
          description: "Furnish and install new unit",
          quantity: 1,
          unit_price: 2400,
        }),
      ).toBe("installed_package");
    });
    it("respects the extraction's explicit per_unit tag", () => {
      expect(
        resolveLinePricingBasis({
          item_name: "Unit replacement",
          description: "furnish and install",
          quantity: 1,
          unit_price: 2400,
          pricing_basis: "per_unit",
        }),
      ).toBe("per_unit");
    });
    it("marks $0 rows included and allowance rows allowance", () => {
      expect(resolveLinePricingBasis({ item_name: "Record", unit_price: 0, total_price: 0 })).toBe(
        "included",
      );
      expect(
        resolveLinePricingBasis({ item_name: "Finishes (Allowance)", quantity: 1, unit_price: 5000 }),
      ).toBe("allowance");
    });
  });

  describe("resolveLaborPricingBasis", () => {
    it("is per_hour when hours are printed", () => {
      expect(resolveLaborPricingBasis({ labor_hours: 4, hourly_rate: 120 })).toBe("per_hour");
    });
    it("is per_hour when only the rate is printed", () => {
      expect(
        resolveLaborPricingBasis({
          labor_hours: 1,
          labor_hours_assumed_from_missing: true,
          hourly_rate: 95,
        }),
      ).toBe("per_hour");
    });
    it("is job_total when neither hours nor rate are printed", () => {
      expect(
        resolveLaborPricingBasis({
          labor_hours: 1,
          labor_hours_assumed_from_missing: true,
          hourly_rate: 350,
          hourly_rate_assumed_from_total: true,
          labor_total: 350,
        }),
      ).toBe("job_total");
    });
    it("is included when the labor row is printed at $0.00 with no rate", () => {
      expect(
        resolveLaborPricingBasis({ labor_hours: null, hourly_rate: null, labor_total: 0 }),
      ).toBe("included");
      expect(resolveLaborPricingBasis({ labor_hours: 8, hourly_rate: null, labor_total: 0 })).toBe(
        "included",
      );
    });
    it("is not included when the labor total is missing (null) or a rate is printed", () => {
      expect(
        resolveLaborPricingBasis({ labor_hours: null, hourly_rate: null, labor_total: null }),
      ).toBe("job_total");
      expect(resolveLaborPricingBasis({ labor_hours: 4, hourly_rate: 120, labor_total: 0 })).toBe(
        "per_hour",
      );
    });
  });

  describe("isIncludedLaborItem", () => {
    it("is true for a $0.00 labor row and for an 'included' tag with no price", () => {
      expect(isIncludedLaborItem({ labor_total: 0 })).toBe(true);
      expect(isIncludedLaborItem({ total_price: 0 })).toBe(true);
      expect(isIncludedLaborItem({ pricing_basis: "included", labor_total: null })).toBe(true);
    });
    it("is false for priced or missing-price labor", () => {
      expect(isIncludedLaborItem({ labor_total: 350 })).toBe(false);
      expect(isIncludedLaborItem({ labor_total: null })).toBe(false);
      expect(isIncludedLaborItem({ pricing_basis: "included", labor_total: 200 })).toBe(false);
      expect(isIncludedLaborItem({ hourly_rate: 90, labor_total: 0 })).toBe(false);
    });
    it("a $0.00 labor row is never treated as a bundled package", () => {
      expect(
        isBundledInstallLaborItem({
          item_name: "Install",
          description: "Furnish and install equipment",
          labor_total: 0,
        }),
      ).toBe(false);
    });
  });

  describe("moveDiscountRowsToQuoteDiscount", () => {
    const base = () => ({
      line_items: [
        { item_name: "Package", unit_price: 1000, total_price: 1000, quantity: 1 },
        { item_name: "Record row", unit_price: 0, total_price: 0, quantity: 1 },
        { item_name: "DISCOUNT - Upgrade", unit_price: -200, total_price: -200, quantity: 1 },
        { item_name: "Cash discount", unit_price: -50.5, total_price: -50.5, quantity: 1 },
      ],
      labor_items: [{ item_name: "Labor", labor_total: 300 }],
      fees_and_taxes_items: [{ item_name: "Sales Tax", fee_type: "Tax", amount: 20 }],
      quote_totals: { subtotal: null, discount: null, grand_total: 1069.5 },
    });

    it("moves negative rows out of line items and sums them into the discount", () => {
      const data: any = base();
      const moved = moveDiscountRowsToQuoteDiscount(data);
      expect(moved.map((m) => m.amount)).toEqual([200, 50.5]);
      expect(data.line_items.map((i: any) => i.item_name)).toEqual(["Package", "Record row"]);
      expect(data.quote_totals.discount).toBe(250.5);
      expect(data.quote_totals.discount_items).toHaveLength(2);
      expect(data.labor_items).toHaveLength(1);
      expect(data.fees_and_taxes_items).toHaveLength(1);
    });

    it("keeps a discount printed in the summary instead of re-adding the rows", () => {
      const data: any = base();
      data.quote_totals.discount = 250.5;
      moveDiscountRowsToQuoteDiscount(data);
      expect(data.quote_totals.discount).toBe(250.5);
      expect(data.line_items).toHaveLength(2);
    });

    it("moves discount-named or negative fee rows, but not ordinary fees", () => {
      const data: any = {
        line_items: [],
        fees_and_taxes_items: [
          { item_name: "Cash discount", fee_type: "Fee", amount: 75 },
          { item_name: "Manufacturer rebate", fee_type: null, amount: -25 },
          { item_name: "Credit card fee (3%)", fee_type: "Fee", amount: 30 },
          { item_name: "Permit Fee", fee_type: "Permit", amount: 100 },
        ],
        quote_totals: {},
      };
      moveDiscountRowsToQuoteDiscount(data);
      expect(data.fees_and_taxes_items.map((f: any) => f.item_name)).toEqual([
        "Credit card fee (3%)",
        "Permit Fee",
      ]);
      expect(data.quote_totals.discount).toBe(100);
    });

    it("moves negative labor rows and leaves documents without discounts untouched", () => {
      const withLabor: any = { labor_items: [{ item_name: "Labor credit", labor_total: -40 }], quote_totals: {} };
      moveDiscountRowsToQuoteDiscount(withLabor);
      expect(withLabor.labor_items).toHaveLength(0);
      expect(withLabor.quote_totals.discount).toBe(40);

      const plain: any = { line_items: [{ item_name: "Pipe", unit_price: 5, total_price: 10, quantity: 2 }] };
      expect(moveDiscountRowsToQuoteDiscount(plain)).toEqual([]);
      expect(plain.quote_totals).toBeUndefined();
    });
  });

  describe("movePlaceholderRowsToExclusions", () => {
    it("moves an unpriced 'not included' row to exclusions and notes", () => {
      const data: any = {
        line_items: [{ item_name: "Materials", description: "Not Included", quantity: null, unit_price: null, total_price: null }],
        terms_and_conditions: { exclusions: null },
        notes_and_conditions: { notes: ["Payment due on completion"] },
      };
      expect(movePlaceholderRowsToExclusions(data)).toEqual(["Materials: Not Included"]);
      expect(data.line_items).toEqual([]);
      expect(data.terms_and_conditions.exclusions).toEqual(["Materials: Not Included"]);
      expect(data.notes_and_conditions.notes).toEqual(["Payment due on completion", "Materials: Not Included"]);
    });

    it("handles other generic wordings and unpriced labor rows, without duplicates", () => {
      const data: any = {
        line_items: [
          { item_name: "Permits", description: "By owner", unit_price: null, total_price: null },
          { item_name: "Appliances - customer supplied", description: null, unit_price: null, total_price: null },
        ],
        labor_items: [{ item_name: "Electrical labor", description: "N/A", labor_hours: null, hourly_rate: null, labor_total: null }],
        terms_and_conditions: { exclusions: ["Permits: By owner"] },
      };
      movePlaceholderRowsToExclusions(data);
      expect(data.line_items).toEqual([]);
      expect(data.labor_items).toEqual([]);
      expect(data.terms_and_conditions.exclusions).toEqual([
        "Permits: By owner",
        "Appliances - customer supplied",
        "Electrical labor: N/A",
      ]);
    });

    it("never moves priced rows, $0.00 rows or ordinary unpriced items", () => {
      const data: any = {
        line_items: [
          { item_name: "Fixture", description: "Bulbs not included", unit_price: 120, total_price: 120 },
          { item_name: "Trim kit", description: "Not included in base price", unit_price: 0, total_price: 0 },
          { item_name: "Shutoff valve", description: "Brass", unit_price: null, total_price: null },
        ],
        labor_items: [{ item_name: "Labor", description: "Not included in warranty", labor_total: 400 }],
      };
      expect(movePlaceholderRowsToExclusions(data)).toEqual([]);
      expect(data.line_items).toHaveLength(3);
      expect(data.labor_items).toHaveLength(1);
      expect(data.terms_and_conditions).toBeUndefined();
    });

    it("treats excluded materials as a cost-adding exclusion", () => {
      expect(detectCostAddingExclusions(["Materials: Not Included", "Paint color selection"])).toEqual([
        "Materials: Not Included",
      ]);
    });
  });

  describe("isUndefinedScopeItem / isUnbenchmarkableItem", () => {
    it("flags generic catch-all rows", () => {
      expect(isUndefinedScopeItem("ABC123", "Miscellaneous Level 4")).toBe(true);
      expect(isUndefinedScopeItem("MSC-0004", "Miscellaneous Level 4: Miscellaneous Level 4")).toBe(true);
      expect(isUndefinedScopeItem("X-12/B", "Other")).toBe(true);
      expect(isUndefinedScopeItem("Other", null)).toBe(true);
      expect(isUndefinedScopeItem("Additional charges", "")).toBe(true);
    });
    it("keeps identifiable rows", () => {
      expect(isUndefinedScopeItem("Crane Service", null)).toBe(false);
      expect(isUndefinedScopeItem("Miscellaneous fittings", "copper elbows")).toBe(false);
      expect(isUndefinedScopeItem("Service call", null)).toBe(false);
      expect(isUndefinedScopeItem("Labor", null)).toBe(false);
      expect(isUndefinedScopeItem("Mobilization", null)).toBe(false);
      expect(isUndefinedScopeItem("PVC Drain Pipes (10ft)", null)).toBe(false);
      expect(isUndefinedScopeItem("1/2in PEX Pipe", null)).toBe(false);
      expect(isUndefinedScopeItem("Bathroom/Kitchen MoistureGuard", null)).toBe(false);
    });
    it("keeps a bare model number benchmarkable, but not a catch-all with a SKU", () => {
      expect(isUnbenchmarkableItem({ item_name: "XR16-036", model_number: "XR16-036" })).toBe(false);
      expect(
        isUnbenchmarkableItem({
          item_name: "ABC123",
          description: "Miscellaneous Level 4",
          model_number: "ABC123",
        }),
      ).toBe(true);
    });
    it("keeps a branded row benchmarkable", () => {
      expect(isUnbenchmarkableItem({ item_name: "ABC-1", brand: "BrandX" })).toBe(false);
    });
  });

  describe("normalizeDocumentType", () => {
    it.each([
      ["Invoice", "invoice"],
      ["INVOICE #123", "invoice"],
      ["Statement", "invoice"],
      ["Receipt", "receipt"],
      ["Estimate", "estimate"],
      ["Proposal", "proposal"],
      ["Quotation", "quote"],
      ["other", "other"],
      ["", "unknown"],
      [null, "unknown"],
    ])("%s → %s", (input, expected) => {
      expect(normalizeDocumentType(input as any)).toBe(expected);
    });
  });

  describe("detectCostAddingExclusions", () => {
    it("keeps generic cost-adding exclusions and skips catch-alls", () => {
      expect(
        detectCostAddingExclusions([
          "Cost of permits and bonds.",
          "Testing of materials, field inspections, engineering fees.",
          "Labor outside scope to be invoiced on a T&M basis.",
          "Any other items not directly associated with the scope of work.",
          "Customer to provide access",
        ]),
      ).toEqual([
        "Cost of permits and bonds.",
        "Testing of materials, field inspections, engineering fees.",
        "Labor outside scope to be invoiced on a T&M basis.",
      ]);
    });
    it("handles non-arrays", () => {
      expect(detectCostAddingExclusions(null)).toEqual([]);
      expect(withoutCatchAllExclusions("x")).toEqual([]);
    });
  });

  describe("warranties", () => {
    it("prefers document-level warranty statements", () => {
      expect(
        collectWarrantyStatements({
          terms_and_conditions: { warranty_items: ["10-Year Parts Warranty"] },
          line_items: [{ item_name: "Unit", warranty_info: "10 years" }],
        }),
      ).toEqual(["10-Year Parts Warranty"]);
    });
    it("groups identical item-level warranties when no document warranty exists", () => {
      expect(
        collectWarrantyStatements({
          terms_and_conditions: {},
          line_items: [
            { item_name: "Pipe", warranty_info: "1 year" },
            { item_name: "Valve", warranty_info: "1 year" },
          ],
        }),
      ).toEqual(["1 year (Pipe, Valve)"]);
    });
    it("merges into notes without duplicating", () => {
      const data: any = {
        terms_and_conditions: { warranty_terms: "Warranty: 2 years on parts" },
        notes_and_conditions: { notes: ["Warranty: 2 years on parts"] },
      };
      mergeWarrantiesIntoNotes(data);
      mergeWarrantiesIntoNotes(data);
      expect(data.notes_and_conditions.notes).toEqual(["Warranty: 2 years on parts"]);
    });
  });

  describe("buildQualityFlags (Priced Verdict Check: any $0.00 item)", () => {
    it("passes when there are no $0.00 items", () => {
      expect(buildQualityFlags({ zeroPricedItems: [] })).toEqual([]);
    });
    it("lists every $0.00 item with its verdict", () => {
      expect(
        buildQualityFlags({ zeroPricedItems: [{ name: "Record row", verdict: "Informational" }] }),
      ).toEqual(['$0.00 item "Record row" — verdict: Informational.']);
    });
    it("calls out a $0.00 item that received a priced verdict", () => {
      expect(
        buildQualityFlags({ zeroPricedItems: [{ name: "Record row", verdict: "Below Market" }] })[0],
      ).toMatch(/received a priced verdict \(Below Market\) — must be reviewed/);
    });
  });
});
