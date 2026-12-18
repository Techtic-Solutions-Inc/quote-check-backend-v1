/**
 * Line-item unit helpers.
 *
 * Rule: the unit PRINTED on the quote wins. Item names and descriptions often
 * mention sizes ("~12 lf", "6.5 ft wide") or contain letters that look like a
 * unit inside another word ("bathroom" → "hr", "setting" → "set"); they must
 * never change a printed unit. Text is only used when no unit was printed, and
 * then only whole words count.
 */

/** Lowercase, trim and strip "per", "$/", "/" and trailing dots from a unit. */
function cleanUnitText(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\$\s*/, "")
    .replace(/^(per|\/)\s*/, "")
    .replace(/^\/\s*/, "")
    .replace(/\.+$/, "")
    .trim();
}

/**
 * Printed unit spellings mapped to the canonical units this service already
 * uses (sqft, lf, ft, hr, ea, lot). Matching is on the WHOLE printed unit.
 */
const PRINTED_UNIT_ALIASES: Array<{ unit: string; pattern: RegExp }> = [
  {
    unit: "sqft",
    pattern:
      /^(sf|s\.f|sq|sq\.?\s*ft|sq\.?\s*feet|sq\.?\s*foot|sqft|sq\.?ft|square\s*(foot|feet|ft)|ft2|ft\^2|ft²)$/,
  },
  {
    unit: "lf",
    pattern:
      /^(lf|l\.f|lin\.?\s*ft|lin\.?\s*feet|(linear|lineal)\s*(foot|feet|ft))$/,
  },
  { unit: "ft", pattern: /^(ft|feet|foot)$/ },
  { unit: "hr", pattern: /^(hr|hrs|hour|hours|hourly|man[\s-]?hours?)$/ },
  { unit: "ea", pattern: /^(ea|each)$/ },
  { unit: "lot", pattern: /^(ls|l\.s|lump\s*sum|lump-sum|lot|set)$/ },
];

/**
 * Canonical unit for a unit printed on the quote, or null when the spelling is
 * not one of the known aliases (the caller then keeps the printed text).
 */
export function canonicalPrintedUnit(rawUnit?: string | null): string | null {
  const cleaned = cleanUnitText(rawUnit || "");
  if (!cleaned) return null;
  for (const { unit, pattern } of PRINTED_UNIT_ALIASES) {
    if (pattern.test(cleaned)) return unit;
  }
  return null;
}

/**
 * Unit from free text (item name + description) for rows with NO printed unit.
 * Whole words / phrases only, in the same priority order as before.
 */
export function detectUnitFromText(text?: string | null): string | null {
  const source = String(text || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  if (!source) return null;

  if (
    /\b(sq\.?\s*ft|sqft|square\s+(foot|feet)|ft2|ft\^2|sf)\b|ft²|\/\s*sf\b|\bper\s+sf\b/.test(
      source,
    )
  ) {
    return "sqft";
  }
  if (/\b((linear|lineal)\s+(foot|feet)|lin\.?\s*ft|lf)\b/.test(source)) {
    return "lf";
  }
  if (/\b(feet|foot|ft)\b/.test(source)) return "ft";
  if (/\b(hours?|hrs?|hourly)\b/.test(source)) return "hr";
  if (/\b(each|ea)\b/.test(source)) return "ea";
  if (/\b(set|lot|lump[\s-]sum|ls)\b/.test(source)) return "lot";
  return null;
}

/**
 * Broad unit family used to compare the quote's unit with the unit the market
 * benchmark was given in. Returns null when the unit is unknown (no check).
 */
export function unitFamily(unit?: string | null): string | null {
  const cleaned = cleanUnitText(unit || "");
  if (!cleaned) return null;

  const canonical = canonicalPrintedUnit(cleaned);
  if (canonical === "sqft") return "area";
  if (canonical === "lf" || canonical === "ft") return "length";
  if (canonical === "hr") return "hour";
  if (canonical === "ea" || canonical === "lot") return "count";

  if (/^((unit|equipment|machine)[\s-]?)?(day|days|daily)$/.test(cleaned)) {
    return "day";
  }
  if (/^(wk|wks|week|weeks|weekly)$/.test(cleaned)) return "week";
  if (/^(mo|mos|month|months|monthly)$/.test(cleaned)) return "month";
  if (
    /^(unit|units|pc|pcs|piece|pieces|item|items|job|project|package|system|whole job|complete job)$/.test(
      cleaned,
    )
  ) {
    return "count";
  }

  // Free-text answers such as "per air mover per day" or "per square foot of wall".
  if (/\b(sq\.?\s*ft|sqft|square\s+(foot|feet)|sf)\b/.test(cleaned)) {
    return "area";
  }
  if (/\b((linear|lineal)\s+(foot|feet)|lf|ft|foot|feet)\b/.test(cleaned)) {
    return "length";
  }
  if (/\b(hours?|hrs?|hourly)\b/.test(cleaned)) return "hour";
  if (/\b(days?|daily)\b/.test(cleaned)) return "day";
  if (/\b(weeks?|weekly)\b/.test(cleaned)) return "week";
  if (/\b(months?|monthly)\b/.test(cleaned)) return "month";
  return null;
}

/**
 * True only when BOTH units are recognised and belong to different families
 * (e.g. quote "day" vs benchmark "hour", quote "sqft" vs benchmark "lot").
 * Unknown or missing units never count as a conflict.
 */
export function unitsConflict(
  quoteUnit?: string | null,
  benchmarkUnit?: string | null,
): boolean {
  const a = unitFamily(quoteUnit);
  const b = unitFamily(benchmarkUnit);
  return a !== null && b !== null && a !== b;
}
