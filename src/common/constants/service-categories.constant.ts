export enum ServiceCategoryEnum {
  APPLIANCE_REPAIR = "APPLIANCE_REPAIR",
  ASBESTOS_ABATEMENT = "ASBESTOS_ABATEMENT",
  AWNING = "AWNING",
  BLINDS_SHADES = "BLINDS_SHADES",
  BOILER_PRESSURE_SYSTEMS = "BOILER_PRESSURE_SYSTEMS",
  CARPENTRY = "CARPENTRY",
  CLEANING = "CLEANING",
  CONCRETE = "CONCRETE",
  DECK_CONSTRUCTION = "DECK_CONSTRUCTION",
  DEMOLITION = "DEMOLITION",
  DRYWALL = "DRYWALL",
  ELECTRICAL = "ELECTRICAL",
  ELEVATOR = "ELEVATOR",
  FACTORY_RENOVATION = "FACTORY_RENOVATION",
  FENCE_INSTALLATION = "FENCE_INSTALLATION",
  FIRE_SPRINKLER_FIRE_PROTECTION = "FIRE_SPRINKLER_FIRE_PROTECTION",
  FLOORING = "FLOORING",
  GATE_GARAGE = "GATE_GARAGE",
  GAS_LINE_INSTALLATION = "GAS_LINE_INSTALLATION",
  GENERAL_CONTRACTOR = "GENERAL_CONTRACTOR",
  HANDYMAN = "HANDYMAN",
  HVAC = "HVAC",
  JANITORIAL_CLEANING_SERVICES = "JANITORIAL_CLEANING_SERVICES",
  LANDSCAPING = "LANDSCAPING",
  LOCKSMITH = "LOCKSMITH",
  LOW_VOLTAGE_ALARM_SECURITY_SYSTEMS = "LOW_VOLTAGE_ALARM_SECURITY_SYSTEMS",
  MASONRY = "MASONRY",
  METAL_FABRICATOR = "METAL_FABRICATOR",
  MOLD_INSPECTION = "MOLD_INSPECTION",
  MOVING_SERVICES = "MOVING_SERVICES",
  OTHER = "OTHER",
  PAINTING = "PAINTING",
  PEST_CONTROL = "PEST_CONTROL",
  PLASTER = "PLASTER",
  PLUMBING = "PLUMBING",
  POOL_MAINTENANCE = "POOL_MAINTENANCE",
  ROOFING = "ROOFING",
  SOLAR = "SOLAR",
  STONE_MARBLE = "STONE_MARBLE",
  STRUCTURAL_FRAMING_CONTRACTOR = "STRUCTURAL_FRAMING_CONTRACTOR",
  WATER_PROOFING = "WATER_PROOFING",
  WATER_REMEDIATION = "WATER_REMEDIATION",
  WELL_SEPTIC_INSTALLATION = "WELL_SEPTIC_INSTALLATION",
  WINDOWS_DOORS = "WINDOWS_DOORS",
}

export const SERVICE_CATEGORY_LABELS: Record<ServiceCategoryEnum, string> = {
  [ServiceCategoryEnum.APPLIANCE_REPAIR]: "Appliance Repair",
  [ServiceCategoryEnum.ASBESTOS_ABATEMENT]: "Asbestos Abatement",
  [ServiceCategoryEnum.AWNING]: "Awning",
  [ServiceCategoryEnum.BLINDS_SHADES]: "Blinds/Shades",
  [ServiceCategoryEnum.BOILER_PRESSURE_SYSTEMS]: "Boiler / Pressure Systems",
  [ServiceCategoryEnum.CARPENTRY]: "Carpentry",
  [ServiceCategoryEnum.CLEANING]: "Cleaning",
  [ServiceCategoryEnum.CONCRETE]: "Concrete",
  [ServiceCategoryEnum.DECK_CONSTRUCTION]: "Deck Construction",
  [ServiceCategoryEnum.DEMOLITION]: "Demolition",
  [ServiceCategoryEnum.DRYWALL]: "Drywall",
  [ServiceCategoryEnum.ELECTRICAL]: "Electrical",
  [ServiceCategoryEnum.ELEVATOR]: "Elevator",
  [ServiceCategoryEnum.FACTORY_RENOVATION]: "Factory Renovation",
  [ServiceCategoryEnum.FENCE_INSTALLATION]: "Fence Installation",
  [ServiceCategoryEnum.FIRE_SPRINKLER_FIRE_PROTECTION]:
    "Fire Sprinkler / Fire Protection",
  [ServiceCategoryEnum.FLOORING]: "Flooring",
  [ServiceCategoryEnum.GATE_GARAGE]: "Gate/Garage",
  [ServiceCategoryEnum.GAS_LINE_INSTALLATION]: "Gas Line Installation",
  [ServiceCategoryEnum.GENERAL_CONTRACTOR]: "General Contractor",
  [ServiceCategoryEnum.HANDYMAN]: "Handyman",
  [ServiceCategoryEnum.HVAC]: "HVAC",
  [ServiceCategoryEnum.JANITORIAL_CLEANING_SERVICES]:
    "Janitorial/Cleaning Services",
  [ServiceCategoryEnum.LANDSCAPING]:
    "Landscaping, Lawn Care & Tree Services",
  [ServiceCategoryEnum.LOCKSMITH]: "Locksmith",
  [ServiceCategoryEnum.LOW_VOLTAGE_ALARM_SECURITY_SYSTEMS]:
    "Low-Voltage, Alarm & Security Systems",
  [ServiceCategoryEnum.MASONRY]: "Masonry",
  [ServiceCategoryEnum.METAL_FABRICATOR]: "Metal Fabricator",
  [ServiceCategoryEnum.MOLD_INSPECTION]: "Mold Inspection",
  [ServiceCategoryEnum.MOVING_SERVICES]: "Moving Services",
  [ServiceCategoryEnum.OTHER]: "Other",
  [ServiceCategoryEnum.PAINTING]: "Painting",
  [ServiceCategoryEnum.PEST_CONTROL]: "Pest Control",
  [ServiceCategoryEnum.PLASTER]: "Plaster",
  [ServiceCategoryEnum.PLUMBING]: "Plumbing",
  [ServiceCategoryEnum.POOL_MAINTENANCE]: "Pool Maintenance",
  [ServiceCategoryEnum.ROOFING]: "Roofing Contractor",
  [ServiceCategoryEnum.SOLAR]: "Solar",
  [ServiceCategoryEnum.STONE_MARBLE]: "Stone/Marble",
  [ServiceCategoryEnum.STRUCTURAL_FRAMING_CONTRACTOR]:
    "Structural / Framing Contractor",
  [ServiceCategoryEnum.WATER_PROOFING]: "Water Proofing",
  [ServiceCategoryEnum.WATER_REMEDIATION]: "Water Remediation",
  [ServiceCategoryEnum.WELL_SEPTIC_INSTALLATION]: "Well & Septic Installation",
  [ServiceCategoryEnum.WINDOWS_DOORS]: "Windows/Doors",
};

/** All category values, ordered alphabetically by display label */
export const SERVICE_CATEGORIES = (
  Object.values(ServiceCategoryEnum) as ServiceCategoryEnum[]
).sort((a, b) =>
  SERVICE_CATEGORY_LABELS[a].localeCompare(SERVICE_CATEGORY_LABELS[b], "en", {
    sensitivity: "base",
  }),
);

/**
 * Service categories that require a business license
 */
export const LICENSE_REQUIRED_CATEGORIES = [
  ServiceCategoryEnum.GENERAL_CONTRACTOR,
  ServiceCategoryEnum.ELECTRICAL,
  ServiceCategoryEnum.PLUMBING,
  ServiceCategoryEnum.HVAC,
  ServiceCategoryEnum.ROOFING,
  ServiceCategoryEnum.STRUCTURAL_FRAMING_CONTRACTOR,
  ServiceCategoryEnum.CONCRETE, // Concrete & Foundation Contractor
  ServiceCategoryEnum.ELEVATOR,
  ServiceCategoryEnum.FIRE_SPRINKLER_FIRE_PROTECTION,
  ServiceCategoryEnum.LOW_VOLTAGE_ALARM_SECURITY_SYSTEMS,
  ServiceCategoryEnum.GAS_LINE_INSTALLATION,
  ServiceCategoryEnum.ASBESTOS_ABATEMENT,
  ServiceCategoryEnum.WELL_SEPTIC_INSTALLATION,
  ServiceCategoryEnum.BOILER_PRESSURE_SYSTEMS,
  ServiceCategoryEnum.DEMOLITION,
];

/** Removed enum values still stored on vendors / sent by older clients */
export const SERVICE_CATEGORY_ALIASES: Record<string, ServiceCategoryEnum> = {
  ROOFING_CONTRACTOR: ServiceCategoryEnum.ROOFING,
  LOW_VOLTAGE: ServiceCategoryEnum.LOW_VOLTAGE_ALARM_SECURITY_SYSTEMS,
  SECURITY_SYSTEMS: ServiceCategoryEnum.LOW_VOLTAGE_ALARM_SECURITY_SYSTEMS,
  TREE_SERVICES: ServiceCategoryEnum.LANDSCAPING,
  LAWN_CARE: ServiceCategoryEnum.LANDSCAPING,
  PLASTERING: ServiceCategoryEnum.PLASTER,
  DRYWALL_AND_PLASTERING: ServiceCategoryEnum.DRYWALL,
  DRYWALL_PLASTERING: ServiceCategoryEnum.DRYWALL,
};

const CANONICAL_CATEGORY_VALUES = new Set<string>(
  Object.values(ServiceCategoryEnum),
);

function normalizeCategoryToken(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
}

function resolveSingleServiceCategory(raw: string): ServiceCategoryEnum | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const token = normalizeCategoryToken(trimmed);
  if (SERVICE_CATEGORY_ALIASES[token]) {
    return SERVICE_CATEGORY_ALIASES[token];
  }
  if (CANONICAL_CATEGORY_VALUES.has(token)) {
    return token as ServiceCategoryEnum;
  }

  const lower = trimmed.toLowerCase();
  for (const [canonical, label] of Object.entries(SERVICE_CATEGORY_LABELS)) {
    if (label.toLowerCase() === lower) {
      return canonical as ServiceCategoryEnum;
    }
  }

  for (const canonical of Object.values(ServiceCategoryEnum)) {
    const label = SERVICE_CATEGORY_LABELS[canonical].toLowerCase();
    const canonicalWords = canonical.toLowerCase().replace(/_/g, " ");
    if (
      lower.includes(canonicalWords) ||
      lower.includes(label) ||
      label.includes(lower)
    ) {
      return canonical;
    }
  }

  if (token.includes("PLASTER")) {
    return ServiceCategoryEnum.PLASTER;
  }
  if (token.includes("DRYWALL")) {
    return ServiceCategoryEnum.DRYWALL;
  }

  return null;
}

/**
 * Resolve a job/quote category string to one or more canonical vendor categories.
 * Handles display labels ("Drywall"), compound names ("DRYWALL & PLASTERING"),
 * and AI-extracted free text.
 */
export function expandServiceCategoriesForJobMatch(raw: string): string[] {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return [];
  }

  const normalizedWhole = normalizeServiceCategory(trimmed);
  if (
    normalizedWhole === ServiceCategoryEnum.OTHER ||
    normalizeCategoryToken(trimmed) === "OTHER"
  ) {
    return [ServiceCategoryEnum.OTHER];
  }

  const canonical = new Set<ServiceCategoryEnum>();
  const compoundPattern = /[&,\/]|\s+and\s+/i;

  if (compoundPattern.test(trimmed)) {
    for (const segment of trimmed.split(compoundPattern)) {
      const resolved = resolveSingleServiceCategory(segment);
      if (resolved) {
        canonical.add(resolved);
      }
    }
  }

  const wholeResolved = resolveSingleServiceCategory(trimmed);
  if (wholeResolved) {
    canonical.add(wholeResolved);
  }

  if (canonical.size === 0) {
    const fallback = normalizeServiceCategory(trimmed);
    if (CANONICAL_CATEGORY_VALUES.has(fallback)) {
      canonical.add(fallback as ServiceCategoryEnum);
    }
  }

  return Array.from(canonical);
}

export function normalizeServiceCategory(raw: string): string {
  const upper = raw.trim().toUpperCase();
  return SERVICE_CATEGORY_ALIASES[upper] ?? upper;
}

export function normalizeServiceCategories(categories: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const c of categories) {
    if (typeof c !== "string" || !c.trim()) continue;
    const n = normalizeServiceCategory(c);
    if (!seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

/** Canonical value plus legacy aliases (for admin filters matching historical DB rows). */
export function expandServiceCategoryForFilter(category: string): string[] {
  const jobCategories = expandServiceCategoriesForJobMatch(category);
  const variants = new Set<string>();

  const categoriesToExpand =
    jobCategories.length > 0 ? jobCategories : [normalizeServiceCategory(category)];

  for (const jobCategory of categoriesToExpand) {
    const normalized = normalizeServiceCategory(jobCategory);
    variants.add(normalized);
    for (const [alias, canonical] of Object.entries(SERVICE_CATEGORY_ALIASES)) {
      if (canonical === normalized) {
        variants.add(alias);
      }
    }
  }

  return Array.from(variants);
}
