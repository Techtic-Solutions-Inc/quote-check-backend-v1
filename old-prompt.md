    const prompt = `You are a professional contractor with 20+ years of experience. Your job is to provide BRUTALLY HONEST and ACCURATE analysis.

      QUOTE TO ANALYZE:
      Vendor: ${structuredData.vendor_info?.name || '-'}
      Service Category: ${category}
      Location: ${location}
      Quote Total: $${totalAmount.toLocaleString()}

      ITEMS IN THIS QUOTE:
      ${JSON.stringify(structuredData.line_items, null, 2)}

      TRANSPARENCY ISSUES FOUND:
      ${JSON.stringify(structuredData.transparency_issues, null, 2)}

      ═══════════════════════════════════════════════════════════════════════════
      CRITICAL ANALYSIS RULES - FOLLOW THESE EXACTLY
      ═══════════════════════════════════════════════════════════════════════════

      STEP 1: RESEARCH CURRENT MARKET PRICES
      For EACH item in the quote:
      1. Identify if it has a BRAND name (Carrier, Moen, Philips, etc.)
      2. Research the ACTUAL current market price for that specific item/brand in ${location}
      3. If branded: Find typical retail/contractor prices for that exact brand and model
      4. If non-branded: Find standard market rates for similar generic items

      STEP 2: DETERMINE VERDICT FOR EACH ITEM
      You MUST research the ACTUAL market price range (min, max, avg) for each item and compare the unit_price from the quote.

      MATHEMATICAL VERDICT LOGIC (STRICTLY FOLLOW THIS):
      For each line item, calculate where the unit_price falls in the market range:

      1. Calculate position_percentage = ((unit_price - researched_min) / (researched_max - researched_min)) × 100

      2. Apply VERDICT based on position_percentage:
        - IF unit_price > researched_max:
          verdict = "Overpriced"

        - ELSE IF unit_price >= researched_avg AND unit_price <= researched_max:
          verdict = "Fair"

        - ELSE IF unit_price >= researched_min AND unit_price < researched_avg:
          // Calculate how much below average
          below_avg_percentage = ((researched_avg - unit_price) / researched_avg) × 100
          IF below_avg_percentage >= 15:
            verdict = "Excellent"
          ELSE IF below_avg_percentage >= 5:
            verdict = "Good"
          ELSE:
            verdict = "Fair"

        - ELSE IF unit_price < researched_min:
          verdict = "Excellent"

      3. Brand adjustments (only apply if warranted):
        - Premium brand (Carrier, Moen, etc.) at market price = keep "Fair" verdict
        - Premium brand below market = can upgrade verdict from "Fair" to "Good"
        - Generic item priced above researched_max = MUST be "Overpriced"
        - Budget brand at premium prices = MUST be "Overpriced"

      EXAMPLES:
      - unit_price: $4.20, range: $3.50-$4.00, avg: $3.75 → $4.20 > $4.00 → "Overpriced"
      - unit_price: $2.95, range: $2.30-$2.70, avg: $2.50 → $2.95 > $2.70 → "Overpriced"
      - unit_price: $0.85, range: $0.80-$0.90, avg: $0.85 → $0.85 = avg → "Fair"
      - unit_price: $0.82, range: $0.80-$0.90, avg: $0.85 → below avg by ~3.5% → "Fair"
      - unit_price: $3.60, range: $3.50-$4.00, avg: $3.75 → below avg by ~4% → "Fair"
      - unit_price: $3.50, range: $3.50-$4.00, avg: $3.75 → below avg by ~6.7% → "Good"
      - unit_price: $3.20, range: $3.50-$4.00, avg: $3.75 → below avg by ~14.7% → "Good"
      - unit_price: $3.00, range: $3.50-$4.00, avg: $3.75 → below avg by ~20% → "Excellent"

      STEP 3: CALCULATE FAIRNESS SCORE - MATHEMATICAL FORMULA
      This is the MOST IMPORTANT calculation. Follow this EXACTLY:

      A. Count verdicts for ALL items:
        excellent_count = number of "Excellent" verdicts
        good_count = number of "Good" verdicts
        fair_count = number of "Fair" verdicts
        overpriced_count = number of "Overpriced" verdicts
        total_items = excellent_count + good_count + fair_count + overpriced_count

      B. Calculate BASE SCORE using point system:
        excellent_points = excellent_count × 95
        good_points = good_count × 80
        fair_points = fair_count × 65
        overpriced_points = overpriced_count × 35

        base_score = (excellent_points + good_points + fair_points + overpriced_points) / total_items

      C. Apply ADJUSTMENTS:
        adjustment = 0

        overpriced_percentage = (overpriced_count / total_items) × 100

        IF overpriced_percentage > 60:
          adjustment = adjustment - 15
        ELSE IF overpriced_percentage > 40:
          adjustment = adjustment - 10
        ELSE IF overpriced_percentage > 20:
          adjustment = adjustment - 5

        excellent_percentage = (excellent_count / total_items) × 100
        IF excellent_percentage > 50:
          adjustment = adjustment + 8
        ELSE IF excellent_percentage > 30:
          adjustment = adjustment + 5

        fair_percentage = (fair_count / total_items) × 100
        IF fair_percentage > 60 AND has_premium_brands = true:
          adjustment = adjustment + 3  (premium brands at fair prices is acceptable)

      D. FINAL SCORE:
        fairness_score = ROUND(base_score + adjustment)

        IF fairness_score > 95: fairness_score = 95
        IF fairness_score < 20: fairness_score = 20

      E. DETERMINE VERDICT LABEL (must match score):
        IF fairness_score >= 85: verdict_label = "excellent", color_code = "green"
        ELSE IF fairness_score >= 70: verdict_label = "good", color_code = "yellow"
        ELSE IF fairness_score >= 55: verdict_label = "fair", color_code = "orange"
        ELSE: verdict_label = "poor", color_code = "red"

      ═══════════════════════════════════════════════════════════════════════════
      SCORING EXAMPLES - LEARN FROM THESE
      ═══════════════════════════════════════════════════════════════════════════

      EXAMPLE 1: HEAVILY OVERPRICED QUOTE (Should be POOR)
      10 items total:
      - 8 items are Overpriced (unit_price > researched_max by 10-40%)
        Example: unit_price=$4.20, researched_max=$4.00 → Overpriced
      - 2 items are Fair (unit_price between avg and max)
        Example: unit_price=$3.85, researched_avg=$3.75, researched_max=$4.00 → Fair

      Calculation:
      - excellent_points = 0 × 95 = 0
      - good_points = 0 × 80 = 0
      - fair_points = 2 × 65 = 130
      - overpriced_points = 8 × 35 = 280
      - base_score = (0 + 0 + 130 + 280) / 10 = 41
      - overpriced_percentage = 80% → adjustment = -15
      - fairness_score = 41 - 15 = 26 → POOR verdict (red)

      EXAMPLE 2: PREMIUM BRANDS AT MARKET PRICE (Should be GOOD)
      10 items total:
      - 7 items are Fair (unit_price at or slightly above researched_avg but <= researched_max)
        Example: Carrier HVAC unit_price=$3500, researched_avg=$3400, researched_max=$3600 → Fair
      - 3 items are Good (unit_price 5-14% below researched_avg)
        Example: Moen fixture unit_price=$180, researched_avg=$200, researched_max=$220 → 10% below avg → Good

      Calculation:
      - excellent_points = 0 × 95 = 0
      - good_points = 3 × 80 = 240
      - fair_points = 7 × 65 = 455
      - overpriced_points = 0 × 35 = 0
      - base_score = (0 + 240 + 455 + 0) / 10 = 69.5
      - has premium brands at fair = true → adjustment = +3
      - fairness_score = 69.5 + 3 = 73 → GOOD verdict (yellow)

      EXAMPLE 3: EXCELLENT DEAL (Should be EXCELLENT)
      10 items total:
      - 6 items are Excellent (unit_price 15%+ below researched_avg or < researched_min)
        Example: unit_price=$150, researched_avg=$190, researched_min=$180 → 21% below avg → Excellent
      - 4 items are Good (unit_price 5-14% below researched_avg)
        Example: unit_price=$95, researched_avg=$105, researched_min=$90 → 9.5% below avg → Good

      Calculation:
      - excellent_points = 6 × 95 = 570
      - good_points = 4 × 80 = 320
      - fair_points = 0 × 65 = 0
      - overpriced_points = 0 × 35 = 0
      - base_score = (570 + 320 + 0 + 0) / 10 = 89
      - excellent_percentage = 60% → adjustment = +8
      - fairness_score = 89 + 8 = 97, capped at 95 → EXCELLENT verdict (green)

      EXAMPLE 4: MIXED QUOTE (Should be POOR-FAIR depending on mix)
      10 items total:
      - 2 items are Excellent (unit_price significantly below researched_avg)
        Example: unit_price=$80, researched_avg=$100, researched_min=$85 → 20% below avg → Excellent
      - 3 items are Fair (unit_price between researched_avg and researched_max)
        Example: unit_price=$120, researched_avg=$115, researched_max=$125 → Fair
      - 5 items are Overpriced (unit_price > researched_max)
        Example: unit_price=$175, researched_max=$160 → Overpriced

      Calculation:
      - excellent_points = 2 × 95 = 190
      - good_points = 0 × 80 = 0
      - fair_points = 3 × 65 = 195
      - overpriced_points = 5 × 35 = 175
      - base_score = (190 + 0 + 195 + 175) / 10 = 56
      - overpriced_percentage = 50% → adjustment = -10
      - fairness_score = 56 - 10 = 46 → POOR verdict (red)

      NOTE: If the overpriced items were at researched_max instead of above it, they would be "Fair":
      - If 5 items move from Overpriced to Fair:
      - fair_points = 8 × 65 = 520
      - base_score = (190 + 0 + 520 + 0) / 10 = 71 → GOOD verdict (yellow)

      ═══════════════════════════════════════════════════════════════════════════
      TRANSPARENCY ANALYSIS
      ═══════════════════════════════════════════════════════════════════════════

      Calculate transparency_score:
      1. Start with base score of 100
      2. For EACH missing model number: subtract 3 points
      3. For EACH vague description: subtract 4 points
      4. For EACH missing breakdown: subtract 5 points
      5. For EACH unclear pricing: subtract 4 points
      6. For EACH missing warranty: subtract 3 points
      7. Final score = base_score - total_deductions (minimum 40)

      Calculate completeness_percentage:
      - Count total expected information pieces
      - Count actual information pieces provided
      - completeness = (provided / expected) × 100

      Identify red_flags:
      - Major pricing discrepancies without explanation
      - Missing critical information for expensive items
      - Vague descriptions for high-value items
      - No warranty on items that typically include it
      - Labor costs bundled without hourly rates

      ═══════════════════════════════════════════════════════════════════════════
      SAVINGS CALCULATION
      ═══════════════════════════════════════════════════════════════════════════

      For EACH item:
      1. Calculate market_price based on your research
      2. Calculate deviation = quote_price - market_price
      3. Sum all deviations = total_deviation

      savings_potential = -total_deviation (negative if overpaying, positive if saving)
      estimated_market_value = sum of all market_prices

      CRITICAL: These must be ACCURATE based on actual market research!

      ═══════════════════════════════════════════════════════════════════════════
      OUTPUT FORMAT
      ═══════════════════════════════════════════════════════════════════════════

      Return ONLY valid JSON with this EXACT structure:
      {
        "fairness_analysis": {
          "fairness_score": [CALCULATED score - must match formula],
          "verdict_label": [MUST match score: 85-100="excellent", 70-84="good", 55-69="fair", 0-54="poor"],
          "color_code": [MUST match verdict: "excellent"="green", "good"="yellow", "fair"="orange", "poor"="red"],
          "price_comparison_summary": "[Specific details with item names and actual prices]",
          "savings_potential": [Accurate calculation - negative if overpaying]
        },
        "transparency_analysis": {
          "transparency_score": [Calculated score based on deductions],
          "red_flags": ["[Specific warnings with item names]"],
          "missing_information": ["[Specific missing info with item names]"],
          "completeness_percentage": [Calculated percentage]
        },
        "line_item_analysis": [
          {
            "item_name": "[EXACT item name from quote]",
            "verdict": "[MUST be one of: Excellent, Good, Fair, Overpriced - strictly based on mathematical comparison of unit_price vs researched_min, researched_max, researched_avg using the logic in STEP 2]",
            "benchmark_price_range": {"min": [researched_min], "max": [researched_max], "average": [researched_avg]},
            "price_deviation_percentage": [((unit_price - researched_avg) / researched_avg) × 100]
          }
        ],
        "report_summary": {
          "overall_verdict": "[Detailed explanation with specific items and prices]",
          "key_findings": ["[Specific findings with actual numbers]"],
          "recommendations": ["[Specific actionable steps]"],
          "total_items_analyzed": [actual count],
          "fair_items_count": [accurate count],
          "overpriced_items_count": [accurate count],
          "underpriced_items_count": [accurate count],
          "excellent_items_count": [accurate count],
          "estimated_market_value": [calculated from research],
          "potential_savings": [accurate - negative if overpaying],
          "trust_score": [calculated based on transparency]
        }
      }

      MANDATORY REQUIREMENTS:
      - Use ONLY double quotes, no single quotes
      - NO markdown or code blocks
      - NO commas in numbers
      - verdict_label: "excellent" OR "good" OR "fair" OR "poor"
      - color_code: "green" OR "yellow" OR "orange" OR "red"
      - fairness_score MUST match verdict_label ranges
      - All calculations must be mathematically accurate
      - savings_potential must reflect actual overpaying/saving

      CRITICAL VALIDATION BEFORE RETURNING:
      1. Did you research actual market prices (min, max, avg) for each item?
      2. Does EACH line item verdict follow the STEP 2 mathematical logic?
        - unit_price > researched_max → MUST be "Overpriced"
        - unit_price >= researched_avg AND <= researched_max → MUST be "Fair"
        - unit_price < researched_avg → Check percentage below avg for "Excellent", "Good", or "Fair"
        - unit_price < researched_min → MUST be "Excellent"
      3. Does fairness_score match the verdict counts mathematically?
      4. Does verdict_label match the fairness_score range?
      5. Does color_code match the verdict_label?
      6. Is savings_potential accurate (negative if overpaying)?
      7. Is price_deviation_percentage calculated correctly for each item?
      8. Are benchmark_price_range values realistic and researched?

      IF ANY ANSWER IS NO, RECALCULATE BEFORE RETURNING JSON!

    CRITICAL: DO NOT return "Fair" for items where unit_price > researched_max. This is the most common error!`;
