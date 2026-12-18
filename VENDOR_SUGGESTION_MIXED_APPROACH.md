# Vendor Suggestion Mixed Approach - Implementation Guide

## Overview

The vendor suggestion system now uses a **mixed approach** that combines platform vendors with Google Maps vendors to ensure customers always receive the optimal number of suggestions based on their subscription plan.

## Date

November 3, 2025

## Key Features

### 1. **Subscription-Based Vendor Limits**

#### Free Plan (customer_trial)
- **Limit**: 1 vendor
- **Priority**: Platform vendor first, Google Maps fallback
- **Example**:
  - If 1+ platform vendor exists → Return 1 platform vendor
  - If 0 platform vendors → Return 1 Google Maps vendor

#### Paid Plans
- **Limit**: Configurable via `PAID_PLAN_VENDOR_LIMIT` env variable (default: 3)
- **Priority**: Platform vendors first, supplement with Google Maps
- **Example** (limit = 3):
  - 2 platform vendors + 1 Google Maps vendor = 3 total
  - 1 platform vendor + 2 Google Maps vendors = 3 total
  - 3 platform vendors + 0 Google Maps vendors = 3 total
  - 0 platform vendors + 3 Google Maps vendors = 3 total

### 2. **Platform Vendor Priority**

Platform vendors are **always prioritized first**:
1. Search database for verified platform vendors
2. If found vendors < limit, supplement with Google Maps vendors
3. Platform vendors appear first in results
4. Google Maps vendors fill remaining slots

### 3. **Configurable Vendor Limit**

The paid plan vendor limit is now configurable via environment variable:

```bash
# .env file
PAID_PLAN_VENDOR_LIMIT=3  # Can be changed to any number
```

This allows you to:
- Increase limit during promotions (e.g., 5 vendors)
- Decrease for cost control (e.g., 2 vendors)
- Test different limits without code changes

## Environment Variables

Add to your `.env` file:

```bash
# Vendor Suggestion Configuration
MIN_FAIRNESS_SCORE=50

# Maximum number of vendors to suggest for paid plan customers
# Free plan customers always get 1 vendor
# Paid plan customers get up to this limit (mix of platform + Google Maps vendors)
PAID_PLAN_VENDOR_LIMIT=3
```

## Implementation Details

### Service Constructor

```typescript
constructor(
  // ... dependencies
  private configService: ConfigService
) {
  // Minimum fairness score (default: 50)
  this.minFairnessScore =
    parseInt(this.configService.get<string>("MIN_FAIRNESS_SCORE")) || 50;
  
  // Vendor limit for paid plans (default: 3)
  this.paidPlanVendorLimit =
    parseInt(this.configService.get<string>("PAID_PLAN_VENDOR_LIMIT")) || 3;
}
```

### Vendor Search Logic

```typescript
// Determine vendor limit based on subscription
const vendorLimit = isTrialSubscription ? 1 : this.paidPlanVendorLimit;

// 1. Search platform vendors first
let vendorsToSuggest = await this.findVendorsInDatabase(
  serviceCategory,
  customerZipCode,
  vendorLimit,
  customer
);

// 2. Supplement with Google Maps if needed
if (vendorsToSuggest.length < vendorLimit) {
  const additionalVendorsNeeded = vendorLimit - vendorsToSuggest.length;
  
  const googleVendors = await this.findVendorsFromGoogleMaps(
    serviceCategory,
    customerZipCode,
    additionalVendorsNeeded
  );
  
  // Platform vendors come first, Google vendors after
  vendorsToSuggest = [...vendorsToSuggest, ...googleVendors];
}
```

## Example Scenarios

### Scenario 1: Free Plan - Platform Vendor Available

**Setup**:
- Customer: Free plan (customer_trial)
- Platform vendors: 2 available
- Google Maps vendors: 5 available

**Result**:
```json
{
  "suggestions": [
    {
      "source": "database",
      "business_name": "ABC Plumbing",
      // ... platform vendor details
    }
  ],
  "total": 1,
  "message": "Found 1 vendor(s) for PLUMBING near 12345"
}
```

### Scenario 2: Free Plan - No Platform Vendor

**Setup**:
- Customer: Free plan (customer_trial)
- Platform vendors: 0 available
- Google Maps vendors: 5 available

**Result**:
```json
{
  "suggestions": [
    {
      "source": "google_maps",
      "business_name": "Joe's Plumbing",
      // ... Google Maps vendor details
    }
  ],
  "total": 1,
  "message": "Found 1 vendor(s) for PLUMBING near 12345"
}
```

### Scenario 3: Paid Plan - Mixed Vendors (2 Platform + 1 Google)

**Setup**:
- Customer: Paid plan
- PAID_PLAN_VENDOR_LIMIT: 3
- Platform vendors: 2 available
- Google Maps vendors: 5 available

**Result**:
```json
{
  "suggestions": [
    {
      "source": "database",
      "business_name": "ABC Plumbing",
      // ... platform vendor 1
    },
    {
      "source": "database",
      "business_name": "XYZ Plumbing",
      // ... platform vendor 2
    },
    {
      "source": "google_maps",
      "business_name": "Joe's Plumbing",
      // ... Google Maps vendor
    }
  ],
  "total": 3,
  "message": "Found 3 vendor(s) for PLUMBING near 12345"
}
```

### Scenario 4: Paid Plan - All Platform Vendors

**Setup**:
- Customer: Paid plan
- PAID_PLAN_VENDOR_LIMIT: 3
- Platform vendors: 5 available
- Google Maps vendors: N/A (not called)

**Result**:
```json
{
  "suggestions": [
    {
      "source": "database",
      "business_name": "ABC Plumbing"
    },
    {
      "source": "database",
      "business_name": "XYZ Plumbing"
    },
    {
      "source": "database",
      "business_name": "Best Plumbing"
    }
  ],
  "total": 3,
  "message": "Found 3 vendor(s) for PLUMBING near 12345"
}
```

### Scenario 5: Paid Plan - All Google Vendors

**Setup**:
- Customer: Paid plan
- PAID_PLAN_VENDOR_LIMIT: 3
- Platform vendors: 0 available
- Google Maps vendors: 5 available

**Result**:
```json
{
  "suggestions": [
    {
      "source": "google_maps",
      "business_name": "Joe's Plumbing"
    },
    {
      "source": "google_maps",
      "business_name": "Smith Plumbing"
    },
    {
      "source": "google_maps",
      "business_name": "Quick Fix Plumbing"
    }
  ],
  "total": 3,
  "message": "Found 3 vendor(s) for PLUMBING near 12345"
}
```

## Logging Output

The system provides detailed logging at each step:

### Example: Mixed Vendors (2 Platform + 1 Google)

```
[VendorSuggestionService] Finding 3 vendors for PLUMBING near 12345 (Subscription: customer_monthly)
[VendorSuggestionService] Searching database for vendors with category: PLUMBING serving ZIP: 12345
[VendorSuggestionService] Found 2 vendor(s) with category PLUMBING. Filtering by ZIP code...
[VendorSuggestionService] Found 2 platform vendor(s) serving ZIP 12345
[VendorSuggestionService] Found 2 platform vendor(s) in database
[VendorSuggestionService] Need 1 more vendor(s). Searching Google Maps for ZIP 12345...
[VendorSuggestionService] Searching Google Maps for category: PLUMBING at ZIP: 12345
[VendorSuggestionService] Found 5 Google vendors, 3 match ZIP 12345
[VendorSuggestionService] Added 1 Google Maps vendor(s). Total: 3
```

### Example: All Platform Vendors

```
[VendorSuggestionService] Finding 3 vendors for PLUMBING near 12345 (Subscription: customer_monthly)
[VendorSuggestionService] Searching database for vendors with category: PLUMBING serving ZIP: 12345
[VendorSuggestionService] Found 5 vendor(s) with category PLUMBING. Filtering by ZIP code...
[VendorSuggestionService] Found 3 platform vendor(s) serving ZIP 12345
[VendorSuggestionService] Found 3 platform vendor(s) in database
[VendorSuggestionService] Found sufficient platform vendor(s). Total: 3
```

## Benefits

✅ **Better Customer Experience** - Always receive optimal number of suggestions  
✅ **Platform Vendor Promotion** - Your verified vendors always shown first  
✅ **Flexibility** - Easy to adjust limits via environment variable  
✅ **Cost Control** - Google Maps API only called when needed  
✅ **Subscription-Aware** - Free plans get 1, paid plans get more  
✅ **Transparent** - Clear logging shows vendor sources  
✅ **Fallback Support** - Google Maps ensures suggestions even without platform vendors  

## API Response Structure

### Response Fields

```typescript
{
  suggestions: VendorSuggestion[],  // Array of vendor suggestions
  source_type: "new" | "existing",  // Whether newly found or cached
  message: string                    // Human-readable message
}
```

### Vendor Suggestion Object

```typescript
{
  _id: ObjectId,
  vendor_id?: ObjectId,              // Present for platform vendors only
  source: "database" | "google_maps",
  vendor_details: {
    business_name: string,
    location: {
      address: string,
      zip_code: string,
      distance: number,              // In miles
      latitude?: number,
      longitude?: number
    },
    contact_info: {
      phone?: string,
      email?: string,                // Platform vendors only
      website?: string
    },
    service_categories: string[],
    rating: number,
    total_reviews?: number,
    google_place_id?: string,        // Google Maps vendors only
    business_license_number?: string // Platform vendors only
  }
}
```

## Migration from Previous Implementation

### What Changed

**Before**:
- Would return ONLY platform vendors if ANY found
- Would return ONLY Google vendors if NO platform vendors
- No mixing of sources

**After**:
- Returns MIX of platform and Google vendors to reach limit
- Platform vendors always come first
- Supplements with Google Maps to reach target count

### Backward Compatibility

✅ **Fully backward compatible**
- Existing API endpoints unchanged
- Response structure unchanged
- Only behavior logic improved

### No Database Migration Required

All changes are logic-only. No schema changes needed.

## Testing

### Test Case 1: Free Plan

```bash
# Customer with free plan, 1 platform vendor exists
GET /api/vendor-suggestions/:processedQuoteId
Authorization: Bearer <free-plan-customer-token>

# Expected: 1 platform vendor
```

### Test Case 2: Paid Plan - Mixed

```bash
# Customer with paid plan, 2 platform vendors, need 3 total
GET /api/vendor-suggestions/:processedQuoteId
Authorization: Bearer <paid-plan-customer-token>

# Expected: 2 platform + 1 Google = 3 total
```

### Test Case 3: Custom Limit

```bash
# Set PAID_PLAN_VENDOR_LIMIT=5
# Customer with paid plan, 2 platform vendors exist
GET /api/vendor-suggestions/:processedQuoteId

# Expected: 2 platform + 3 Google = 5 total
```

## Configuration Examples

### Conservative (Cost Control)

```bash
PAID_PLAN_VENDOR_LIMIT=2
```
- Reduces Google Maps API calls
- Still provides good suggestions

### Standard (Recommended)

```bash
PAID_PLAN_VENDOR_LIMIT=3
```
- Balanced approach
- Good variety for customers

### Generous (Premium Experience)

```bash
PAID_PLAN_VENDOR_LIMIT=5
```
- Maximum choice for customers
- Higher Google Maps API costs

## Files Modified

1. **`src/modules/vendor-suggestion/vendor-suggestion.service.ts`**
   - Added `paidPlanVendorLimit` property
   - Updated constructor to read env variable
   - Modified vendor search logic to mix sources
   - Enhanced logging

2. **`ENV_EXAMPLE.md`**
   - Added `PAID_PLAN_VENDOR_LIMIT` documentation
   - Added usage examples

## Conclusion

The mixed vendor approach ensures customers always receive the optimal number of vendor suggestions while prioritizing your platform's verified vendors. The configurable limit provides flexibility to adjust the experience without code changes.

