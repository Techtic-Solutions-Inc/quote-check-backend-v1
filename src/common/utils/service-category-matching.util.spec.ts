import { ServiceCategoryEnum } from "../constants/service-categories.constant";
import {
  buildOtherJobKeywords,
  buildOtherJobMatchSummary,
  buildServiceCategoryMongoFilter,
  extractMatchKeywords,
  extractOtherJobKeywordsFromQuote,
  normalizeOtherServiceDescription,
  otherServiceDescriptionsMatch,
  requiresOtherServiceDescription,
  resolveJobCategoryForMatching,
  vendorHasStandardCategory,
  vendorMatchesJobCategory,
  vendorOtherDescriptionMatchesJobKeywords,
} from "./service-category-matching.util";

describe("service-category-matching.util", () => {
  describe("vendorHasStandardCategory", () => {
    it("matches a plumber to a plumbing job", () => {
      expect(
        vendorHasStandardCategory(
          [ServiceCategoryEnum.PLUMBING],
          ServiceCategoryEnum.PLUMBING,
        ),
      ).toBe(true);
    });

    it("does not match a plumber to an electrical job", () => {
      expect(
        vendorHasStandardCategory(
          [ServiceCategoryEnum.PLUMBING],
          ServiceCategoryEnum.ELECTRICAL,
        ),
      ).toBe(false);
    });

    it("matches compound job categories like DRYWALL & PLASTERING", () => {
      expect(
        vendorHasStandardCategory(
          [ServiceCategoryEnum.PLASTER],
          "DRYWALL & PLASTERING",
        ),
      ).toBe(true);

      expect(
        vendorHasStandardCategory(
          [ServiceCategoryEnum.DRYWALL, ServiceCategoryEnum.PLASTER],
          "DRYWALL & PLASTERING",
        ),
      ).toBe(true);
    });
  });

  describe("extractOtherJobKeywordsFromQuote", () => {
    it("extracts keywords from quote line items and service type", () => {
      const keywords = extractOtherJobKeywordsFromQuote(
        {
          line_items: [
            { item_name: "Pool tile replacement", description: "Grout repair" },
          ],
          labor_items: [{ item_name: "Surface prep" }],
        },
        { service_type: "Pool resurfacing" },
      );

      expect(keywords).toEqual(
        expect.arrayContaining(["pool", "tile", "replacement", "grout", "repair"]),
      );
    });

    it("ignores generic OTHER tokens", () => {
      const keywords = extractOtherJobKeywordsFromQuote(
        {
          vendor_info: { service_category: "OTHER" },
          line_items: [{ item_name: "Brick restoration" }],
        },
        { service_type: "OTHER" },
      );

      expect(keywords).toContain("brick");
      expect(keywords).toContain("restoration");
      expect(keywords).not.toContain("other");
    });
  });

  describe("vendorOtherDescriptionMatchesJobKeywords", () => {
    it("matches vendor description when quote keywords overlap", () => {
      expect(
        vendorOtherDescriptionMatchesJobKeywords(
          "Custom pool tile repair",
          ["pool", "tile", "grout"],
        ),
      ).toBe(true);
    });

    it("rejects unrelated vendor descriptions", () => {
      expect(
        vendorOtherDescriptionMatchesJobKeywords(
          "Mobile dog grooming",
          ["pool", "tile", "grout"],
        ),
      ).toBe(false);
    });
  });

  describe("resolveJobCategoryForMatching", () => {
    it("maps unrecognized free-text categories to OTHER", () => {
      expect(resolveJobCategoryForMatching("Mold Remediation")).toEqual({
        category: ServiceCategoryEnum.OTHER,
        freeTextDescription: "Mold Remediation",
      });
    });

    it("keeps standard categories unchanged", () => {
      expect(resolveJobCategoryForMatching("PLUMBING")).toEqual({
        category: "PLUMBING",
      });
    });

    it("keeps compound categories unchanged", () => {
      expect(resolveJobCategoryForMatching("DRYWALL & PLASTERING")).toEqual({
        category: "DRYWALL & PLASTERING",
      });
    });

    it("resolves explicit OTHER", () => {
      expect(resolveJobCategoryForMatching("OTHER")).toEqual({
        category: ServiceCategoryEnum.OTHER,
      });
    });
  });

  describe("buildOtherJobKeywords", () => {
    it("includes keywords from free-text category description", () => {
      const keywords = buildOtherJobKeywords(
        { line_items: [{ item_name: "Containment setup" }] },
        null,
        "Mold Remediation",
      );

      expect(keywords).toEqual(
        expect.arrayContaining(["mold", "remediation", "containment", "setup"]),
      );
    });
  });

  describe("vendorMatchesJobCategory", () => {
    it("invites only category-matching vendors for standard trades", () => {
      expect(
        vendorMatchesJobCategory({
          vendorCategories: [ServiceCategoryEnum.PLUMBING],
          jobCategory: ServiceCategoryEnum.PLUMBING,
        }),
      ).toBe(true);
    });

    it("matches Other vendors using quote keywords, not customer input", () => {
      expect(
        vendorMatchesJobCategory({
          vendorCategories: [ServiceCategoryEnum.OTHER],
          vendorOtherDescription: "Custom pool tile repair",
          jobCategory: ServiceCategoryEnum.OTHER,
          jobKeywords: ["pool", "tile", "grout"],
        }),
      ).toBe(true);

      expect(
        vendorMatchesJobCategory({
          vendorCategories: [ServiceCategoryEnum.OTHER],
          vendorOtherDescription: "Dog grooming",
          jobCategory: ServiceCategoryEnum.OTHER,
          jobKeywords: ["pool", "tile"],
        }),
      ).toBe(false);
    });

    it("matches Other vendors for unrecognized job categories like Mold Remediation", () => {
      expect(
        vendorMatchesJobCategory({
          vendorCategories: [
            ServiceCategoryEnum.PLUMBING,
            ServiceCategoryEnum.OTHER,
          ],
          vendorOtherDescription: "Mold Remediation",
          jobCategory: ServiceCategoryEnum.OTHER,
          jobKeywords: ["mold", "remediation"],
          jobOtherDescription: "MOLD REMEDIATION",
        }),
      ).toBe(true);
    });
  });

  describe("buildOtherJobMatchSummary", () => {
    it("builds a readable keyword summary", () => {
      expect(buildOtherJobMatchSummary(["pool", "tile", "grout"])).toBe(
        "pool, tile, grout",
      );
    });
  });

  describe("buildServiceCategoryMongoFilter", () => {
    it("builds an OTHER category filter", () => {
      expect(buildServiceCategoryMongoFilter(ServiceCategoryEnum.OTHER)).toEqual({
        service_categories: ServiceCategoryEnum.OTHER,
      });
    });
  });

  describe("requiresOtherServiceDescription", () => {
    it("returns true when OTHER is selected", () => {
      expect(
        requiresOtherServiceDescription([
          ServiceCategoryEnum.PLUMBING,
          ServiceCategoryEnum.OTHER,
        ]),
      ).toBe(true);
    });
  });

  describe("normalizeOtherServiceDescription", () => {
    it("normalizes casing and punctuation", () => {
      expect(
        normalizeOtherServiceDescription("  Custom Pool-Tile Repair!  "),
      ).toBe("custom pool tile repair");
    });
  });

  describe("otherServiceDescriptionsMatch", () => {
    it("still supports explicit text comparison", () => {
      expect(
        otherServiceDescriptionsMatch(
          "Custom pool tile repair",
          "pool tile repair",
        ),
      ).toBe(true);
    });
  });

  describe("extractMatchKeywords", () => {
    it("tokenizes meaningful words", () => {
      expect(extractMatchKeywords("Pool tile repair")).toEqual([
        "pool",
        "tile",
        "repair",
      ]);
    });
  });
});
