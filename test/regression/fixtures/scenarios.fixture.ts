/**
 * Regression scenarios modeled on the sample documents in uploads/ (different
 * trades, layouts and pricing structures). Names, addresses and companies are
 * anonymized. Each scenario holds:
 *  - extraction: the JSON the extraction model returned for the document
 *  - market: the JSON the market-pricing model returned
 *
 * Add a new scenario whenever a real document exposes a problem.
 */

const emptyIssues = {
  vague_descriptions: [],
  missing_breakdowns: [],
  unclear_pricing: [],
  tax_issue: [],
  missing_warranty_info: [],
  warranty_duration_insufficient: [],
  red_flags: [],
};

const customer = (zip: string) => ({
  customer_name: "Customer Example",
  customer_location: `1 Example St, Example City, CA ${zip}`,
  customer_zip_code: zip,
  customer_contact_info: null,
});

const vendor = (category: string, zip: string, license: string | null = null) => ({
  name: "Example Contractor Co",
  location: `2 Vendor Ave, Example City, CA ${zip}`,
  zip_code: zip,
  service_category: category,
  contact_info: null,
  license_number: license,
  date: "2026-11-01",
});

const line = (
  item_name: string,
  quantity: number,
  unit_price: number,
  extra: Record<string, any> = {},
) => ({
  item_name,
  description: null,
  quantity,
  unit: null,
  unit_price,
  total_price: Number((quantity * unit_price).toFixed(2)),
  classification_tag: "Material",
  model_number: null,
  brand: null,
  warranty_info: null,
  ...extra,
});

const range = (item_name: string, min: number, max: number, extra: Record<string, any> = {}) => ({
  item_name,
  benchmark_price_range: { min, max, average: (min + max) / 2 },
  ...extra,
});

const hourly = (item_name: string, min: number, max: number, extra: Record<string, any> = {}) => ({
  item_name,
  benchmark_price_per_hour: { min, max, average: (min + max) / 2 },
  ...extra,
});

/** 1. Itemized plumbing quote: branded parts priced per piece + hourly labor + tax. */
export const ITEMIZED_PLUMBING = {
  extraction: {
    customer_info: customer("11201"),
    vendor_info: vendor("PLUMBING", "10012", "LIC-0001"),
    line_items: [
      line("Bathroom Sink Faucet", 1, 180, { model_number: "BSF-300", brand: "BrandA", classification_tag: "Equipment" }),
      line("Shower Valve Kit", 1, 220, { model_number: "SVK-200", brand: "BrandB" }),
      line("PVC Drain Pipes (10ft)", 4, 35, { model_number: "PVC-10", brand: "BrandC" }),
      line("P-Trap Assembly", 2, 25, { model_number: "PTR-20", brand: "BrandD" }),
    ],
    labor_items: [
      { item_name: "Plumbing Labor", description: "Installation labor", labor_hours: 6, hourly_rate: 95, labor_total: 570 },
    ],
    fees_and_taxes_items: [{ item_name: "Sales Tax (8.875%)", description: null, fee_type: "Tax", amount: 52.37 }],
    quote_totals: { subtotal: 1160, discount: null, grand_total: 1212.37 },
    terms_and_conditions: {
      validity_period: "30 days",
      payment_terms: null,
      included_services: null,
      exclusions: null,
      warranty_terms: "Parts 1 year, Labor 1 year",
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "Quote", document_number: "Q-1" },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [
      range("Bathroom Sink Faucet", 120, 260),
      range("Shower Valve Kit", 150, 300),
      range("PVC Drain Pipes (10ft)", 20, 40),
      range("P-Trap Assembly", 15, 30),
    ],
    labor_market_pricing: [hourly("Plumbing Labor", 85, 150)],
  },
};

/** 2. Appliance repair quotation: priced repair services (qty 1, brand + model) + tax. */
export const APPLIANCE_REPAIR = {
  extraction: {
    customer_info: customer("90026"),
    vendor_info: vendor("APPLIANCE_REPAIR", "90012", "LIC-0002"),
    line_items: [
      line("Refrigerator Cooling System Repair", 1, 750, { model_number: "RF-500", brand: "BrandE", classification_tag: "Other" }),
      line("Washing Machine Drum Replacement", 1, 680, { model_number: "WM-200", brand: "BrandF", classification_tag: "Other" }),
      line("Dishwasher Motor Repair", 1, 520, { model_number: "DW-90", brand: "BrandG", classification_tag: "Other" }),
    ],
    labor_items: [],
    fees_and_taxes_items: [{ item_name: "Tax (9.5%)", description: null, fee_type: "Tax", amount: 185.25 }],
    quote_totals: { subtotal: 1950, discount: null, grand_total: 2135.25 },
    terms_and_conditions: {
      validity_period: null,
      payment_terms: null,
      included_services: null,
      exclusions: null,
      warranty_terms: "90-day warranty on repairs",
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "Quotation" },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [
      range("Refrigerator Cooling System Repair", 300, 650),
      range("Washing Machine Drum Replacement", 350, 700),
      range("Dishwasher Motor Repair", 250, 500),
    ],
    labor_market_pricing: [],
  },
};

/** 3. Painting quotation: materials priced per gallon. */
export const PAINTING_PER_GALLON = {
  extraction: {
    customer_info: customer("90027"),
    vendor_info: vendor("PAINTING", "90026"),
    line_items: [
      line("Interior Wall Paint - Premium Matte", 20, 48, { unit: "gal", brand: "BrandH" }),
      line("Primer - Interior Sealer", 10, 35, { unit: "gal", brand: "BrandI" }),
      line("Exterior Trim Gloss", 7, 58, { unit: "gal", brand: "BrandJ" }),
    ],
    labor_items: [],
    fees_and_taxes_items: [],
    quote_totals: { subtotal: 1716, discount: null, grand_total: 1716 },
    terms_and_conditions: {
      validity_period: null,
      payment_terms: null,
      included_services: null,
      exclusions: null,
      warranty_terms: null,
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "Quotation" },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [
      range("Interior Wall Paint - Premium Matte", 40, 75),
      range("Primer - Interior Sealer", 25, 45),
      range("Exterior Trim Gloss", 45, 80),
    ],
    labor_market_pricing: [],
  },
};

/** 4. General-contractor proposal: lump-sum sections, an allowance, % markups, discount, exclusions. */
export const GC_PROPOSAL_WITH_ALLOWANCE = {
  extraction: {
    customer_info: customer("90069"),
    vendor_info: vendor("GENERAL_CONTRACTOR", "91307"),
    line_items: [
      line("Mobilization", 1, 3000, { classification_tag: "Other" }),
      line("Demolition", 1, 2000, { description: "Per Sheet A2.0", classification_tag: "Other" }),
      line("Exterior Windows and Doors (Allowance)", 1, 37000, {
        description: "Aluminum Storefront",
        classification_tag: "Other",
      }),
    ],
    labor_items: [],
    fees_and_taxes_items: [
      { item_name: "Contractor's General Conditions at 10%", description: null, fee_type: "Fee", amount: 4200 },
    ],
    quote_totals: { subtotal: 42000, discount: 2000, grand_total: 44200 },
    terms_and_conditions: {
      validity_period: null,
      payment_terms: "Initial deposit: 20% of total amount of contract.",
      included_services: null,
      exclusions: [
        "Hazardous material removal such as asbestos and lead.",
        "Cost of permits and bonds.",
        "Testing of materials, field inspections, engineering fees, deputy fees and consultant fees.",
        "Labor outside scope of work mentioned above to be invoice in T&M basis. Rate labor $85.00/hr.",
        "Any/all work not indicated on the project plans provided for proposal.",
      ],
      warranty_terms: null,
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "Proposal", is_signed: true },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [
      range("Mobilization", 1500, 4000),
      range("Demolition", 1500, 3500),
      range("Exterior Windows and Doors (Allowance)", 25000, 45000),
    ],
    labor_market_pricing: [],
  },
};

/** 5. Repair quote with one hourly labor row and one lump-sum labor row (no hours printed). */
export const LUMP_SUM_LABOR = {
  extraction: {
    customer_info: customer("91101"),
    vendor_info: vendor("PLUMBING", "91101"),
    line_items: [
      line("1/2in PEX Pipe", 50, 2.5, { unit: "ft", brand: "BrandK" }),
      line("Shutoff Valve", 2, 18, { unit: "ea", brand: "BrandL" }),
    ],
    labor_items: [
      { item_name: "Labor - repipe", description: "Plumber labor", labor_hours: 4, hourly_rate: 120, labor_total: 480 },
      {
        item_name: "Labor - fixture reconnection",
        description: "Reconnect sink and toilet supply lines",
        labor_hours: null,
        hourly_rate: null,
        labor_total: 350,
      },
    ],
    fees_and_taxes_items: [],
    quote_totals: { subtotal: 991, discount: null, grand_total: 991 },
    terms_and_conditions: {
      validity_period: "30 days",
      payment_terms: null,
      included_services: null,
      exclusions: ["Drywall patching and painting", "Any other items not listed"],
      warranty_terms: null,
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "Quote" },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [range("1/2in PEX Pipe", 1.5, 3), range("Shutoff Valve", 12, 25)],
    labor_market_pricing: [
      hourly("Labor - repipe", 95, 160, { benchmark_basis: "per_hour" }),
      {
        item_name: "Labor - fixture reconnection",
        benchmark_basis: "job_total",
        benchmark_price_per_hour: { min: 200, max: 400, average: 300 },
        benchmark_price_range: { min: 200, max: 400, average: 300 },
      },
    ],
  },
};

/** 6. A document that is not a contractor quote (software subscription invoice). */
export const NON_CONTRACTOR_DOCUMENT = {
  extraction: {
    customer_info: customer("10001"),
    vendor_info: vendor("OTHER", "10001"),
    line_items: [line("Enterprise Annual Subscription", 1, 600, { classification_tag: "Other" })],
    labor_items: [],
    fees_and_taxes_items: [],
    quote_totals: { subtotal: 600, discount: null, grand_total: 600 },
    terms_and_conditions: {
      validity_period: null,
      payment_terms: null,
      included_services: null,
      exclusions: null,
      warranty_terms: null,
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "other" },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [range("Enterprise Annual Subscription", 400, 900)],
    labor_market_pricing: [],
  },
};

/**
 * 7. Proposal priced as one installed package: material rows and the labor row
 *    are printed at $0.00 because their cost is inside the package row. The
 *    market model still (wrongly) prices the $0.00 labor row as a lump sum.
 */
export const PACKAGE_WITH_ZERO_LABOR = {
  extraction: {
    customer_info: customer("90041"),
    vendor_info: vendor("ROOFING", "90041", "LIC-0007"),
    line_items: [
      line("Roof covering", 1, 9000, {
        description: "Complete replacement; furnish and install, labor and materials included",
        brand: "BrandR",
        pricing_basis: "installed_package",
      }),
      line("Underlayment", 1, 0, { description: "Synthetic underlayment", pricing_basis: "included" }),
      line("Edge trim", 1, 0, { description: "Metal drip edge", pricing_basis: "included" }),
    ],
    labor_items: [
      {
        item_name: "Labor",
        description: "Full crew, 2 day install",
        labor_hours: null,
        hourly_rate: null,
        labor_total: 0,
      },
    ],
    fees_and_taxes_items: [],
    quote_totals: { subtotal: 9000, discount: null, grand_total: 9000 },
    terms_and_conditions: {
      validity_period: "30 days",
      payment_terms: null,
      included_services: null,
      exclusions: null,
      warranty_terms: "10-year workmanship warranty",
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "Proposal" },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [
      range("Roof covering", 12000, 20000, { item_index: 0, pricing_basis: "installed_package", benchmarkable: true }),
      { item_index: 1, item_name: "Underlayment", benchmarkable: false, unable_reason: "Included", benchmark_price_range: null },
      { item_index: 2, item_name: "Edge trim", benchmarkable: false, unable_reason: "Included", benchmark_price_range: null },
    ],
    labor_market_pricing: [
      {
        item_index: 0,
        item_name: "Labor",
        benchmark_basis: "job_total",
        benchmarkable: true,
        benchmark_price_per_hour: { min: 5000, max: 9000, average: 7000 },
        benchmark_price_range: { min: 5000, max: 9000, average: 7000 },
      },
    ],
  },
};

/**
 * 8. Completed contract/invoice with discount rows printed as negative line items
 *    in the items table (no discount in the summary). Grand total is after discounts.
 */
export const INVOICE_WITH_DISCOUNT_ROWS = {
  extraction: {
    customer_info: customer("85735"),
    vendor_info: vendor("HVAC", "85719", "ROC-0008"),
    line_items: [
      line("Packaged gas system", 1, 17900, {
        description: "Install high-efficiency packaged gas system; labor and materials included",
        classification_tag: "Equipment",
        brand: "BrandP",
        pricing_basis: "installed_package",
      }),
      line("Included scope", 1, 0, { description: "Items included with the system installation", pricing_basis: "included" }),
      line("Conversion to packaged system", 1, 4650, {
        description: "Convert split system to packaged system; includes electrical, gas, return and duct runs and all labor",
        classification_tag: "Other",
      }),
      line("DISCOUNT - Efficiency bonus", 1, -2755, { classification_tag: "Other" }),
      line("DISCOUNT - Cash discount", 1, -593.85, { classification_tag: "Other" }),
    ],
    labor_items: [],
    fees_and_taxes_items: [],
    quote_totals: { subtotal: 19201.15, discount: null, grand_total: 19201.15 },
    terms_and_conditions: {
      validity_period: null,
      payment_terms: "Due upon receipt",
      included_services: null,
      exclusions: null,
      warranty_terms: "15 year parts warranty",
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "Invoice", completed_date: "2026-07-07" },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [
      range("Packaged gas system", 14000, 20000, { item_index: 0, pricing_basis: "installed_package", benchmarkable: true }),
      { item_index: 1, item_name: "Included scope", benchmarkable: false, unable_reason: "Included", benchmark_price_range: null },
      range("Conversion to packaged system", 3500, 6000, { item_index: 2, benchmarkable: true }),
    ],
    labor_market_pricing: [],
  },
};

/**
 * 9. Labor-only estimate: the materials row only says "Not Included" (no price).
 *    It is an exclusion, not a line item.
 */
export const LABOR_ONLY_MATERIALS_NOT_INCLUDED = {
  extraction: {
    customer_info: customer("91001"),
    vendor_info: vendor("GENERAL_CONTRACTOR", "91001"),
    line_items: [
      { item_name: "Materials", description: "Not Included", quantity: null, unit: null, unit_price: null, total_price: null, classification_tag: "Material", model_number: null, brand: null, warranty_info: null },
    ],
    labor_items: [
      {
        item_name: "Labor - Complete Scope of Work",
        description: "Remove the existing door; frame and close the opening; install and finish drywall",
        labor_hours: null,
        hourly_rate: null,
        labor_total: 5000,
      },
    ],
    fees_and_taxes_items: [],
    quote_totals: { subtotal: 5000, discount: null, grand_total: 5000 },
    terms_and_conditions: {
      validity_period: null,
      payment_terms: null,
      included_services: null,
      exclusions: null,
      warranty_terms: "1 year workmanship",
      other_conditions: null,
    },
    notes_and_conditions: { notes: [], conditional_conditions: [] },
    document_info: { document_type: "Estimate" },
    transparency_issues: emptyIssues,
  },
  market: {
    line_item_market_pricing: [],
    labor_market_pricing: [
      {
        item_index: 0,
        item_name: "Labor - Complete Scope of Work",
        benchmark_basis: "job_total",
        benchmarkable: true,
        benchmark_price_per_hour: { min: 3800, max: 6200, average: 5000 },
        benchmark_price_range: { min: 3800, max: 6200, average: 5000 },
      },
    ],
  },
};
