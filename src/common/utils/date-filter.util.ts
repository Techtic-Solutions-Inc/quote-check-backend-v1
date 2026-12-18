export type DatePeriod = "lifetime" | "current_cycle" | "this_month" | "this_year";

export interface DateFilterParams {
  date_from?: string;
  date_to?: string;
  period?: DatePeriod;
}

/**
 * Builds a Mongo `created_at` condition from date_from/date_to/period.
 * Mirrors the quote list filter: period (when set) overrides the date range.
 * Returns undefined when no date filtering applies.
 */
export function buildCreatedAtFilter(
  params: DateFilterParams,
): { $gte?: Date; $lte?: Date } | undefined {
  const { date_from, date_to, period } = params;
  let range: { $gte?: Date; $lte?: Date } | undefined;

  if (date_from || date_to) {
    range = {};
    if (date_from) range.$gte = new Date(date_from);
    if (date_to) range.$lte = new Date(date_to);
  }

  if (period) {
    const now = new Date();
    switch (period) {
      case "current_cycle":
      case "this_month":
        range = { $gte: new Date(now.getFullYear(), now.getMonth(), 1) };
        break;
      case "this_year":
        range = { $gte: new Date(now.getFullYear(), 0, 1) };
        break;
      case "lifetime":
        break;
    }
  }

  return range;
}
