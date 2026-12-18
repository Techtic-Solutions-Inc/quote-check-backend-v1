/**
 * Fill missing quantity / unit_price / total_price on a line item.
 *
 * When quantity is missing:
 * - Both unit_price and total_price → quantity = total ÷ unit (no qty=1 assumption).
 * - Only unit_price → quantity = 1, total_price = unit_price.
 * - Only total_price → quantity = 1, unit_price = total_price.
 *
 * When quantity is present and one price is missing:
 * - total_price = quantity × unit_price, or unit_price = total_price ÷ quantity.
 */
export function normalizeLineItemPricing(item: Record<string, any>): Record<string, any> {
  if (!item) return item;

  const rawQty = item.quantity;
  const rawUnitPrice = item.unit_price;
  const rawTotalPrice = item.total_price;

  const quantityWasMissing =
    rawQty == null ||
    rawQty === "" ||
    isNaN(parseFloat(String(rawQty))) ||
    parseFloat(String(rawQty)) <= 0;

  const unitPriceWasMissing =
    rawUnitPrice == null ||
    rawUnitPrice === "" ||
    isNaN(parseFloat(String(rawUnitPrice))) ||
    parseFloat(String(rawUnitPrice)) <= 0;

  const totalPriceWasMissing =
    rawTotalPrice == null ||
    rawTotalPrice === "" ||
    isNaN(parseFloat(String(rawTotalPrice))) ||
    parseFloat(String(rawTotalPrice)) <= 0;

  const hasUnitPrice = !unitPriceWasMissing;
  const hasTotalPrice = !totalPriceWasMissing;

  if (quantityWasMissing && hasUnitPrice && hasTotalPrice) {
    const unitPrice = parseFloat(String(rawUnitPrice));
    const totalPrice = parseFloat(String(rawTotalPrice));
    item.quantity = parseFloat((totalPrice / unitPrice).toFixed(2));
    return item;
  }

  if (quantityWasMissing && hasUnitPrice && totalPriceWasMissing) {
    const unitPrice = parseFloat(String(rawUnitPrice));
    item.quantity = 1;
    item.quantity_assumed_from_missing = true;
    item.total_price = unitPrice;
    return item;
  }

  if (quantityWasMissing && unitPriceWasMissing && hasTotalPrice) {
    const totalPrice = parseFloat(String(rawTotalPrice));
    item.quantity = 1;
    item.quantity_assumed_from_missing = true;
    item.unit_price = totalPrice;
    item.unit_price_assumed_from_total = true;
    return item;
  }

  const quantity = parseFloat(item.quantity);
  const unitPrice = parseFloat(item.unit_price);
  const totalPrice = parseFloat(item.total_price);

  const hasQuantity = !isNaN(quantity) && quantity > 0;
  const hasParsedUnitPrice = !isNaN(unitPrice) && unitPrice > 0;
  const hasParsedTotalPrice = !isNaN(totalPrice) && totalPrice > 0;

  const valueCount = [
    hasQuantity,
    hasParsedUnitPrice,
    hasParsedTotalPrice,
  ].filter(Boolean).length;

  if (valueCount === 2) {
    if (hasQuantity && hasParsedUnitPrice && !hasParsedTotalPrice) {
      item.total_price = parseFloat((quantity * unitPrice).toFixed(2));
    } else if (hasQuantity && hasParsedTotalPrice && !hasParsedUnitPrice) {
      item.unit_price = parseFloat((totalPrice / quantity).toFixed(2));
      if (unitPriceWasMissing) {
        item.unit_price_assumed_from_total = true;
      }
    }
  }

  return item;
}

/**
 * Same rules for labor: hours ↔ hourly_rate ↔ labor_total.
 */
export function normalizeLaborItemPricing(
  item: Record<string, any>,
  options?: { skipHourlyNormalization?: boolean },
): Record<string, any> {
  if (!item) return item;
  if (options?.skipHourlyNormalization) {
    return item;
  }

  const rawHours = item.labor_hours;
  const rawHourlyRate = item.hourly_rate;
  const rawLaborTotal = item.labor_total ?? item.total_price;

  const hoursWereMissing =
    rawHours == null ||
    rawHours === "" ||
    isNaN(parseFloat(String(rawHours))) ||
    parseFloat(String(rawHours)) <= 0;

  const hourlyRateWasMissing =
    rawHourlyRate == null ||
    rawHourlyRate === "" ||
    isNaN(parseFloat(String(rawHourlyRate))) ||
    parseFloat(String(rawHourlyRate)) <= 0;

  const laborTotalWasMissing =
    rawLaborTotal == null ||
    rawLaborTotal === "" ||
    isNaN(parseFloat(String(rawLaborTotal))) ||
    parseFloat(String(rawLaborTotal)) <= 0;

  const hasHourlyRate = !hourlyRateWasMissing;
  const hasLaborTotal = !laborTotalWasMissing;

  if (hoursWereMissing && hasHourlyRate && hasLaborTotal) {
    const hourlyRate = parseFloat(String(rawHourlyRate));
    const laborTotal = parseFloat(String(rawLaborTotal));
    item.labor_hours = parseFloat((laborTotal / hourlyRate).toFixed(2));
    return item;
  }

  if (hoursWereMissing && hasHourlyRate && laborTotalWasMissing) {
    const hourlyRate = parseFloat(String(rawHourlyRate));
    item.labor_hours = 1;
    item.labor_hours_assumed_from_missing = true;
    item.labor_total = hourlyRate;
    if (item.total_price !== undefined) {
      item.total_price = item.labor_total;
    }
    return item;
  }

  if (hoursWereMissing && hourlyRateWasMissing && hasLaborTotal) {
    const laborTotal = parseFloat(String(rawLaborTotal));
    item.labor_hours = 1;
    item.labor_hours_assumed_from_missing = true;
    item.hourly_rate = laborTotal;
    item.hourly_rate_assumed_from_total = true;
    return item;
  }

  const laborHours = parseFloat(item.labor_hours);
  const hourlyRate = parseFloat(item.hourly_rate);
  const laborTotal = parseFloat(item.labor_total || item.total_price);

  const hasLaborHours = !isNaN(laborHours) && laborHours > 0;
  const hasParsedHourlyRate = !isNaN(hourlyRate) && hourlyRate > 0;
  const hasParsedLaborTotal = !isNaN(laborTotal) && laborTotal > 0;

  const valueCount = [
    hasLaborHours,
    hasParsedHourlyRate,
    hasParsedLaborTotal,
  ].filter(Boolean).length;

  if (valueCount === 2) {
    if (hasLaborHours && hasParsedHourlyRate && !hasParsedLaborTotal) {
      item.labor_total = parseFloat((laborHours * hourlyRate).toFixed(2));
      if (item.total_price !== undefined) {
        item.total_price = item.labor_total;
      }
    } else if (hasLaborHours && hasParsedLaborTotal && !hasParsedHourlyRate) {
      item.hourly_rate = parseFloat((laborTotal / laborHours).toFixed(2));
      if (hourlyRateWasMissing) {
        item.hourly_rate_assumed_from_total = true;
      }
    }
  }

  return item;
}
