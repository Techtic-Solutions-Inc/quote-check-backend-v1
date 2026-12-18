import { GeminiService } from "./gemini.service";

/**
 * Tax warning: a tax on only PART of the quote ("10.25% on materials") cannot
 * be recalculated from our material total (it also holds bundled install /
 * service rows), so a printed amount below % × that total is not flagged.
 */
function buildService(): any {
  const config = {
    get: (key: string) => (key === "GEMINI_API_KEY" ? "test-key" : undefined),
  };
  return new GeminiService(config as any, {} as any, {} as any);
}

function run(
  feeName: string,
  amount: number | null,
  material: number,
  labor: number,
) {
  const structuredData: any = {
    fees_and_taxes_items: [{ item_name: feeName, fee_type: "Tax", amount }],
    transparency_issues: {},
  };
  buildService().reconcileTaxPercentAmounts(structuredData, material, labor);
  return {
    issues: structuredData.transparency_issues?.tax_issue ?? [],
    amount: structuredData.fees_and_taxes_items[0].amount,
  };
}

describe("GeminiService tax warning", () => {
  it("does not flag the plumbing quote (10.25% on materials, $152.43 printed)", () => {
    // Material & Parts $2,505 includes install / service rows; 10.25% = $256.76.
    const r = run("Tax (10.25% on materials)", 152.43, 2505, 220);
    expect(r.issues).toEqual([]);
    expect(r.amount).toBe(152.43); // printed amount kept
  });

  it("still flags a materials-only tax that is MORE than possible", () => {
    const r = run("Tax (10.25% on materials)", 400, 2505, 220);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toMatch(/\$400\.00/);
    expect(r.amount).toBe(400);
  });

  it("applies the same rule to a labor-only tax", () => {
    expect(run("Tax 8% on labor", 10, 1000, 500).issues).toEqual([]);
    expect(run("Tax 8% on labor", 90, 1000, 500).issues).toHaveLength(1);
  });

  it("keeps checking a tax on the whole subtotal in both directions", () => {
    // 10% of 3,000 = 300
    expect(
      run("Sales tax 10% on subtotal", 150, 2000, 1000).issues,
    ).toHaveLength(1);
    expect(
      run("Sales tax 10% on subtotal", 450, 2000, 1000).issues,
    ).toHaveLength(1);
    expect(run("Sales tax 10% on subtotal", 300, 2000, 1000).issues).toEqual(
      [],
    );
  });

  it("keeps the existing behavior for a matching amount and a missing amount", () => {
    expect(run("Tax (10% on materials)", 250.5, 2505, 220).issues).toEqual([]);
    const filled = run("Tax (10% on materials)", null, 2505, 220);
    expect(filled.issues).toEqual([]);
    expect(filled.amount).toBe(250.5); // filled from % × base, as before
  });

  it("keeps the existing behavior for a generic tax with no stated base", () => {
    // "Sales tax 9%": matches 9% of the labor total via the alternate bases.
    expect(run("Sales tax 9%", 45, 2000, 500).issues).toEqual([]);
    // Matches no base at all → still flagged.
    expect(run("Sales tax 9%", 10, 2000, 500).issues).toHaveLength(1);
  });
});
