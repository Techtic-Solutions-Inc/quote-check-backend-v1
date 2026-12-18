# How Fairness Score and Transparency Score Are Calculated

A simple, user-friendly explanation of how your quote gets its **Fairness Score** and **Transparency Score** (both 0–100).

---

## Transparency Score (0–100)

**What it measures:** How clear and complete the quote is — descriptions, pricing breakdowns, warranty, and dates.

**In one sentence:** The more of your quote that has clarity issues (vague descriptions, missing breakdowns, unclear pricing, warranty or date problems), the lower the transparency score.

### How it's calculated

1. **We look at "transparency issues"** the system finds in your quote:
   - **Vague descriptions** (e.g. "miscellaneous work" with no detail)
   - **Missing breakdowns** (e.g. one big number with no line-by-line breakdown)
   - **Unclear pricing** (e.g. unclear what a price includes)

2. **We score by "how much of the quote" is affected**, not just how many issues:
   - Example: 2 issues on 2 items → 100% of items affected → **lower** score.
   - Example: 2 issues on 10 items → 20% of items affected → **higher** score.

3. **Each issue type has a weight** (importance):
   - Vague descriptions: **25**
   - Missing breakdowns: **35**
   - Unclear pricing: **30**

   For each type we add:  
   `weight × (1 − affected items ÷ total items)`  
   So if most items are fine, the score stays high.

4. **Bonuses** (added on top):
   - **+5** if there are **no warranty-related issues** (missing warranty info or insufficient warranty duration).
   - **+5** if there are **no date-related issues**.

5. **Final step:**
   - The sum is limited to between 0 and 100.
   - The **minimum transparency score is always 40** (we never show below 40).

**Summary:**

- No issues → score can go up to **100**.
- More issues, especially affecting more items → score goes down (but not below 40).
- No warranty/date issues → small bonus so the score can be a bit higher.

---

## Fairness Score (0–100)

**What it measures:** How the quote's prices compare to what we estimate as "market" (fair) pricing for the same work in your region.

**In one sentence:** We compare the vendor's total price to an estimated market total; the closer the vendor is to market (and the more transparent the quote), the higher the fairness score.

### How it's calculated (step by step)

#### Step 1: Estimate "market" value

- For each line item and labor item we have a **benchmark price** (min, max, average) from market data.
- We add up: for each item, **benchmark average × quantity** (or hours for labor).
- That total is the **estimated market value** for the same scope.

#### Step 2: Compare vendor total to market total

- We use the **vendor's total** from strict unit prices × quantities (and labor hourly rate × hours) — no guessing from single "total" lines.
- We compute:
  - **Overprice %** = how much the vendor total is **above** the market total (capped at 200%).
  - If the vendor is **below** market, we treat that as potential "savings" instead of overpricing.

#### Step 3: "Raw price" score (0–100)

- If we can't compute (e.g. no market data or no vendor total): **raw price = 0**.
- If **any** line item or labor item is **missing** unit price or hourly rate: **raw price = 60** (we don't punish too hard but we can't say it's fully fair).
- If the quote is **above** market:
  - **raw price = 100 ÷ (1 + 0.025 × overprice %)**
  - So: small overprice → score stays high; large overprice → score drops.
- If the quote is **at or below** market: **raw price = 100**.

This "raw price" is then clamped between 0 and 100.

#### Step 4: Adjust transparency for "market price penalty"

- We count how many items are **far from market**:
  - **2× group:** vendor price is about **2× to under 3×** the market price (or the reverse).
  - **3× group:** vendor price is **3× or more** the market price (or the reverse).
- Depending on **what percentage** of items fall into these groups, we add a **penalty** (from a table, with caps).  
  Example bands: 1–20% of items in a group → smaller penalty; 81–100% → larger penalty. Each of the 2× and 3× penalties is capped at 20.
- **Adjusted transparency** = transparency score **minus** this penalty, but **never below 40**.  
  If we have no items with proper market comparison, we use 40 instead of the full transparency score.

#### Step 5: Combine into "Fairness (raw)"

- **Fairness_raw = 0.75 × raw_price + 0.25 × adjusted_transparency**
- So **75%** of the fairness score comes from **how the price compares to market**, and **25%** from **how transparent the quote is** (after the market-price penalty).
- Fairness_raw is clamped between 0 and 100.

#### Step 6: Convert to the number you see (display score)

- **display_score = 16.28 + 0.837 × Fairness_raw**
- This is then clamped between 0 and 100 and rounded to **one decimal place**. That's your **Fairness Score**.

#### Step 7: Verdict and color

From the final fairness score we assign a **verdict** and **color**:

| Score range | Verdict             | Color  |
| ----------- | ------------------- | ------ |
| 90–100      | Excellent Deal      | Green  |
| 70–under 90 | Fair Price          | Blue   |
| 50–under 70 | Slightly Overpriced | Yellow |
| 30–under 50 | Overpriced          | Orange |
| 0–under 30  | Very Overpriced     | Red    |

**Special case:** If **all** line items are missing pricing, the fairness score is set to **0**, verdict "Very Overpriced", and savings potential is 0.

---

## Quick reference

| Score            | What it reflects                                                                                                                                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Transparency** | Clarity and completeness of the quote (descriptions, breakdowns, pricing clarity, warranty, dates). Uses **item-level percentage** of issues and small bonuses for no warranty/date issues. Minimum 40.                                      |
| **Fairness**     | **75%** how the quote's total compares to estimated market value (**raw price**), **25%** adjusted transparency (transparency minus a penalty for items that are 2× or 3× off market). Then remapped for display and rounded to one decimal. |

Both scores are between **0 and 100**. Higher = better (more transparent, fairer price).
