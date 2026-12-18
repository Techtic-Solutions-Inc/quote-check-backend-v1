# Vendor API Plan Information Enhancement

## Overview
Enhanced the vendor suggestion APIs to explicitly include customer subscription plan information (free vs paid) in the response data. This helps frontend applications easily determine the user's plan status and display appropriate UI elements.

## Changes Made

### 1. Service Layer Updates (`vendor-suggestion.service.ts`)

#### Enhanced Return Type
Both `getVendorSuggestions()` and `findAndStoreVendorSuggestions()` now return a `customer_plan` object with detailed subscription information.

**New Fields Added:**
```typescript
{
  customer_plan: {
    subscription_type: string,      // e.g., "customer", "customer_monthly", "customer_yearly"
    plan_type: "free" | "paid",     // Simple flag for plan type
    vendor_limit: number,            // Number of vendors returned
    max_vendors_allowed: number,     // Maximum vendors allowed for this plan
  }
}
```

#### Logic Implementation
- **Free Plan Detection**: `subscriptionType === "customer" && price === 0`
- **Paid Plan Detection**: Any subscription with `price > 0` or subscription type like "customer_monthly", "customer_yearly"
- **Vendor Limits**:
  - Free Plan: 1 vendor
  - Paid Plan: Configurable limit (default: 3, set via `PAID_PLAN_VENDOR_LIMIT` env variable)

### 2. Controller Layer Updates (`vendor-suggestion.controller.ts`)

#### Updated Endpoints

**GET `/vendor-suggestions/:processedQuoteId`**
- Added `customer_plan` field to response data
- Updated API documentation with example response

**POST `/vendor-suggestions/:processedQuoteId/refetch`**
- Added `customer_plan` field to response data
- Updated API documentation with example response

### 3. API Response Structure

#### Example Response (Paid Plan)
```json
{
  "success": true,
  "status_code": 200,
  "message": "Vendor suggestions retrieved successfully",
  "data": {
    "suggestions": [...],
    "total": 3,
    "service_category": "PLUMBING",
    "customer_zip_code": "90001",
    "fairness_score": 45,
    "min_fairness_threshold": 50,
    "source_type": "existing",
    "message": "Returning previously found vendor suggestions",
    "customer_plan": {
      "subscription_type": "customer_monthly",
      "plan_type": "paid",
      "vendor_limit": 3,
      "max_vendors_allowed": 3
    }
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

#### Example Response (Free Plan)
```json
{
  "success": true,
  "status_code": 200,
  "message": "Vendor suggestions retrieved successfully",
  "data": {
    "suggestions": [...],
    "total": 1,
    "service_category": "ELECTRICAL",
    "customer_zip_code": "90210",
    "fairness_score": 38,
    "min_fairness_threshold": 50,
    "source_type": "new",
    "message": "Found 1 vendor(s) for ELECTRICAL near 90210",
    "customer_plan": {
      "subscription_type": "customer",
      "plan_type": "free",
      "vendor_limit": 1,
      "max_vendors_allowed": 1
    }
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

## Frontend Usage

### Display Plan Badge
```typescript
const { customer_plan } = response.data;

if (customer_plan.plan_type === "free") {
  // Show "Free Plan" badge
  // Display upgrade CTA
  // Show message: "Upgrade to see up to 3 vendors"
} else {
  // Show "Paid Plan" badge
  // Display full features
}
```

### Conditional Features
```typescript
const { customer_plan } = response.data;

// Check if user can see more vendors
if (customer_plan.vendor_limit < customer_plan.max_vendors_allowed) {
  // Show "Upgrade to unlock more vendors" message
}

// Show vendor count with plan context
`Showing ${customer_plan.vendor_limit} of ${customer_plan.max_vendors_allowed} vendors`
```

### Plan Type Checking
```typescript
const isPaidPlan = response.data.customer_plan.plan_type === "paid";
const isFreePlan = response.data.customer_plan.plan_type === "free";

if (isFreePlan) {
  // Show upgrade options
  showUpgradeButton();
}
```

## Benefits

1. **Clear Plan Status**: Frontend can easily determine if user is on free or paid plan
2. **Better UX**: Can show appropriate upgrade prompts and plan limitations
3. **Transparency**: Users understand how many vendors they can see based on their plan
4. **Upgrade Conversion**: Can strategically place upgrade CTAs for free plan users
5. **Backward Compatible**: Existing `customer_subscription_type` field is still present

## Configuration

Environment variables that control plan behavior:
- `PAID_PLAN_VENDOR_LIMIT`: Maximum vendors for paid plans (default: 3)
- `MIN_FAIRNESS_SCORE`: Minimum fairness threshold (default: 50)
- `MAX_FAIRNESS_SCORE_VENDORS_SUGGETION`: Maximum fairness threshold (default: 70)

## Testing

### Test Free Plan User
1. Create user with free subscription (price = 0)
2. Process a quote with low fairness score
3. Call GET `/vendor-suggestions/:processedQuoteId`
4. Verify response includes:
   - `customer_plan.plan_type === "free"`
   - `customer_plan.vendor_limit === 1`
   - `suggestions.length === 1`

### Test Paid Plan User
1. Create user with paid subscription (price > 0)
2. Process a quote with low fairness score
3. Call GET `/vendor-suggestions/:processedQuoteId`
4. Verify response includes:
   - `customer_plan.plan_type === "paid"`
   - `customer_plan.vendor_limit === 3` (or configured limit)
   - `suggestions.length === 3` (or configured limit)

### Test Refetch
1. Call POST `/vendor-suggestions/:processedQuoteId/refetch`
2. Verify `customer_plan` object is present
3. Verify vendor limit matches plan type

## Notes

- The plan information is consistent across both endpoints (GET and POST refetch)
- For existing suggestions, plan info is derived from the stored `customer_subscription_type`
- For new suggestions, plan info is determined from active subscription at the time of generation
- The `vendor_limit` field shows actual number of vendors returned, which may be less than `max_vendors_allowed` if not enough vendors are available in the area

## Future Enhancements

1. Add plan upgrade URL in response
2. Include plan feature comparison
3. Add "vendors_remaining" field for paid plans
4. Include plan expiration date
5. Add trial period information

