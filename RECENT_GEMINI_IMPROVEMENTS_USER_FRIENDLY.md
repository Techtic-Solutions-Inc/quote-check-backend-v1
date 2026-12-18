# Recent Improvements to Quote Analysis (Gemini Service)

This document explains important improvements we made in the last couple of months. All are now live so that quote scores, totals, and estimated savings are fairer and more accurate.

---

## 1. Transparency Score: Now Based on Item-Level Percentage

### What was wrong before

We used to count **only the number of issues** (e.g. vague descriptions, missing breakdowns, unclear pricing). So:

- **Quote A**: 2 items, 2 issues → we gave a certain transparency score.
- **Quote B**: 10 items, 2 issues → we gave **the same** transparency score.

That wasn't fair. In Quote A, every item had a problem. In Quote B, only 2 out of 10 items had a problem. The score should be better for Quote B.

### What we do now

We now calculate transparency **per type of issue**, using **how many items are affected compared to the total number of items** (item-level percentage).

- **Quote A**: 2 issues out of 2 items → 100% of items affected → **lower** transparency score.
- **Quote B**: 2 issues out of 10 items → 20% of items affected → **higher** transparency score.

So:

- Fewer affected items (out of the total) → better transparency score.
- More affected items → worse transparency score.

This makes the transparency score reflect **how much of the quote** has clarity issues, not just how many issues we found in total.

---

## 2. Estimated Savings: We Show 0 When We Can't Be Accurate

### What was wrong before

To estimate how much you could save, we need **unit price** and **quantity** (and for labor, **hourly rate** and **hours**). If the quote doesn't show unit price or quantity for some items, we **cannot** compute a reliable savings number for those items.

Before, we still showed an estimated savings in some of those cases. That could be misleading, because the number wasn't based on solid data.

### What we do now

If **unit price is missing** (or **quantity is missing**) where we need it, we **do not** pretend we can calculate savings for that. We set **estimated savings to 0** for those cases and we tell you that we can't give an accurate estimate because the required details (unit price / quantity) are missing.

So:

- When we have **unit price and quantity** (and labor rate/hours where relevant) → we show **estimated savings** where we can.
- When **unit price or quantity is missing** for the items we need → we show **0** for estimated savings and explain that we need more detail from the quote to give an accurate number.

This way you only see a savings estimate when it's based on data we can actually use.

---

## 3. Fairness Score and "Market Price Penalty"

### What was wrong before

The fairness score did not fully reflect when **many items** were priced far above or below market (e.g. 2× or 3× the typical price). So a quote where most items were way overpriced could still get a fairness score that felt too high.

### What we do now

We now apply a **"market price penalty"** when a significant share of items are far from market (e.g. 2× or 3× above or below). The more such items there are, the more we reduce the score. So:

- If only a few items are far from market → small penalty → fairness score stays closer to the base calculation.
- If many items are 2× or 3× off market → larger penalty → fairness score goes down.

This makes the fairness score better reflect **real pricing** and how much of the quote is out of line with the market.

---

## 4. Grand Total and Subtotals: Calculated from Quantity × Unit Price

### What was wrong before

We used the **numbers written on the quote** (e.g. the total the vendor typed) for grand total and subtotals. If the vendor made a typo or rounding error, our analysis used that wrong number, so totals could be inaccurate.

### What we do now

We now **calculate** grand total and subtotals ourselves from **quantity × unit price** (and for labor: hours × hourly rate). So:

- We use the quote's quantities and unit prices (or rates) to compute what the total _should_ be.
- If our calculated total doesn't match the total on the quote, we can flag that as a transparency issue (e.g. unclear pricing or possible error).

This makes **totals more accurate** and helps spot mistakes or missing breakdowns on the quote.

---

## 5. Calculating Missing Line and Labor Values

### What was wrong before

Some quotes show only two of the three values (e.g. quantity and unit price but not total, or total and quantity but not unit price). We didn't always fill in the missing value, so the analysis could be incomplete or inconsistent.

### What we do now

When **two of the three values** are present (e.g. quantity, unit price, total for line items; or labor hours, hourly rate, labor total for labor items), we **calculate the missing one**:

- Quantity and unit price → we calculate total.
- Quantity and total → we calculate unit price.
- Unit price and total → we calculate quantity.

Same idea for labor (hours, rate, total). So the quote analysis is **more complete** and we can still compare to market and show savings when we have enough data.

---

## 6. Market Value Warning and Quote Limit

### What was wrong before

Sometimes our **estimated market value** was way off (e.g. more than 3× the quote total) because of bad data or a rare quote. In those cases we still **counted it against the user's quote limit**, so the user lost a quote even though the result wasn't usable. They had no way to "try again" without losing another quote from their limit.

### What we do now

When the estimated market value is **way off** (e.g. more than 3× the quote total), we now:

- **Flag it** as a "market value warning" and store it so we can review.
- **Do not charge it against the user's quote limit** — we restore their quote count so that **unusable result does not use up their limit**.
- **Try again:** The user can **upload the same quote again** (or a different quote) and their **quote limit is unchanged** for that failed run. So they get another chance without losing a quote from their allowance.

In short: if the result is unusable because of a market value outlier, we **don't count it**. The user keeps their quote limit and can try again.

---

## Summary

| Topic                         | Before                                                                                              | After                                                                                                                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Transparency score**        | Same score when the _number_ of issues was the same (e.g. 2 issues = same for 2 items or 10 items). | Score depends on _what share of items_ have issues (item-level percentage). Fairer for small vs large quotes.                                                                                                                    |
| **Estimated savings**         | Sometimes showed a number even when unit price or quantity was missing.                             | We show **0** when unit price or quantity is missing, because we can't calculate accurately. We explain that we need those details.                                                                                              |
| **Fairness score**            | Did not fully reflect when many items were 2× or 3× off market.                                     | We apply a "market price penalty" when many items are far from market, so the score better reflects real pricing.                                                                                                                |
| **Grand total and subtotals** | Used the numbers written on the quote; errors on the quote carried through.                         | We calculate from quantity × unit price (and labor equivalents); we can flag mismatches. More accurate totals.                                                                                                                   |
| **Missing line/labor values** | Didn't always fill in the missing value when two of three were present.                             | We calculate the missing value (e.g. total from qty × unit price) so the analysis is more complete.                                                                                                                              |
| **Market value way off**      | Still counted against the user's quote limit; user couldn't try again without losing another quote. | We flag a "market value warning," don't charge the quote limit (unusable result doesn't use their limit), and the user can try again — upload the same or another quote with no change to their quote limit for that failed run. |

These changes are part of the Gemini-based quote analysis (the service that reads your quote and gives you the fairness and transparency scores and estimated savings). If you have a specific quote where the score or savings doesn't match what you expect, sharing that example helps us keep improving.
