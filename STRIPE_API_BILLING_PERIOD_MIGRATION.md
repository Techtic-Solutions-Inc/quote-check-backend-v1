# Stripe API Billing Period Migration Guide

## Overview

This document describes the changes made to handle Stripe's March 2025 API update regarding billing period data location in subscription objects.

## Background

### The Change

In March 2025, Stripe announced a breaking change to the Stripe API:

- **Before March 31, 2025**: Billing period fields (`current_period_start` and `current_period_end`) were available at the top level of the subscription object
- **After March 31, 2025**: These fields were moved to individual subscription items within `items.data[]`

### Impact

If your integration uses a version of the Stripe API from after March 31, 2025, attempting to access `subscription.current_period_start` and `subscription.current_period_end` directly will return `undefined`, potentially causing errors or data inconsistencies.

## Solution Implemented

### 1. New Helper Function

Created a centralized helper function `extractBillingPeriod()` that handles both old and new API formats:

```typescript
private extractBillingPeriod(subscription: any): {
  current_period_start: number | null;
  current_period_end: number | null;
}
```

**Features:**

- **Tries new location first**: `subscription.items.data[0].current_period_start` and `current_period_end`
- **Fallback to old location**: `subscription.current_period_start` and `current_period_end` (for backward compatibility)
- **Comprehensive logging**: Warns when using legacy format or when period data is missing
- **Null safety**: Returns null values when data cannot be found

### 2. Updated Methods

The following methods were updated to use the new helper function:

#### a. `updateSubscriptionFromWebhook()`

**Purpose**: Processes webhook events from Stripe (`customer.subscription.created`, `customer.subscription.updated`, etc.)

**Change**: Now uses `extractBillingPeriod()` to safely extract billing period data from webhook payloads.

```typescript
// Before (vulnerable to API version change)
const periodStart = subscriptionItem.current_period_start;
const periodEnd = subscriptionItem.current_period_end;

// After (handles both API versions)
const billingPeriod = this.extractBillingPeriod(subscription);
const periodStart = billingPeriod.current_period_start;
const periodEnd = billingPeriod.current_period_end;
```

#### b. `upgradeSubscription()`

**Purpose**: Handles subscription upgrades with immediate billing

**Change**: Uses helper function to extract billing period after Stripe API call returns the updated subscription.

```typescript
// Before (directly accessing subscription item)
const subscriptionItem = stripeSubscription.items.data[0];
const periodStart = subscriptionItem.current_period_start;
const periodEnd = subscriptionItem.current_period_end;

// After (using helper function)
const billingPeriod = this.extractBillingPeriod(stripeSubscription);
```

#### c. `downgradeSubscription()`

**Purpose**: Handles subscription downgrades with immediate billing

**Change**: Same as upgrade - uses helper function to extract billing period.

#### d. `moveUserToFreePlan()`

**Purpose**: Creates a free plan subscription when a paid subscription is canceled

**Change**: Most critical fix - was directly accessing top-level fields which would fail with new API.

```typescript
// Before (broken with new API)
current_period_end: new Date(
  stripeSubData.current_period_end * 1000
).toISOString(),
current_period_start: new Date(
  stripeSubData.current_period_start * 1000
).toISOString(),

// After (works with both API versions)
const billingPeriod = this.extractBillingPeriod(stripeSubData);

if (!billingPeriod.current_period_start || !billingPeriod.current_period_end) {
  throw new BadRequestException(
    'Unable to extract billing period from Stripe subscription response'
  );
}

current_period_end: this.convertUnixToUTC(billingPeriod.current_period_end),
current_period_start: this.convertUnixToUTC(billingPeriod.current_period_start),
```

## Data Structure Comparison

### Old API Format (Pre March 31, 2025)

```json
{
  "id": "sub_123",
  "status": "active",
  "current_period_start": 1712016000,
  "current_period_end": 1714608000,
  "items": {
    "data": [
      {
        "id": "si_123",
        "price": {
          "id": "price_123"
        }
      }
    ]
  }
}
```

### New API Format (Post March 31, 2025)

```json
{
  "id": "sub_123",
  "status": "active",
  "items": {
    "data": [
      {
        "id": "si_123",
        "price": {
          "id": "price_123"
        },
        "current_period_start": 1712016000,
        "current_period_end": 1714608000
      }
    ]
  }
}
```

## Testing Recommendations

### 1. Webhook Testing

Test the following webhook events to ensure billing period data is extracted correctly:

- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_succeeded` (for subscription cycle renewals)

### 2. API Call Testing

Test the following operations that trigger Stripe API calls:

- Creating a new subscription (purchase flow)
- Upgrading a subscription
- Downgrading a subscription
- Moving user to free plan after cancellation

### 3. API Version Testing

If possible, test with both:

- Stripe API version before 2025-03-31
- Stripe API version after 2025-03-31

The implementation should work seamlessly with both versions.

## Backward Compatibility

The implementation is **fully backward compatible**:

1. **New API versions**: Uses `subscription.items.data[0].current_period_start/end`
2. **Old API versions**: Falls back to `subscription.current_period_start/end`
3. **Logging**: Provides clear warnings when using legacy format
4. **Error handling**: Gracefully handles missing data with appropriate errors

## Monitoring

The implementation includes comprehensive logging:

- **Success logs**: Show which format was used (new vs legacy)
- **Warning logs**: Alert when legacy format is detected
- **Error logs**: Report when billing period data cannot be found

Monitor your logs for these messages after deployment:

```
[SubscriptionService] Billing period found at top-level subscription object (legacy API format).
Consider upgrading your Stripe API version to use the new format.
```

```
[SubscriptionService] Unable to extract billing period from subscription.
Checked both subscription.items.data[0] and top-level subscription object.
```

## Files Modified

1. **src/modules/subscription/subscription.service.ts**
   - Added `extractBillingPeriod()` helper function
   - Updated `updateSubscriptionFromWebhook()` method
   - Updated `upgradeSubscription()` method
   - Updated `downgradeSubscription()` method
   - Updated `moveUserToFreePlan()` method

## Related Documentation

- [Stripe API Versioning](https://stripe.com/docs/upgrades)
- [Stripe Subscriptions API](https://stripe.com/docs/api/subscriptions)
- [Webhook Event Structure](https://stripe.com/docs/api/events)

## Troubleshooting

### Issue: Missing billing period data

**Symptom**: Logs show "Unable to extract billing period from subscription"

**Possible causes**:

1. Stripe API response doesn't include expanded subscription items
2. Network error or incomplete API response
3. Subscription has no items (edge case)

**Solution**:

- Check Stripe dashboard for subscription details
- Verify API key and permissions
- Review Stripe API logs for failed/incomplete requests

### Issue: Still seeing legacy format warnings

**Symptom**: Logs show "legacy API format" warnings

**Explanation**: Your Stripe account is using an API version before March 31, 2025

**Action**: No immediate action required - the code handles both formats. Consider upgrading your Stripe API version when ready.

## Migration Checklist

- [x] Created `extractBillingPeriod()` helper function
- [x] Updated webhook handler (`updateSubscriptionFromWebhook`)
- [x] Updated upgrade subscription flow
- [x] Updated downgrade subscription flow
- [x] Updated free plan migration flow
- [x] Added comprehensive logging
- [x] Implemented backward compatibility
- [x] Added error handling for missing data
- [x] Tested linter compliance

## Additional Notes

- **Database schema**: No changes required - we still store period dates the same way in our database
- **API responses**: Our API responses to frontend remain unchanged
- **Frontend impact**: No frontend changes required
- **Performance**: Negligible performance impact - simple object property access

---

**Date Created**: October 10, 2025  
**Last Updated**: October 10, 2025  
**Status**: Implemented and Ready for Testing
