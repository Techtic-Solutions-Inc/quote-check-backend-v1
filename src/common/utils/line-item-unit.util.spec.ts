import {
  canonicalPrintedUnit,
  detectUnitFromText,
  unitFamily,
  unitsConflict,
} from "./line-item-unit.util";

describe("line-item-unit.util", () => {
  describe("canonicalPrintedUnit", () => {
    it.each([
      ["SF", "sqft"],
      ["sq ft", "sqft"],
      ["Sq. Ft.", "sqft"],
      ["sqft", "sqft"],
      ["square feet", "sqft"],
      ["/SF", "sqft"],
      ["per sf", "sqft"],
      ["LF", "lf"],
      ["lin. ft", "lf"],
      ["linear feet", "lf"],
      ["ft", "ft"],
      ["feet", "ft"],
      ["hr", "hr"],
      ["Hours", "hr"],
      ["per hour", "hr"],
      ["$/hr", "hr"],
      ["ea", "ea"],
      ["Each", "ea"],
      ["LS", "lot"],
      ["lump sum", "lot"],
      ["lot", "lot"],
      ["set", "lot"],
    ])("maps printed %p to %p", (printed, expected) => {
      expect(canonicalPrintedUnit(printed)).toBe(expected);
    });

    it.each(["day", "unit-day", "gal", "ton", "cy", "unit", "job", "", null])(
      "returns null for %p (caller keeps the printed text)",
      (printed) => {
        expect(canonicalPrintedUnit(printed as any)).toBeNull();
      },
    );
  });

  describe("detectUnitFromText (rows with no printed unit)", () => {
    it("does not read units from letters inside other words", () => {
      expect(detectUnitFromText("Air movers – bathroom")).toBeNull(); // "hr" in bathroom
      expect(detectUnitFromText("Remove wall tile and setting bed")).toBeNull(); // "set" in setting
      expect(detectUnitFromText("Misc supplies / assets in closet")).toBeNull();
      expect(detectUnitFromText("Self-leveling compound")).toBeNull(); // "lf" in self
      expect(detectUnitFromText("Threshold")).toBeNull(); // "hr" in threshold
    });

    it("still finds whole-word units", () => {
      expect(detectUnitFromText("Tile install per sq ft")).toBe("sqft");
      expect(detectUnitFromText("Baseboard 40 linear feet")).toBe("lf");
      expect(detectUnitFromText("PEX pipe 50 ft")).toBe("ft");
      expect(detectUnitFromText("Technician 3 hours")).toBe("hr");
      expect(detectUnitFromText("Valve, each")).toBe("ea");
      expect(detectUnitFromText("Demo, lump sum")).toBe("lot");
      expect(detectUnitFromText("")).toBeNull();
    });
  });

  describe("unitsConflict", () => {
    it("flags units from different families", () => {
      expect(unitsConflict("unit-day", "hour")).toBe(true);
      expect(unitsConflict("day", "per hour")).toBe(true);
      expect(unitsConflict("sqft", "lot")).toBe(true);
      expect(unitsConflict("sqft", "linear foot")).toBe(true);
      expect(unitsConflict("ea", "sq ft")).toBe(true);
    });

    it("accepts the same unit written differently", () => {
      expect(unitsConflict("unit-day", "day")).toBe(false);
      expect(unitsConflict("day", "per air mover per day")).toBe(false);
      expect(unitsConflict("sqft", "per square foot")).toBe(false);
      expect(unitsConflict("sqft", "SF")).toBe(false);
      expect(unitsConflict("lf", "ft")).toBe(false);
      expect(unitsConflict("hr", "hourly")).toBe(false);
      expect(unitsConflict("lot", "job")).toBe(false);
      expect(unitsConflict("lot", "each")).toBe(false); // both a count
      expect(unitsConflict("ea", "unit")).toBe(false);
    });

    it("never flags unknown or missing units", () => {
      expect(unitsConflict("gal", "hour")).toBe(false);
      expect(unitsConflict(null, "hour")).toBe(false);
      expect(unitsConflict("day", null)).toBe(false);
      expect(unitsConflict("day", "")).toBe(false);
      expect(unitFamily("installed")).toBeNull();
    });
  });
});
