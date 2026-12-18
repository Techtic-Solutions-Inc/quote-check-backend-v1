import { GeminiService } from "./gemini.service";

/**
 * Printed date extracted only as document_info.document_date ("Estimate Date:
 * September 3, 2026") while vendor_info.date is null → the report said "No
 * date found". The guardrails now fill vendor_info.date from the document date.
 */
function buildService(): any {
  const config = {
    get: (key: string) => (key === "GEMINI_API_KEY" ? "test-key" : undefined),
  };
  return new GeminiService(config as any, {} as any, {} as any);
}

const withDates = (vendorDate: any, documentDate: any): any => ({
  vendor_info: { name: null, date: vendorDate },
  document_info: { document_type: "estimate", document_date: documentDate },
  line_items: [],
  labor_items: [],
});

describe("vendor date filled from the document date", () => {
  it("uses document_info.document_date when vendor_info.date is empty", () => {
    const data = withDates(null, "2026-09-03");
    buildService().applyStructuredDataGuardrails(data);
    expect(data.vendor_info.date).toBe("2026-09-03");
  });

  it("also fills an empty-string vendor date", () => {
    const data = withDates("  ", "2026-09-03");
    buildService().applyStructuredDataGuardrails(data);
    expect(data.vendor_info.date).toBe("2026-09-03");
  });

  it("never overwrites a vendor date that was extracted", () => {
    const data = withDates("2025-04-02", "2026-09-03");
    buildService().applyStructuredDataGuardrails(data);
    expect(data.vendor_info.date).toBe("2025-04-02");
  });

  it("leaves the date empty when there is no document date", () => {
    const data = withDates(null, null);
    buildService().applyStructuredDataGuardrails(data);
    expect(data.vendor_info.date).toBeNull();
  });

  it("ignores a document date that is not a real YYYY-MM-DD date", () => {
    for (const bad of [
      "September 3, 2026",
      "2026-02-30",
      "2026-13-01",
      20260903,
    ]) {
      const data = withDates(null, bad);
      buildService().applyStructuredDataGuardrails(data);
      expect(data.vendor_info.date).toBeNull();
    }
  });

  it("creates vendor_info when it is missing", () => {
    const data: any = {
      document_info: { document_date: "2026-09-03" },
      line_items: [],
    };
    buildService().applyStructuredDataGuardrails(data);
    expect(data.vendor_info.date).toBe("2026-09-03");
  });
});
