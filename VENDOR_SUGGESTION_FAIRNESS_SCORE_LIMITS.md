# Vendor Suggestion Fairness Score Limits - Implementation Guide

## Overview

Added a maximum fairness score threshold to prevent vendor suggestions when quotes are already fair enough. This complements the existing minimum threshold to create a fairness score range for vendor suggestions.

## Date

November 3, 2025

## Changes Made

### New Environment Variable

```bash
MAX_FAIRNESS_SCORE_VENDORS_SUGGETION=70
```

### Fairness Score Logic

#### Previous Behavior
- Vendor suggestions offered when: `fairness_score < MIN_FAIRNESS_SCORE` (default: 50)
- Vendor suggestions NOT offered when: `fairness_score >= MIN_FAIRNESS_SCORE`

#### New Behavior
- Vendor suggestions offered when: `fairness_score < MIN_FAIRNESS_SCORE` (default: 50)
- Vendor suggestions NOT offered when:
  - `fairness_score >= MIN_FAIRNESS_SCORE` (score is acceptable)
  - OR `fairness_score > MAX_FAIRNESS_SCORE` (default: 70, score is too high)

## Fairness Score Ranges

```
Score Range  | Vendor Suggestions | Reason
-------------|-------------------|-------------------
0-49         | ✅ YES            | Quote is unfair, alternatives needed
50-70        | ❌ NO             | Quote is within acceptable range
71-100       | ❌ NO             | Quote is too fair, no alternatives needed
```

## Implementation Details

### Service Configuration

**File**: `src/modules/vendor-suggestion/vendor-suggestion.service.ts`

```typescript
@Injectable()
export class VendorSuggestionService {
  private readonly minFairnessScore: number;
  private readonly maxFairnessScore: number;
  
  constructor(
    // ... dependencies
    private configService: ConfigService
  ) {
    // Get minimum fairness score (default: 50)
    this.minFairnessScore =
      parseInt(this.configService.get<string>("MIN_FAIRNESS_SCORE")) || 50;
    
    // Get maximum fairness score (default: 70)
    this.maxFairnessScore =
      parseInt(this.configService.get<string>("MAX_FAIRNESS_SCORE_VENDORS_SUGGETION")) || 70;
  }
}
```

### Validation Logic

**File**: `src/modules/vendor-suggestion/vendor-suggestion.service.ts` (lines 170-203)

```typescript
// Get fairness score
const fairnessScore = processedQuote.fairness_analysis?.fairness_score || 0;

// Check 1: Score is TOO HIGH (above maximum threshold)
if (fairnessScore > this.maxFairnessScore) {
  throw new HttpException(
    {
      statusCode: HttpStatus.OK,
      message: `Quote fairness score (${fairnessScore}) is above the maximum threshold (${this.maxFairnessScore}). The quote is fair enough and vendor suggestions are not needed.`,
      data: {
        fairness_score: fairnessScore,
        max_fairness_threshold: this.maxFairnessScore,
        suggestions_needed: false,
        reason: "score_too_high",
      },
    },
    HttpStatus.OK
  );
}

// Check 2: Score is ACCEPTABLE (within range)
if (fairnessScore >= this.minFairnessScore) {
  throw new HttpException(
    {
      statusCode: HttpStatus.OK,
      message: `Quote fairness score (${fairnessScore}) is within acceptable range (${this.minFairnessScore}-${this.maxFairnessScore}). Vendor suggestions are not needed.`,
      data: {
        fairness_score: fairnessScore,
        min_fairness_threshold: this.minFairnessScore,
        max_fairness_threshold: this.maxFairnessScore,
        suggestions_needed: false,
        reason: "score_acceptable",
      },
    },
    HttpStatus.OK
  );
}

// If we reach here, fairness_score < minFairnessScore
// Proceed with vendor suggestions...
```

## API Response Examples

### Scenario 1: Score Too Low (Suggestions Offered)

**Request**:
```http
GET /api/vendor-suggestions/507f1f77bcf86cd799439011
Authorization: Bearer <token>
```

**Fairness Score**: 35 (< 50)

**Response**: 200 OK
```json
{
  "success": true,
  "status_code": 200,
  "message": "Vendor suggestions retrieved successfully",
  "data": {
    "suggestions": [
      {
        "id": "507f1f77bcf86cd799439012",
        "source": "database",
        "business_name": "ABC Plumbing",
        // ... vendor details
      }
    ],
    "total": 3,
    "fairness_score": 35,
    "min_fairness_threshold": 50,
    "max_fairness_threshold": 70
  }
}
```

### Scenario 2: Score Within Acceptable Range (No Suggestions)

**Request**:
```http
GET /api/vendor-suggestions/507f1f77bcf86cd799439011
Authorization: Bearer <token>
```

**Fairness Score**: 60 (>= 50 and <= 70)

**Response**: 200 OK
```json
{
  "statusCode": 200,
  "message": "Quote fairness score (60) is within acceptable range (50-70). Vendor suggestions are not needed.",
  "data": {
    "fairness_score": 60,
    "min_fairness_threshold": 50,
    "max_fairness_threshold": 70,
    "suggestions_needed": false,
    "reason": "score_acceptable"
  }
}
```

### Scenario 3: Score Too High (No Suggestions)

**Request**:
```http
GET /api/vendor-suggestions/507f1f77bcf86cd799439011
Authorization: Bearer <token>
```

**Fairness Score**: 85 (> 70)

**Response**: 200 OK
```json
{
  "statusCode": 200,
  "message": "Quote fairness score (85) is above the maximum threshold (70). The quote is fair enough and vendor suggestions are not needed.",
  "data": {
    "fairness_score": 85,
    "max_fairness_threshold": 70,
    "suggestions_needed": false,
    "reason": "score_too_high"
  }
}
```

## Environment Configuration

Add to your `.env` file:

```bash
# Vendor Suggestion Configuration

# Minimum fairness score threshold - below this score, vendor suggestions will be offered
MIN_FAIRNESS_SCORE=50

# Maximum fairness score threshold - above this score, vendor suggestions will NOT be offered
# If fairness score > MAX value, the quote is considered too fair to need alternatives
# Vendor suggestions are only offered when: fairness_score < MIN_FAIRNESS_SCORE (unfair quote)
# Vendor suggestions are NOT offered when: fairness_score >= MIN or fairness_score > MAX
MAX_FAIRNESS_SCORE_VENDORS_SUGGETION=70

# Maximum number of vendors to suggest for paid plan customers
# Free plan customers always get 1 vendor
# Paid plan customers get up to this limit (mix of platform + Google Maps vendors)
PAID_PLAN_VENDOR_LIMIT=3
```

## Use Cases

### Why Have a Maximum Threshold?

1. **Business Logic**: If a quote has a very high fairness score (>70), it's already very fair and the customer likely doesn't need alternatives.

2. **Resource Optimization**: Prevents unnecessary Google Maps API calls and database queries for quotes that are already excellent.

3. **Better UX**: Customers with fair quotes won't be unnecessarily prompted to consider alternatives.

4. **Flexibility**: Allows business to adjust both upper and lower bounds as needed based on data analysis.

## Configuration Examples

### Conservative Approach (Narrow Range)
```bash
MIN_FAIRNESS_SCORE=40
MAX_FAIRNESS_SCORE_VENDORS_SUGGETION=60
```
- Only suggests vendors for scores 0-39
- Range: Very narrow, only truly unfair quotes

### Standard Approach (Current)
```bash
MIN_FAIRNESS_SCORE=50
MAX_FAIRNESS_SCORE_VENDORS_SUGGETION=70
```
- Suggests vendors for scores 0-49
- Range: Balanced approach

### Aggressive Approach (Wide Range)
```bash
MIN_FAIRNESS_SCORE=60
MAX_FAIRNESS_SCORE_VENDORS_SUGGETION=80
```
- Suggests vendors for scores 0-59
- Range: More lenient, more suggestions

## Testing Scenarios

### Test Case 1: Low Score (Should Get Suggestions)
```javascript
// Given
fairness_score = 30

// When
GET /api/vendor-suggestions/:id

// Expected
- Returns vendor suggestions
- Response includes platform and/or Google Maps vendors
```

### Test Case 2: Middle Score (Should NOT Get Suggestions)
```javascript
// Given
fairness_score = 55

// When
GET /api/vendor-suggestions/:id

// Expected
- Returns 200 OK with message about acceptable score
- No vendor suggestions returned
- Reason: "score_acceptable"
```

### Test Case 3: High Score (Should NOT Get Suggestions)
```javascript
// Given
fairness_score = 75

// When
GET /api/vendor-suggestions/:id

// Expected
- Returns 200 OK with message about score too high
- No vendor suggestions returned
- Reason: "score_too_high"
```

### Test Case 4: Boundary Values
```javascript
// Test MIN threshold
fairness_score = 49  // Should get suggestions
fairness_score = 50  // Should NOT get suggestions

// Test MAX threshold
fairness_score = 70  // Should NOT get suggestions (acceptable range)
fairness_score = 71  // Should NOT get suggestions (too high)
```

## Files Modified

1. **`src/modules/vendor-suggestion/vendor-suggestion.service.ts`**
   - Added `maxFairnessScore` property
   - Updated constructor to load `MAX_FAIRNESS_SCORE_VENDORS_SUGGETION`
   - Added check for score > maxFairnessScore
   - Updated error messages to include both thresholds

2. **`src/modules/vendor-suggestion/vendor-suggestion.controller.ts`**
   - Updated API documentation for both endpoints
   - Updated descriptions to mention max threshold

3. **`ENV_EXAMPLE.md`**
   - Added `MAX_FAIRNESS_SCORE_VENDORS_SUGGETION` documentation
   - Added explanation comments

## Benefits

✅ **Prevents unnecessary suggestions** - Don't suggest alternatives for already fair quotes  
✅ **Resource optimization** - Reduces API calls and database queries  
✅ **Configurable thresholds** - Easy to adjust both min and max via environment  
✅ **Better customer experience** - Only suggest when truly needed  
✅ **Clear response reasons** - API returns specific reason codes for each case  
✅ **Comprehensive validation** - Covers all fairness score ranges  

## Migration Notes

**No database migration required** - This is a logic-only change.

Existing functionality:
- ✅ Existing quotes work without changes
- ✅ Default value (70) applied if env variable not set
- ✅ Backward compatible with existing API calls

## Monitoring Recommendations

Track these metrics to optimize thresholds:

1. **Distribution of fairness scores** - Understand where most quotes fall
2. **Vendor suggestion acceptance rate** - Are customers using suggestions?
3. **Fairness score vs customer satisfaction** - Correlation analysis
4. **API call volume** - Monitor reduction after implementing max threshold

## Future Enhancements

Consider these potential improvements:

1. **Dynamic Thresholds**: Adjust thresholds based on service category or region
2. **A/B Testing**: Test different threshold ranges for optimization
3. **Customer Preferences**: Allow customers to set their own thresholds
4. **Score History**: Track how fairness scores trend over time
5. **Notification System**: Alert when quotes fall outside acceptable range

## Conclusion

The maximum fairness score threshold provides a complete upper and lower bound system for vendor suggestions, ensuring they're only offered when truly beneficial to the customer.

