/**
 * Completed, signed INVOICE with a bundled equipment + installation row, a $0.00
 * equipment record row, an undefined "Miscellaneous" row and a separately billed
 * service that the bundled row's scope also lists (client escalation, Nov 2026).
 *
 * Amounts and structure mirror the real document; people, company, address,
 * license and product identifiers are anonymized/generic. Two extraction shapes
 * are kept because the SAME PDF produced both in different runs:
 *  - PROD_SHAPE: bundled row placed in labor_items (became "1 hour of labor").
 *  - LOCAL_SHAPE: bundled row placed in line_items with no pricing basis.
 */

const bundledDescription =
  "2.5-Ton Packaged Heat-Pump Unit, Model PKG-25. Qty & Equipment: (1) packaged unit. (1) smart thermostat with room sensor. Scope of Work: crane service to set the unit; removal of old equipment; duct transition adapters; condensate drain lines; electrical disconnect; weather-sealing. Labor and Materials: contractor will provide the necessary labor and miscellaneous materials to complete the work.";

const common = {
  customer_info: {
    customer_name: "Customer A and Customer B",
    customer_location: "100 Example Road Los Angeles, CA 90027 USA",
    customer_zip_code: "90027",
    customer_contact_info: null,
  },
  vendor_info: {
    name: "Example Heating • Air • Electric",
    location: "1 Example Rd. Suite 210 Valencia, CA 91355",
    zip_code: "91355",
    // The model copied the company tagline instead of the trade.
    service_category: "Heating • Air • Electric",
    contact_info: "(000) 000-0000",
    license_number: "LIC# 0000000",
    date: "2026-10-09",
  },
  fees_and_taxes_items: [],
  quote_totals: { subtotal: 16270, discount: null, grand_total: 16270 },
  terms_and_conditions: {
    validity_period: null,
    payment_terms: "Due on receipt",
    included_services: null,
    exclusions: [
      "Structural, Mechanical, and Electrical Engineering",
      "Building/Safety Permits",
      "Energy Compliance Testing",
      "Roof Curb/Platform, Framing, Patching, Roofing, Decorating",
      "Any other items not directly associated with the scope of work mentioned above.",
    ],
    warranty_terms: null,
    warranty_items: [
      "10-Year Compressor Warranty",
      "10-Year Parts Warranty",
      "2-Year Workmanship Guarantee",
    ],
    other_conditions: null,
    cost_adding_exclusions: [
      "Building/Safety Permits",
      "Energy Compliance Testing",
      "Roof Curb/Platform, Framing, Patching, Roofing, Decorating",
      "Any other items not directly associated with the scope of work mentioned above.",
    ],
  },
  notes_and_conditions: {
    notes: ["Building/Safety Permits", "Energy Compliance Testing"],
    conditional_conditions: [],
  },
  document_info: {
    document_type: "Invoice",
    document_number: "INV-1001",
    document_date: "2026-10-09",
    completed_date: "2026-10-09",
    due_date: "2026-10-09",
    balance_due: 16270,
    is_signed: true,
  },
  transparency_issues: {
    possible_duplicate_charges: [
      "'Crane Service' ($420.00) is billed separately, but the scope of the packaged unit row says crane service is included.",
    ],
    vague_descriptions: ["Description unclear — 'Miscellaneous Level 4' provides no technical details or scope."],
    missing_breakdowns: ["No separation of labor versus material costs for the packaged unit installation."],
    unclear_pricing: [],
    tax_issue: [],
    missing_warranty_info: [],
    warranty_duration_insufficient: [],
    red_flags: ["Labor and materials are combined in the main installation with no breakdown"],
  },
};

const serviceRow = {
  item_name: "Crane Service",
  description: "Licensed & insured crane service",
  quantity: 1,
  unit: null,
  unit_price: 420,
  total_price: 420,
  classification_tag: "Other",
  model_number: null,
  brand: null,
  warranty_info: null,
};

const miscRow = {
  item_name: "MSC-0004",
  description: "Miscellaneous Level 4: Miscellaneous Level 4",
  quantity: 1,
  unit: null,
  unit_price: 1200,
  total_price: 1200,
  classification_tag: "Other",
  model_number: null,
  brand: null,
  warranty_info: null,
};

const zeroRecordRow = {
  item_name: "PKG-25-REC",
  description: "Packaged heat-pump unit record: Model PKG-25",
  quantity: 1,
  unit: null,
  unit_price: 0,
  total_price: 0,
  classification_tag: "Equipment",
  model_number: "PKG-25",
  brand: "BrandM",
  warranty_info: null,
};

export const PROD_SHAPE_EXTRACTION = {
  ...common,
  line_items: [serviceRow, miscRow, zeroRecordRow],
  labor_items: [
    {
      item_name: "PKG-25",
      description: bundledDescription,
      labor_hours: null,
      hourly_rate: null,
      labor_total: 14650,
    },
  ],
};

export const LOCAL_SHAPE_EXTRACTION = {
  ...common,
  line_items: [
    serviceRow,
    miscRow,
    {
      item_name: "PKG-25",
      description: bundledDescription,
      quantity: 1,
      unit: null,
      unit_price: 14650,
      total_price: 14650,
      classification_tag: "Equipment",
      model_number: "PKG-25",
      brand: "BrandM",
      warranty_info: null,
    },
    zeroRecordRow,
  ],
  labor_items: [],
};

/** Market pass as production returned it (hourly rate for the "labor" row). */
export const MARKET_PROD_SHAPE = {
  line_item_market_pricing: [
    { item_name: "Crane Service", benchmark_price_range: { min: 500, max: 800, average: 650 } },
    { item_name: "MSC-0004", benchmark_price_range: { min: 150, max: 350, average: 250 } },
    { item_name: "PKG-25-REC", benchmark_price_range: { min: 4800, max: 6500, average: 5650 } },
  ],
  labor_market_pricing: [
    { item_name: "PKG-25", benchmark_price_per_hour: { min: 130, max: 220, average: 175 } },
  ],
};

/** Market pass that prices the bundled row as an installed package (new prompt), but
 * still wrongly prices the $0 record and the undefined row — guardrails must ignore those. */
export const MARKET_INSTALLED_PACKAGE = {
  line_item_market_pricing: [
    { item_name: "Crane Service", benchmark_price_range: { min: 500, max: 850, average: 675 } },
    { item_name: "MSC-0004", benchmark_price_range: { min: 300, max: 550, average: 425 } },
    {
      item_name: "PKG-25",
      pricing_basis: "installed_package",
      benchmarkable: true,
      benchmark_price_range: { min: 12500, max: 18500, average: 15500 },
    },
    { item_name: "PKG-25-REC", benchmark_price_range: { min: 4000, max: 5200, average: 4600 } },
  ],
  labor_market_pricing: [],
};
