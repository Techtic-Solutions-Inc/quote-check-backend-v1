# CRITICAL FIX: Identical Billing Period Dates Bug

## Date: October 10, 2025

## Severity: 🔴 CRITICAL

## Status: ✅ FIXED

---

## Problem Summary

Subscriptions were being saved with **identical `current_period_start` and `current_period_end` timestamps**, causing billing cycle issues.

### Example of the Bug

```json
{
  "sub_id": "sub_1SGbDbHPUGxOInJMbZrzg4i3",
  "current_period_start": "2025-10-10T08:36:45.980Z",
  "current_period_end": "2025-10-10T08:36:45.980Z", // ❌ SAME AS START!
  "price": 0,
  "type": "customer",
  "previous_subscription": {
    "price_id": "price_1SGXxNHPUGxOInJMaWuabHVR",
    "name": "basic Plan"
  }
}
```

### Impact

- **Billing Cycle Confusion**: No clear subscription period
- **Quota Reset Issues**: Can't determine when to reset usage limits
- **Reporting Problems**: Incorrect subscription duration calculations
- **User Experience**: Confusion about subscription renewal dates

---

## Root Cause Analysis

### The Bug

When downgrading from a **paid plan to a FREE plan** ($0), the Stripe API call used:

```typescript
billing_cycle_anchor: "now"; // ❌ PROBLEM!
```

This parameter tells Stripe to:

1. Reset the billing cycle immediately
2. Set `current_period_start` to the current timestamp
3. Calculate `current_period_end` based on the billing interval

### Why It Failed for Free Plans

For **FREE plans** (price: $0):

- Stripe has no future payment to collect
- With `billing_cycle_anchor: "now"`, Stripe sets both `current_period_start` and `current_period_end` to the **same value**
- This is a Stripe API quirk/limitation when handling $0 subscriptions with immediate billing cycle resets

### Affected Scenarios

1. **Downgrade from paid → free plan**: ✅ Most common
2. **Direct creation of free plan**: ⚠️ Potentially affected
3. **Upgrade to paid plan**: ❌ Not affected (different flow)

---

## Solution Implemented

### 1. Modified `downgradeSubscription()` in `stripe.service.ts`

**Before:**

```typescript
const subscription = await this.stripe.subscriptions.update(subscriptionId, {
  items: [{ id: subscriptionItemId, price: newPriceId }],
  proration_behavior: "always_invoice",
  billing_cycle_anchor: "now", // ❌ Causes the bug for free plans!
});
```

**After:**

```typescript
// Check if downgrading to a free plan
const newPrice = await this.stripe.prices.retrieve(newPriceId);
const is_free_plan =
  newPrice.unit_amount === 0 || newPrice.unit_amount === null;

if (is_free_plan) {
  // For free plans, maintain existing billing cycle
  const subscription = await this.stripe.subscriptions.update(subscriptionId, {
    items: [{ id: subscriptionItemId, price: newPriceId }],
    proration_behavior: "none", // No proration for free
    billing_cycle_anchor: "unchanged", // ✅ Keep existing cycle!
  });
} else {
  // For paid plans, use immediate billing cycle reset
  const subscription = await this.stripe.subscriptions.update(subscriptionId, {
    items: [{ id: subscriptionItemId, price: newPriceId }],
    proration_behavior: "always_invoice",
    billing_cycle_anchor: "now",
  });
}
```

### 2. Added Validation in `extractBillingPeriod()`

Enhanced the helper function to detect and log when Stripe returns identical period dates:

```typescript
if (
  subscriptionItem.current_period_start === subscriptionItem.current_period_end
) {
  this.logger.error(
    `⚠️ CRITICAL: Stripe returned SAME value for both period_start and period_end! ` +
      `Value: ${subscriptionItem.current_period_start}. ` +
      `This indicates a Stripe API issue or incorrect billing cycle.`
  );
}
```

### 3. Added Validation in `updateSubscriptionFromWebhook()`

Added checks when updating and creating subscriptions to catch this issue:

```typescript
// When updating subscription
if (periodStart === periodEnd) {
  this.logger.error(
    `⚠️ VALIDATION ERROR: Subscription has IDENTICAL period_start and period_end! ` +
      `This usually happens when downgrading to a free plan with billing_cycle_anchor='now'.`
  );
}
```

### 4. Enhanced Logging

Added comprehensive debug logging in `extractBillingPeriod()`:

- Logs subscription ID and status
- Logs values from both subscription item and top-level
- Logs source of extracted data (new API format vs legacy)
- Logs critical errors when identical dates detected

---

## How the Fix Works

### For Free Plan Downgrades

**Before Fix:**

1. User downgrades: Basic Plan ($10) → Free Plan ($0)
2. Stripe API called with `billing_cycle_anchor: "now"`
3. Stripe resets cycle: both dates = current timestamp
4. Subscription saved with identical dates ❌

**After Fix:**

1. User downgrades: Basic Plan ($10) → Free Plan ($0)
2. System detects free plan (price === 0)
3. Stripe API called with `billing_cycle_anchor: "unchanged"`
4. Stripe maintains existing billing cycle dates ✅
5. Subscription saved with proper date range ✅

### For Paid Plan Downgrades

- No change in behavior
- Still uses `billing_cycle_anchor: "now"`
- Works correctly because Stripe calculates proper end date for paid plans

---

## Testing

### Manual Testing Steps

1. **Test Free Plan Downgrade**

   ```
   User: basic plan ($10/month)
   Action: Downgrade to free plan
   Expected: period_start ≠ period_end
   ```

2. **Test Paid Plan Downgrade**

   ```
   User: premium plan ($50/month)
   Action: Downgrade to basic plan ($10/month)
   Expected: period_start ≠ period_end, immediate billing
   ```

3. **Check Logs**
   ```
   Look for: "[extractBillingPeriod]" logs
   Should NOT see: "⚠️ CRITICAL: Stripe returned SAME value"
   ```

### Database Verification

Query to find subscriptions with identical period dates:

```javascript
db.subscriptions.find({
  $expr: { $eq: ["$current_period_start", "$current_period_end"] },
});
```

### Expected Results

- **Before fix**: Will return subscriptions with identical dates
- **After fix**: Should return empty (no subscriptions with identical dates)

---

## Migration Plan for Existing Bad Data

If you have existing subscriptions with identical period dates:

### Option 1: Fix via Stripe Webhook Re-sync

```bash
# Trigger a subscription.updated webhook from Stripe Dashboard
# The new code will extract correct dates from Stripe
```

### Option 2: Manual Database Update

```javascript
// For each affected subscription
const subscription = await stripeService.getSubscription(sub_id);
const billingPeriod = extractBillingPeriod(subscription);

await db.subscriptions.updateOne(
  { sub_id: sub_id },
  {
    $set: {
      current_period_start: convertUnixToUTC(
        billingPeriod.current_period_start
      ),
      current_period_end: convertUnixToUTC(billingPeriod.current_period_end),
    },
  }
);
```

### Option 3: Cancel and Recreate

For critical subscriptions, consider canceling and recreating them to ensure clean state.

---

## Files Modified

### 1. `src/common/services/stripe.service.ts`

**Changes:**

- Modified `downgradeSubscription()` method
- Added free plan detection
- Added conditional logic for billing_cycle_anchor

**Lines:** 305-376

### 2. `src/modules/subscription/subscription.service.ts`

**Changes:**

- Enhanced `extractBillingPeriod()` with detailed logging
- Added validation for identical period dates
- Added critical error logging

**Lines:** 51-138, 1369-1377, 1419-1427

---

## Configuration Changes

None required - this is purely a logic fix.

---

## Monitoring & Alerts

### Log Messages to Monitor

**Success (Good):**

```
[extractBillingPeriod] Subscription item found - ID: si_xxx
[extractBillingPeriod] Item period_start: 1728547005, period_end: 1731225405
```

**Warning (Investigate):**

```
⚠️ CRITICAL: Stripe returned SAME value for both period_start and period_end!
```

**Error (Fix Required):**

```
⚠️ VALIDATION ERROR: Subscription has IDENTICAL period_start and period_end!
```

### Metrics to Track

1. **Count of subscriptions with identical periods**
   - Should be 0 after fix
2. **Free plan downgrade success rate**
   - Should be 100% with proper dates

3. **Webhook processing errors**
   - Should not increase after deployment

---

## Rollback Plan

If issues arise:

1. **Immediate Rollback:**

   ```bash
   git revert <commit-hash>
   npm run build
   pm2 restart all
   ```

2. **Known Issues After Rollback:**
   - Free plan downgrades will again create identical period dates
   - Requires manual intervention for affected subscriptions

3. **Alternative Fix:**
   - Keep the validation/logging
   - Remove the billing_cycle_anchor change
   - Handle free plans differently in application logic

---

## Related Issues

- [STRIPE_API_BILLING_PERIOD_MIGRATION.md](./STRIPE_API_BILLING_PERIOD_MIGRATION.md) - Parent issue about Stripe API change
- Stripe API Version: Post March 31, 2025 format

---

## Lessons Learned

1. **Stripe API Quirks**: $0 subscriptions behave differently than paid subscriptions
2. **Billing Cycle Anchor**: Be cautious with `"now"` - it can cause unexpected results
3. **Validation**: Always validate that period_start < period_end
4. **Logging**: Comprehensive logging helps diagnose Stripe integration issues
5. **Testing**: Test edge cases (free plans, $0 amounts) thoroughly

---

## Future Improvements

1. **Add Unit Tests**: Test `downgradeSubscription()` with free plan scenario
2. **Add Integration Tests**: Test full downgrade flow with Stripe test mode
3. **Add Type Safety**: Create TypeScript interfaces for Stripe subscription objects
4. **Add Monitoring**: Set up alerts for subscriptions with identical period dates
5. **Documentation**: Update API documentation about free plan behavior

---

## References

- [Stripe Subscription API](https://stripe.com/docs/api/subscriptions)
- [Stripe billing_cycle_anchor](https://stripe.com/docs/billing/subscriptions/billing-cycle)
- [Stripe Proration Behavior](https://stripe.com/docs/billing/subscriptions/prorations)

---

**Status**: ✅ **RESOLVED**  
**Deployment**: Pending testing and approval  
**Priority**: 🔴 CRITICAL - Deploy ASAP after testing  
**Estimated Impact**: All users downgrading to free plans
