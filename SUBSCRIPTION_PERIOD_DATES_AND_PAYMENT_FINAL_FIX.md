# Final Fix: Subscription Period Dates + Auto Payment Method

## Summary

This document summarizes **two critical fixes** implemented together:

1. **Correct period dates extraction** from subscription items (not subscription object)
2. **Auto-set default payment method** when user has payment methods but no default set

## Problem 1: Incorrect Period Dates After Upgrade/Downgrade

### Issue

When upgrading or downgrading mid-cycle, the period dates were being extracted from the wrong location:

- ❌ **Before**: Reading from `subscription.current_period_start` / `subscription.current_period_end`
- ✅ **After**: Reading from `subscriptionItem.current_period_start` / `subscriptionItem.current_period_end`

### Why This Matters

After a mid-cycle upgrade/downgrade with `billing_cycle_anchor: "now"`:

- The **subscription object** might have stale/old period dates
- The **subscription item** has the **NEW period dates** reflecting the new billing cycle

### Solution

Extract period dates from subscription items in both upgrade and downgrade methods:

```typescript
// Extract period dates from subscription item (correct source for mid-cycle changes)
const subscriptionItem = stripeSubscription.items.data[0];
if (subscriptionItem) {
  const periodStart = subscriptionItem.current_period_start;
  const periodEnd = subscriptionItem.current_period_end;

  this.logger.log(
    `Subscription item periods - Start: ${periodStart}, End: ${periodEnd}`
  );

  if (periodStart) {
    updateData.current_period_start = this.convertUnixToUTC(periodStart);
  }

  if (periodEnd) {
    updateData.current_period_end = this.convertUnixToUTC(periodEnd);
  }
}
```

## Problem 2: Payment Method Not Set as Default

### Issue

User had a payment method in database but `is_default: false`, causing upgrade/downgrade to fail with:

```
BadRequestException: Please add a payment method before upgrading your subscription
```

### Why This Matters

Users can add payment methods without explicitly setting one as default. The validation was too strict - it only checked for a default payment method, not ANY active payment method.

### Solution

Auto-detect and set default payment method if user has active payment methods:

```typescript
let defaultPaymentMethod = await this.getDefaultPaymentMethod(userId);

// If no default payment method, check if user has any active payment method
if (!defaultPaymentMethod) {
  const activePaymentMethods = await this.paymentMethodModel.find({
    user_id: new Types.ObjectId(userId),
    is_active: true,
  });

  if (activePaymentMethods.length === 0) {
    throw new BadRequestException(
      "Please add a payment method before upgrading your subscription"
    );
  }

  // Auto-set first payment method as default
  const firstPaymentMethod = activePaymentMethods[0];
  await this.setDefaultPaymentMethod(
    userId,
    firstPaymentMethod.stripe_payment_method_id
  );
  defaultPaymentMethod = await this.getDefaultPaymentMethod(userId);
}
```

## Changes Made

### 1. Upgrade Method (`upgradeSubscription`)

**Payment Method Validation:**

- ✅ Check for default payment method
- ✅ If no default, check for any active payment method
- ✅ Auto-set first active payment method as default
- ✅ Only throw error if truly no payment methods exist

**Period Dates Extraction:**

- ✅ Extract from `subscriptionItem` instead of `subscription`
- ✅ Use `convertUnixToUTC()` utility function
- ✅ Log period dates for debugging
- ✅ Warn if no subscription item found

### 2. Downgrade Method (`downgradeSubscription`)

**Payment Method Validation:**

- ✅ Same auto-default logic as upgrade

**Period Dates Extraction:**

- ✅ Same subscription item extraction as upgrade

### 3. Webhook Handler (`updateSubscriptionFromWebhook`)

Already correctly implemented:

- ✅ Extracts from subscription items with fallback to subscription object
- ✅ Uses `convertUnixToUTC()` for date conversion

## Files Modified

1. **`src/modules/subscription/subscription.service.ts`**
   - Added auto-default payment method logic in upgrade (lines 491-529)
   - Added auto-default payment method logic in downgrade (lines 701-739)
   - Fixed period dates extraction in upgrade (lines 618-646)
   - Fixed period dates extraction in downgrade (lines 828-856)
   - Removed debug console.log

2. **`src/common/services/stripe.service.ts`**
   - Already updated with `always_invoice` + `billing_cycle_anchor: "now"`

## Log Output Examples

### Successful Upgrade with Auto-Default Payment Method

```
[SubscriptionService] Attempting to upgrade subscription for user: 68e8bca0... to price: price_xxxxx
[SubscriptionService] User 68e8bca0... has payment methods but no default set. Automatically setting pm_xxxxx as default
[StripeService] Set default payment method pm_xxxxx for customer cus_xxxxx
[SubscriptionService] User 68e8bca0... has default payment method: pm_xxxxx
[SubscriptionService] Found subscription: sub_xxxxx, current price: 0
[StripeService] Upgraded Stripe subscription: sub_xxxxx to price: price_xxxxx with immediate invoice
[SubscriptionService] Subscription item periods - Start: 1760083200, End: 1762761600
[SubscriptionService] Updated period start: 1760083200 -> 2025-10-10T08:00:00.000Z
[SubscriptionService] Updated period end: 1762761600 -> 2025-11-10T08:00:00.000Z
[SubscriptionService] Successfully upgraded subscription sub_xxxxx from price_old to price_new
```

### Upgrade Without Any Payment Method

```
[SubscriptionService] Attempting to upgrade subscription for user: 68e8bca0... to price: price_xxxxx
[SubscriptionService] User 68e8bca0... does not have any payment method set up
[SubscriptionService] Error upgrading subscription: Please add a payment method before upgrading your subscription
```

## Testing Scenarios

### Scenario 1: User with Payment Method (Not Default)

**Setup:**

- User has payment method with `is_default: false`

**Expected Result:**

- ✅ Payment method automatically set as default
- ✅ Upgrade proceeds successfully
- ✅ Correct period dates saved

### Scenario 2: User with Multiple Payment Methods (None Default)

**Setup:**

- User has multiple payment methods, all `is_default: false`

**Expected Result:**

- ✅ First payment method automatically set as default
- ✅ Upgrade proceeds successfully

### Scenario 3: User with No Payment Methods

**Setup:**

- User has no active payment methods

**Expected Result:**

- ❌ Error: "Please add a payment method before upgrading your subscription"

### Scenario 4: Mid-Cycle Upgrade

**Setup:**

- User upgrades mid-billing cycle
- `billing_cycle_anchor: "now"` creates new cycle

**Expected Result:**

- ✅ Period dates reflect NEW billing cycle (not old one)
- ✅ Start date is immediate
- ✅ End date is 1 month from start

## Database Verification

### Before Fix (Incorrect)

```json
{
  "current_period_start": "2025-09-10T08:00:00.000Z", // Old cycle start
  "current_period_end": "2025-10-10T08:00:00.000Z", // Old cycle end
  "updated_at": "2025-10-10T08:05:00.000Z" // Upgrade time
}
```

### After Fix (Correct)

```json
{
  "current_period_start": "2025-10-10T08:05:00.000Z", // New cycle start (upgrade time)
  "current_period_end": "2025-11-10T08:05:00.000Z", // New cycle end (1 month later)
  "updated_at": "2025-10-10T08:05:00.000Z"
}
```

## Key Insights

### Period Dates Location in Stripe Response

**From Stripe API (upgrade/downgrade):**

```typescript
stripeSubscription {
  items: {
    data: [
      {
        current_period_start: 1760083200,  // ✅ Use this for new cycle
        current_period_end: 1762761600,     // ✅ Use this for new cycle
      }
    ]
  }
}
```

**From Webhook Events:**

```typescript
event.data.object {
  items: {
    data: [
      {
        current_period_start: 1760083200,  // ✅ Available here
        current_period_end: 1762761600,     // ✅ Available here
      }
    ]
  },
  current_period_start: undefined,          // ❌ May be undefined
  current_period_end: undefined              // ❌ May be undefined
}
```

**Conclusion:** Always use `subscriptionItem` for period dates.

## Benefits

### ✅ Correct Period Dates

- New billing cycles are accurately reflected in database
- No more old/stale period dates after upgrade/downgrade
- Consistent with Stripe dashboard

### ✅ Better User Experience

- No errors for users who have payment methods but haven't set default
- Automatic default payment method selection
- Seamless upgrade/downgrade flow

### ✅ Consistent Implementation

- Same logic in upgrade, downgrade, and webhook handler
- All use `subscriptionItem` for period dates
- All use `convertUnixToUTC()` for date conversion

## Success Criteria

✅ Period dates match Stripe dashboard after upgrade/downgrade  
✅ New billing cycle starts immediately with correct dates  
✅ Users with active payment methods can upgrade without errors  
✅ First active payment method is automatically set as default  
✅ Webhook handler continues to work correctly  
✅ Logs show correct period timestamps

## Related Documentation

- `FINAL_SUBSCRIPTION_DATES_FIX.md` - Initial webhook fix for period dates
- `UPGRADE_DOWNGRADE_IMPROVEMENTS.md` - Payment method validation and immediate invoicing
- `WEBHOOK_VS_API_DATA_STRUCTURE.md` - Stripe data structure differences
